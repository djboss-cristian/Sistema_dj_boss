import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { conexaoBancaria, transacaoBancaria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import {
  avisosDeConsentimento,
  desligarConexao,
  registrarConexaoPluggy,
  situacaoConsentimento,
} from './conexoes';
import { periodoDeBusca, sincronizarConexao, type BuscarMovimentos } from './sincronizacao';
import { lerExtratoCsv, previaExtratoCsv, sugerirColunasExtrato } from './csv-extrato';
import { conciliacao } from './conciliacao';
import { conciliarTransacao, importarTransacoes } from './importacao';
import { criarLancamento } from './lancamentos';
import { salvarConfiguracao } from './configuracao';
import { ClientePluggy } from './bancos/pluggy';
import { avisosDoDia } from './avisos';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const hoje = '2027-05-10';

describe('validade do consentimento', () => {
  it('sem validade, em dia, vencendo (15 dias antes) e vencido', () => {
    expect(situacaoConsentimento(null, hoje, 15)).toEqual({ situacao: 'sem_validade', dias: null });
    expect(situacaoConsentimento('2027-05-26', hoje, 15)).toEqual({ situacao: 'ok', dias: 16 });
    expect(situacaoConsentimento('2027-05-25', hoje, 15)).toEqual({ situacao: 'vencendo', dias: 15 });
    expect(situacaoConsentimento('2027-05-10', hoje, 15)).toEqual({ situacao: 'vencendo', dias: 0 });
    expect(situacaoConsentimento('2027-05-09', hoje, 15)).toEqual({ situacao: 'vencido', dias: -1 });
  });

  it('autorizar pelo widget guarda o item e a validade; renovar o mesmo item não duplica', async () => {
    const a = await registrarConexaoPluggy(c.db, c.financeiro, {
      escopo: 'pf',
      nome: 'Banco Exemplo PF',
      itemId: 'item-exemplo-1',
      consentimentoExpiraEm: '2027-05-20',
    });
    expect(a.renovada).toBe(false);
    const b = await registrarConexaoPluggy(c.db, c.financeiro, {
      escopo: 'pf',
      nome: 'Banco Exemplo PF',
      itemId: 'item-exemplo-1',
      consentimentoExpiraEm: '2028-05-20',
    });
    expect(b).toEqual({ id: a.id, renovada: true });
    const linhas = await c.db.select().from(conexaoBancaria).where(eq(conexaoBancaria.idExterno, 'item-exemplo-1'));
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.consentimentoExpiraEm).toBe('2028-05-20');
  });

  it('avisa 15 dias antes e quando vence; o prazo vem da Configuração', async () => {
    await registrarConexaoPluggy(c.db, c.financeiro, { escopo: 'pf', nome: 'Vence logo', itemId: 'item-vence', consentimentoExpiraEm: '2027-05-20' });
    await registrarConexaoPluggy(c.db, c.financeiro, { escopo: 'pf', nome: 'Já venceu', itemId: 'item-venceu', consentimentoExpiraEm: '2027-05-01' });
    await registrarConexaoPluggy(c.db, c.financeiro, { escopo: 'pf', nome: 'Longe', itemId: 'item-longe', consentimentoExpiraEm: '2027-07-01' });
    const avisos = await avisosDeConsentimento(c.db, c.financeiro, hoje);
    expect(avisos.map((x) => [x.nome, x.situacao])).toEqual([
      ['Já venceu', 'vencido'],
      ['Vence logo', 'vencendo'],
    ]);
    await salvarConfiguracao(c.db, c.dono, 'bancos_aviso_consentimento_dias', 60, { hoje });
    expect((await avisosDeConsentimento(c.db, c.financeiro, hoje)).map((x) => x.nome)).toContain('Longe');
    await salvarConfiguracao(c.db, c.dono, 'bancos_aviso_consentimento_dias', 15, { hoje });
    expect(await avisosDeConsentimento(c.db, c.vendedor, hoje)).toEqual([]);
    // Também vira notificação (uma por conexão e por dia).
    const push = (await avisosDoDia(c.db, c.financeiro, hoje)).filter((a) => a.url === '/financeiro/bancos');
    expect(push.map((a) => a.titulo)).toEqual(['Banco: autorização vencida', 'Banco: autorização vence em 10 dias']);
  });

  it('desligar revoga na Pluggy antes; se a Pluggy recusar, a conexão continua ligada', async () => {
    const { id } = await registrarConexaoPluggy(c.db, c.financeiro, { escopo: 'pf', nome: 'Revogar', itemId: 'item-revogar', consentimentoExpiraEm: null });
    await expect(
      desligarConexao(c.db, c.financeiro, id, async () => {
        throw new Error('Pluggy fora do ar');
      }),
    ).rejects.toThrow(/Pluggy fora do ar/);
    let [linha] = await c.db.select().from(conexaoBancaria).where(eq(conexaoBancaria.id, id));
    expect(linha!.ativo).toBe(true);
    const revogados: string[] = [];
    await desligarConexao(c.db, c.financeiro, id, async (cx) => {
      revogados.push(cx.idExterno!);
    });
    [linha] = await c.db.select().from(conexaoBancaria).where(eq(conexaoBancaria.id, id));
    expect(linha!.ativo).toBe(false);
    expect(revogados).toEqual(['item-revogar']);
  });
});

describe('cliente da Pluggy (resposta simulada)', () => {
  const env = { PLUGGY_CLIENT_ID: 'id-exemplo', PLUGGY_CLIENT_SECRET: 'segredo-exemplo' };
  const falso = (respostas: Record<string, { status: number; corpo?: unknown }>) => {
    const pedidos: string[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      const chave = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
      pedidos.push(chave);
      const r = respostas[chave] ?? { status: 404 };
      return new Response(r.corpo === undefined ? null : JSON.stringify(r.corpo), { status: r.status });
    }) as typeof fetch;
    return { f, pedidos };
  };

  it('lê a validade do consentimento no dia de São Paulo; sem validade fica vazio', async () => {
    const { f } = falso({
      'POST /auth': { status: 200, corpo: { apiKey: 'chave' } },
      'GET /items/item-a': { status: 200, corpo: { id: 'item-a', consentExpiresAt: '2027-05-21T02:30:00.000Z', connector: { name: 'Banco Exemplo' } } },
      'GET /items/item-b': { status: 200, corpo: { id: 'item-b', consentExpiresAt: null, connector: { name: 'Outro Exemplo' } } },
    });
    const p = new ClientePluggy(env, f);
    expect(await p.item('item-a')).toEqual({ id: 'item-a', consentimentoExpiraEm: '2027-05-20', banco: 'Banco Exemplo' });
    expect(await p.item('item-b')).toEqual({ id: 'item-b', consentimentoExpiraEm: null, banco: 'Outro Exemplo' });
  });

  it('revogar apaga o item; item que já não existe conta como revogado', async () => {
    const { f, pedidos } = falso({
      'POST /auth': { status: 200, corpo: { apiKey: 'chave' } },
      'DELETE /items/item-a': { status: 204 },
      'DELETE /items/sumiu': { status: 404 },
      'DELETE /items/falha': { status: 500 },
    });
    const p = new ClientePluggy(env, f);
    await p.apagarItem('item-a');
    await p.apagarItem('sumiu');
    await expect(p.apagarItem('falha')).rejects.toThrow(/500/);
    expect(pedidos).toContain('DELETE /items/item-a');
  });
});

describe('busca de movimentos', () => {
  it('período: 90 dias na primeira vez; depois, desde a última busca com 5 dias de folga', () => {
    expect(periodoDeBusca(null, hoje)).toEqual({ de: '2027-02-09', ate: hoje });
    expect(periodoDeBusca(new Date('2027-05-08T15:00:00Z'), hoje)).toEqual({ de: '2027-05-03', ate: hoje });
  });

  it('busca, não duplica e guarda a última busca', async () => {
    const { id } = await registrarConexaoPluggy(c.db, c.financeiro, { escopo: 'pf', nome: 'Sincroniza', itemId: 'item-sync', consentimentoExpiraEm: '2028-01-01' });
    const pedidos: string[] = [];
    const buscar: BuscarMovimentos = async (_cx, de, ate) => {
      pedidos.push(`${de}..${ate}`);
      return [
        { idExterno: 'sync-1', data: '2027-05-05', descricao: 'Mercado exemplo', valorCentavos: -5000 },
        { idExterno: 'sync-2', data: '2027-05-06', descricao: 'Pix recebido exemplo', valorCentavos: 12000 },
      ];
    };
    expect(await sincronizarConexao(c.db, c.financeiro, id, hoje, buscar)).toMatchObject({ novas: 2, repetidas: 0 });
    expect(await sincronizarConexao(c.db, c.financeiro, id, hoje, buscar)).toMatchObject({ novas: 0, repetidas: 2 });
    expect(pedidos[0]).toBe('2027-02-09..2027-05-10');
    const [linha] = await c.db.select().from(conexaoBancaria).where(eq(conexaoBancaria.id, id));
    expect(linha!.ultimaSincronizacao).not.toBeNull();
  });

  it('consentimento vencido pausa a busca e não apaga os movimentos já importados', async () => {
    const { id } = await registrarConexaoPluggy(c.db, c.financeiro, { escopo: 'pf', nome: 'Pausada', itemId: 'item-pausa', consentimentoExpiraEm: '2028-01-01' });
    await sincronizarConexao(c.db, c.financeiro, id, hoje, async () => [
      { idExterno: 'pausa-1', data: '2027-05-05', descricao: 'Antes de vencer', valorCentavos: -1000 },
    ]);
    let chamou = false;
    await expect(
      sincronizarConexao(c.db, c.financeiro, id, '2028-01-02', async () => {
        chamou = true;
        return [];
      }),
    ).rejects.toThrow(/vencida/);
    expect(chamou).toBe(false);
    expect(await c.db.select().from(transacaoBancaria).where(eq(transacaoBancaria.idExterno, 'pausa-1'))).toHaveLength(1);
  });

  it('erro do banco fica registrado na conexão', async () => {
    const { id } = await registrarConexaoPluggy(c.db, c.financeiro, { escopo: 'pf', nome: 'Com erro', itemId: 'item-erro', consentimentoExpiraEm: null });
    await expect(
      sincronizarConexao(c.db, c.financeiro, id, hoje, async () => {
        throw new Error('Banco indisponível');
      }),
    ).rejects.toThrow(/indisponível/);
    const [linha] = await c.db.select().from(conexaoBancaria).where(eq(conexaoBancaria.id, id));
    expect(linha!.ultimoErro).toMatch(/indisponível/);
  });

  it('só quem edita o Financeiro busca', async () => {
    const { id } = await registrarConexaoPluggy(c.db, c.financeiro, { escopo: 'pf', nome: 'Permissão', itemId: 'item-perm', consentimentoExpiraEm: null });
    await expect(sincronizarConexao(c.db, c.leitor, id, hoje, async () => [])).rejects.toThrow(AcessoNegado);
    await expect(registrarConexaoPluggy(c.db, c.vendedor, { escopo: 'pf', nome: 'x', itemId: 'y', consentimentoExpiraEm: null })).rejects.toThrow(AcessoNegado);
  });
});

describe('extrato em CSV (contingência)', () => {
  const tabela = [
    ['Data', 'Histórico', 'Valor', 'Saldo'],
    ['05/05/2027', 'Pix recebido exemplo', '1.200,00', '5.000,00'],
    ['06/05/2027', 'Tarifa exemplo', '-12,90', '4.987,10'],
    ['06/05/2027', 'Tarifa exemplo', '-12,90', '4.974,20'],
    ['', 'Linha sem data', '10,00', ''],
    ['07/05/2027', 'Sem valor', '', ''],
  ];

  it('sugere as colunas e lê data, descrição e valor com sinal', () => {
    const mapa = sugerirColunasExtrato(tabela[0]!);
    expect(mapa).toEqual({ data: 0, descricao: 1, valor: 2, entrada: null, saida: null });
    const r = lerExtratoCsv(tabela, mapa);
    expect(r.transacoes.map((t) => [t.data, t.descricao, t.valorCentavos])).toEqual([
      ['2027-05-05', 'Pix recebido exemplo', 120000],
      ['2027-05-06', 'Tarifa exemplo', -1290],
      ['2027-05-06', 'Tarifa exemplo', -1290],
    ]);
    // Duas tarifas iguais no mesmo dia são dois movimentos; reler o arquivo dá os mesmos identificadores.
    expect(new Set(r.transacoes.map((t) => t.idExterno)).size).toBe(3);
    expect(lerExtratoCsv(tabela, mapa).transacoes.map((t) => t.idExterno)).toEqual(r.transacoes.map((t) => t.idExterno));
    expect(r.erros.map((e) => e.linha)).toEqual([5, 6]);
  });

  it('aceita entrada e saída em colunas separadas e valor entre parênteses', () => {
    const t = [
      ['Data', 'Descrição', 'Crédito', 'Débito'],
      ['2027-05-05', 'Depósito exemplo', '300,00', ''],
      ['2027-05-06', 'Boleto exemplo', '', '(45,10)'],
    ];
    const mapa = sugerirColunasExtrato(t[0]!);
    expect(mapa).toEqual({ data: 0, descricao: 1, valor: null, entrada: 2, saida: 3 });
    expect(lerExtratoCsv(t, mapa).transacoes.map((x) => x.valorCentavos)).toEqual([30000, -4510]);
  });

  it('a prévia não grava nada e aponta o que já foi importado', async () => {
    const mapa = sugerirColunasExtrato(tabela[0]!);
    const antes = (await c.db.select().from(transacaoBancaria)).length;
    const p1 = await previaExtratoCsv(c.db, c.financeiro, tabela, mapa);
    expect(p1.novas).toBe(3);
    expect((await c.db.select().from(transacaoBancaria)).length).toBe(antes);
    await importarTransacoes(c.db, c.financeiro, { provedor: 'csv', escopo: 'pj', contaId: c.contaPj, transacoes: lerExtratoCsv(tabela, mapa).transacoes });
    const p2 = await previaExtratoCsv(c.db, c.financeiro, tabela, mapa);
    expect(p2).toMatchObject({ novas: 0, repetidas: 3 });
    await expect(previaExtratoCsv(c.db, c.leitor, tabela, mapa)).rejects.toThrow(AcessoNegado);
  });
});

describe('conciliação', () => {
  it('mostra movimento sem lançamento e lançamento pago sem movimento; conciliado sai dos dois lados', async () => {
    const de = '2027-06-01';
    const ate = '2027-06-30';
    // Lançado à mão e pago, sem movimento no banco ainda.
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Aluguel exemplo',
      categoriaId: c.cat('Administrativo'),
      valorCentavos: 250000,
      vencimento: '2027-06-05',
      pago: true,
      dataPagamento: '2027-06-05',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
    });
    await importarTransacoes(c.db, c.financeiro, {
      provedor: 'ofx',
      escopo: 'pj',
      contaId: c.contaPj,
      transacoes: [
        { idExterno: 'conc-1', data: '2027-06-06', descricao: 'Pagamento aluguel', valorCentavos: -250000 },
        { idExterno: 'conc-2', data: '2027-06-07', descricao: 'Tarifa exemplo', valorCentavos: -990 },
      ],
    });
    let r = await conciliacao(c.db, c.financeiro, { escopo: 'pj', de, ate });
    expect(r.movimentosSemLancamento.map((t) => t.descricao)).toEqual(['Tarifa exemplo', 'Pagamento aluguel']);
    expect(r.movimentosSemLancamento.find((t) => t.descricao === 'Pagamento aluguel')!.sugestao?.id).toBe(ids[0]);
    expect(r.lancamentosSemMovimento.map((l) => l.descricao)).toEqual(['Aluguel exemplo']);

    const t = r.movimentosSemLancamento.find((x) => x.descricao === 'Pagamento aluguel')!;
    await conciliarTransacao(c.db, c.financeiro, t.id, ids[0]!);
    r = await conciliacao(c.db, c.financeiro, { escopo: 'pj', de, ate });
    expect(r.movimentosSemLancamento.map((x) => x.descricao)).toEqual(['Tarifa exemplo']);
    expect(r.lancamentosSemMovimento).toEqual([]);
    // O PF não mistura com o PJ.
    expect((await conciliacao(c.db, c.financeiro, { escopo: 'pf', de, ate })).lancamentosSemMovimento).toEqual([]);
  });

  it('só quem vê o Financeiro', async () => {
    await expect(conciliacao(c.db, c.vendedor, { escopo: 'pj', de: '2027-06-01', ate: '2027-06-30' })).rejects.toThrow(AcessoNegado);
  });
});
