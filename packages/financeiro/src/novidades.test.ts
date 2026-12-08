import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { usuario } from '@djboss/db/schema';
import { carregarAcesso } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import {
  garantirCategoriasDoEscopo,
  aplicarOrdem,
  classificar,
  conciliarTransacao,
  criarCategoria,
  criarLancamento,
  criarMeta,
  dre,
  importarTransacoes,
  interpretarPeriodo,
  lancarTransacao,
  lerOfx,
  lerPreferencia,
  listarCategorias,
  listarCategoriasRemovidas,
  listarLancamentos,
  listarMetas,
  listarTransacoes,
  marcarComemorada,
  montarAvisos,
  montarDre,
  moverCategoria,
  moverNaOrdem,
  parcelaDaDescricao,
  periodoDaUrl,
  periodoDoAtalho,
  recomendar,
  removerCategoria,
  removerMeta,
  renomearCategoria,
  restaurarCategoria,
  salvarPreferencia,
  saldosPorCaixa,
  valorOfx,
} from './index';
import { converterTransacaoPluggy } from './bancos/pluggy';
import { converterTransacaoInter } from './bancos/inter-pj';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const HOJE = '2026-03-15';

describe('período digitado', () => {
  it('entende mês por nome, número e intervalo', () => {
    expect(interpretarPeriodo('mar 2026', HOJE)).toEqual({ de: '2026-03-01', ate: '2026-03-01' });
    expect(interpretarPeriodo('março/26', HOJE)).toEqual({ de: '2026-03-01', ate: '2026-03-01' });
    expect(interpretarPeriodo('03/2026', HOJE)).toEqual({ de: '2026-03-01', ate: '2026-03-01' });
    expect(interpretarPeriodo('2026-03', HOJE)).toEqual({ de: '2026-03-01', ate: '2026-03-01' });
    expect(interpretarPeriodo('2026', HOJE)).toEqual({ de: '2026-01-01', ate: '2026-12-01' });
    expect(interpretarPeriodo('jan a mar 2026', HOJE)).toEqual({ de: '2026-01-01', ate: '2026-03-01' });
    expect(interpretarPeriodo('histórico', HOJE)).toEqual({ de: null, ate: null });
    expect(interpretarPeriodo('qualquer coisa', HOJE)).toBeNull();
  });

  it('atalhos de 3 e 6 meses terminam no mês atual', () => {
    expect(periodoDoAtalho('3m', HOJE)).toEqual({ de: '2026-01-01', ate: '2026-03-01' });
    expect(periodoDoAtalho('6m', HOJE)).toEqual({ de: '2025-10-01', ate: '2026-03-01' });
    expect(periodoDoAtalho('tudo', HOJE)).toEqual({ de: null, ate: null });
    expect(periodoDaUrl({ periodo: '6m' }, HOJE)).toMatchObject({ de: '2025-10-01', atalho: '6m' });
  });
});

describe('categorias editáveis', () => {
  it('cria, renomeia, reordena, remove e restaura sem apagar nada', async () => {
    const id = await criarCategoria(c.db, c.dono, { nome: 'Streaming', tipo: 'despesa', escopo: 'pf' });
    await expect(criarCategoria(c.db, c.dono, { nome: 'streaming', tipo: 'despesa', escopo: 'pf' })).rejects.toThrow(/já existe/i);
    // O mesmo nome pode existir no PJ (caixas independentes).
    await criarCategoria(c.db, c.dono, { nome: 'Streaming', tipo: 'despesa', escopo: 'pj' });

    await renomearCategoria(c.db, c.dono, id, 'Assinaturas');
    let pf = (await listarCategorias(c.db, c.dono, 'pf')).filter((x) => x.tipo === 'despesa');
    expect(pf.at(-1)!.nome).toBe('Assinaturas');

    await moverCategoria(c.db, c.dono, id, 'subir');
    pf = (await listarCategorias(c.db, c.dono, 'pf')).filter((x) => x.tipo === 'despesa');
    expect(pf.at(-2)!.id).toBe(id);

    await removerCategoria(c.db, c.dono, id);
    expect((await listarCategorias(c.db, c.dono, 'pf')).some((x) => x.id === id)).toBe(false);
    expect((await listarCategoriasRemovidas(c.db, c.dono, 'pf')).some((x) => x.id === id)).toBe(true);
    await restaurarCategoria(c.db, c.dono, id);
    expect((await listarCategorias(c.db, c.dono, 'pf')).some((x) => x.id === id)).toBe(true);
  });

  it('cria as categorias iniciais só do caixa que não tem nenhuma, uma única vez', async () => {
    const { db, fechar } = await criarBancoDeTeste();
    try {
      const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono2@exemplo.test', papel: 'dono' }).returning();
      const dono = await carregarAcesso(db, u!.id);
      expect(await garantirCategoriasDoEscopo(db, dono, 'pf')).toBe(8);
      expect(await listarCategorias(db, dono, 'pf')).toHaveLength(8);
      expect(await listarCategorias(db, dono, 'pj')).toHaveLength(0);
      // Com alguma categoria (mesmo removida), não recria nada: o que a pessoa tirou continua fora.
      const [primeira] = await listarCategorias(db, dono, 'pf');
      await removerCategoria(db, dono, primeira!.id);
      expect(await garantirCategoriasDoEscopo(db, dono, 'pf')).toBe(0);
      expect(await listarCategorias(db, dono, 'pf')).toHaveLength(7);
    } finally {
      await fechar();
    }
  });

  it('leitor não edita categoria', async () => {
    await expect(criarCategoria(c.db, c.leitor, { nome: 'X', tipo: 'despesa', escopo: 'pj' })).rejects.toThrow();
  });
});

describe('DRE', () => {
  it('separa receitas, custos de show e despesas; fatura e transferência não entram', () => {
    const d = montarDre(
      'pj',
      '2026-01-01',
      '2026-02-01',
      [
        { grupo: 'receita', categoriaId: 'r', nome: 'Shows', mes: '2026-01-01', total: 100_000 },
        { grupo: 'custo', categoriaId: 'c', nome: 'Equipe', mes: '2026-01-01', total: 30_000 },
        { grupo: 'despesa', categoriaId: 'd', nome: 'Administrativo', mes: '2026-02-01', total: 20_000 },
      ],
      1,
    );
    expect(d).toMatchObject({
      receitasCentavos: 100_000,
      custosCentavos: 30_000,
      resultadoBrutoCentavos: 70_000,
      despesasCentavos: 20_000,
      resultadoCentavos: 50_000,
      margemBp: 5000,
      semValor: 1,
    });
    expect(d.meses.map((m) => m.resultadoCentavos)).toEqual([70_000, -20_000]);
  });

  it('no banco: só o escopo pedido, compra no cartão entra, pagamento de fatura não', async () => {
    await criarLancamento(c.db, c.dono, {
      tipo: 'receita', descricao: 'Cachê exemplo', categoriaId: c.cat('Shows'), valorCentavos: 500_000,
      vencimento: '2031-05-10', caixaId: c.caixas.pj, formaPagamento: 'pix',
    });
    await criarLancamento(c.db, c.dono, {
      tipo: 'despesa', descricao: 'Compra cartão exemplo', categoriaId: c.cat('Logística'), valorCentavos: 10_000,
      vencimento: '2031-05-10', dataCompra: '2031-05-10', caixaId: c.caixas.pj, cartaoId: c.cartaoPj, formaPagamento: 'cartao_credito',
    });
    await criarLancamento(c.db, c.dono, {
      tipo: 'despesa', descricao: 'Mercado exemplo', categoriaId: c.catPf('Mercado e alimentação'), valorCentavos: 7_000,
      vencimento: '2031-05-10', caixaId: c.caixas.pf, formaPagamento: 'pix',
    });
    const pj = await dre(c.db, c.dono, { escopo: 'pj', de: '2031-05-01', ate: '2031-05-01' });
    expect(pj.receitasCentavos).toBe(500_000);
    expect(pj.despesasCentavos).toBe(10_000);
    const pf = await dre(c.db, c.dono, { escopo: 'pf', de: '2031-05-01', ate: '2031-05-01' });
    expect(pf.receitasCentavos).toBe(0);
    expect(pf.despesasCentavos).toBe(7_000);
  });
});

describe('saúde do caixa', () => {
  const base = {
    saldoCentavos: 1_000_000,
    reservaCentavos: 1_000_000,
    gastoMedioCentavos: 100_000,
    ultimosMeses: [],
    menorSaldoProjetado: { mes: '2026-04-01', saldoCentavos: 900_000 },
    atrasadasPagar: 0,
    valorAtrasadoCentavos: 0,
    atrasadasReceber: 0,
    itensSemValor: 0,
    orcamentosEstourados: [],
  };
  it('tudo em dia: caixa saudável', () => {
    const r = recomendar('pj', base);
    expect(r.nivel).toBe('bom');
    expect(r.mesesDeFolego).toBe(10);
  });
  it('projeção negativa e contas atrasadas são críticas', () => {
    const r = recomendar('pj', {
      ...base,
      atrasadasPagar: 2,
      valorAtrasadoCentavos: 5000,
      menorSaldoProjetado: { mes: '2026-05-01', saldoCentavos: -10 },
    });
    expect(r.nivel).toBe('critico');
    expect(r.recomendacoes.map((x) => x.chave)).toEqual(expect.arrayContaining(['projecao-negativa', 'contas-atrasadas']));
  });
  it('fôlego curto e reserva baixa', () => {
    const r = recomendar('pj', { ...base, saldoCentavos: 150_000, reservaCentavos: 0 });
    expect(r.recomendacoes.map((x) => x.chave)).toEqual(expect.arrayContaining(['folego-curto', 'reserva-baixa']));
  });
  it('avisa orçamento perto do limite com o percentual configurado', () => {
    const r = recomendar('pj', {
      ...base,
      orcamentosEmAlerta: [{ nome: 'Combustível', percentual: 82 }],
      alertaOrcamentoPct: 80,
    });
    expect(r.recomendacoes.find((x) => x.chave === 'orcamento-alerta')?.texto).toBe(
      'Combustível passou de 80% do mês',
    );
    const r90 = recomendar('pj', {
      ...base,
      orcamentosEmAlerta: [{ nome: 'Combustível', percentual: 92 }],
      alertaOrcamentoPct: 90,
    });
    expect(r90.recomendacoes.find((x) => x.chave === 'orcamento-alerta')?.texto).toBe(
      'Combustível passou de 90% do mês',
    );
  });
});

describe('metas', () => {
  it('cria, mostra progresso, conclui uma vez e arquiva', async () => {
    const id = await criarMeta(c.db, c.dono, { escopo: 'pj', nome: 'Caixa operacional', valorAlvoCentavos: 5_000_000, icone: 'cofre', valorAtualCentavos: 1_250_000 });
    let [m] = (await listarMetas(c.db, c.dono, { escopo: 'pj', concluidas: false })).filter((x) => x.id === id);
    expect(m).toMatchObject({ percentual: 25, comemorar: false });

    const meta2 = await criarMeta(c.db, c.dono, { escopo: 'pf', nome: 'Viagem', valorAlvoCentavos: 100, valorAtualCentavos: 100 });
    [m] = (await listarMetas(c.db, c.dono, { concluidas: false })).filter((x) => x.id === meta2);
    expect(m).toMatchObject({ percentual: 100, comemorar: true });
    await marcarComemorada(c.db, c.dono, meta2);
    expect((await listarMetas(c.db, c.dono, { concluidas: false })).some((x) => x.id === meta2)).toBe(false);
    expect((await listarMetas(c.db, c.dono, { concluidas: true })).some((x) => x.id === meta2)).toBe(true);

    await removerMeta(c.db, c.dono, id);
    expect((await listarMetas(c.db, c.dono)).some((x) => x.id === id)).toBe(false);
  });

  it('meta pelo saldo do escopo usa só o caixa dele', async () => {
    const saldoPf = (await saldosPorCaixa(c.db, c.dono, 'pf')).reduce((s, x) => s + x.saldoCentavos, 0);
    const id = await criarMeta(c.db, c.dono, { escopo: 'pf', nome: 'Reserva pessoal', valorAlvoCentavos: 999_999_999, fonte: 'saldo_escopo' });
    const [m] = (await listarMetas(c.db, c.dono)).filter((x) => x.id === id);
    expect(m!.valorAtualCentavos).toBe(Math.max(0, saldoPf));
  });
});

describe('preferências e ordem das abas', () => {
  it('aplica a ordem salva e coloca abas novas no fim', () => {
    expect(aplicarOrdem(['a', 'b', 'c', 'd'] as const, ['c', 'a', 'x'])).toEqual(['c', 'a', 'b', 'd']);
    expect(moverNaOrdem(['a', 'b', 'c'], 'c', 'subir')).toEqual(['a', 'c', 'b']);
    expect(moverNaOrdem(['a', 'b', 'c'], 'a', 'subir')).toEqual(['a', 'b', 'c']);
  });
  it('guarda por usuário', async () => {
    await salvarPreferencia(c.db, c.dono.usuarioId, 'teste', ['x']);
    await salvarPreferencia(c.db, c.dono.usuarioId, 'teste', ['y']);
    expect(await lerPreferencia(c.db, c.dono.usuarioId, 'teste', [])).toEqual(['y']);
    expect(await lerPreferencia(c.db, c.financeiro.usuarioId, 'teste', ['padrão'])).toEqual(['padrão']);
  });
});

describe('avisos de vencimento', () => {
  it('avisa o que vence hoje e amanhã, e resume as atrasadas', () => {
    const a = montarAvisos(
      'pj',
      '2026-03-15',
      [{ id: '1', tipo: 'lancamento', descricao: 'Contador', vencimento: '2026-03-01', valorCentavos: 50000 }],
      [
        { id: '2', tipo: 'lancamento', descricao: 'Internet', vencimento: '2026-03-15', valorCentavos: 15000 },
        { id: '3', tipo: 'fatura', descricao: 'Fatura Cartão', vencimento: '2026-03-16', valorCentavos: 90000 },
        { id: '4', tipo: 'lancamento', descricao: 'Aluguel', vencimento: '2026-03-20', valorCentavos: 1 },
      ],
    );
    expect(a.map((x) => x.titulo)).toEqual([
      'Empresa (PJ): conta vence hoje',
      'Empresa (PJ): conta vence amanhã',
      'Empresa (PJ): 1 conta atrasada',
    ]);
    expect(new Set(a.map((x) => x.chave)).size).toBe(3);
  });
});

const OFX_CARTAO = `OFXHEADER:100
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CCACCTFROM><ACCTID>5555********4321</ACCTID></CCACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260305120000[-3:BRT]<TRNAMT>-120,50<FITID>A1<MEMO>POSTO EXEMPLO
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260306<TRNAMT>-300.00<FITID>A2<MEMO>LOJA EXEMPLO PARC 02/10
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260310<TRNAMT>900.00<FITID>A3<MEMO>PAGAMENTO RECEBIDO
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;

const OFX_CONTA = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>085<ACCTID>12345</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260310</DTPOSTED><TRNAMT>-900.00</TRNAMT><FITID>B1</FITID><MEMO>PAGAMENTO FATURA CARTAO</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20260311</DTPOSTED><TRNAMT>1.500,00</TRNAMT><FITID>B2</FITID><MEMO>PIX RECEBIDO EXEMPLO</MEMO></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe('OFX', () => {
  it('lê cartão (SGML) e conta (XML)', () => {
    const k = lerOfx(OFX_CARTAO);
    expect(k.tipo).toBe('cartao');
    expect(k.transacoes).toHaveLength(3);
    expect(k.transacoes[0]).toMatchObject({ data: '2026-03-05', valorCentavos: -12050, finalCartao: '4321', ehCartao: true });
    expect(k.transacoes[1]).toMatchObject({ parcelaNumero: 2, parcelaTotal: 10 });
    const ct = lerOfx(OFX_CONTA);
    expect(ct.tipo).toBe('conta');
    expect(ct.transacoes[1]!.valorCentavos).toBe(150000);
  });
  it('valores e parcelas', () => {
    expect(valorOfx('-1.234,56')).toBe(-123456);
    expect(valorOfx('1,234.56')).toBe(123456);
    expect(parcelaDaDescricao('Parcela 3 de 12')).toEqual({ numero: 3, total: 12 });
    expect(parcelaDaDescricao('DATA 12/03')).toBeNull();
    expect(() => lerOfx('não é ofx')).toThrow(/OFX/);
  });
  it('classifica: pagamento de fatura nunca é despesa; crédito na fatura não é compra', () => {
    expect(classificar({ idExterno: '1', data: '2026-03-10', descricao: 'PAGAMENTO FATURA CARTAO', valorCentavos: -900 }).classe).toBe('pagamento_fatura');
    expect(classificar({ idExterno: '1', data: '2026-03-10', descricao: 'PAGAMENTO RECEBIDO', valorCentavos: 900, ehCartao: true }).classe).toBe('ignorada');
    expect(classificar({ idExterno: '1', data: '2026-03-10', descricao: 'LOJA', valorCentavos: -900, ehCartao: true }).classe).toBe('compra_cartao');
  });
});

describe('importação bancária', () => {
  it('identifica o cartão pelo final, não duplica e põe a compra na fatura', async () => {
    const k = lerOfx(OFX_CARTAO.replace('4321', '1111'));
    const r1 = await importarTransacoes(c.db, c.dono, { provedor: 'ofx', escopo: 'pj', transacoes: k.transacoes });
    expect(r1).toMatchObject({ novas: 3, repetidas: 0, cartoesNaoIdentificados: [] });
    const r2 = await importarTransacoes(c.db, c.dono, { provedor: 'ofx', escopo: 'pj', transacoes: k.transacoes });
    expect(r2).toMatchObject({ novas: 0, repetidas: 3 });

    const lista = await listarTransacoes(c.db, c.dono, { escopo: 'pj', classe: 'todas' });
    const posto = lista.find((t) => t.descricao.includes('POSTO'))!;
    expect(posto.cartaoId).toBe(c.cartaoPj);
    expect(lista.find((t) => t.descricao.includes('RECEBIDO'))!.classe).toBe('ignorada');

    const antes = (await saldosPorCaixa(c.db, c.dono, 'pj')).reduce((s, x) => s + x.saldoCentavos, 0);
    const lancId = await lancarTransacao(c.db, c.dono, posto.id, { categoriaId: c.cat('Logística') });
    const [l] = (await listarLancamentos(c.db, c.dono, { escopo: 'pj' })).filter((x) => x.id === lancId);
    expect(l).toMatchObject({ cartaoId: c.cartaoPj, formaPagamento: 'cartao_credito', valorCentavos: 12050 });
    expect(l!.faturaId).toBeTruthy();
    // Compra no cartão não mexe no caixa.
    expect((await saldosPorCaixa(c.db, c.dono, 'pj')).reduce((s, x) => s + x.saldoCentavos, 0)).toBe(antes);
    await expect(lancarTransacao(c.db, c.dono, posto.id, { categoriaId: c.cat('Logística') })).rejects.toThrow(/já foi lançado/);
  });

  it('pagamento de fatura na conta não vira despesa; final desconhecido é apontado', async () => {
    const ct = lerOfx(OFX_CONTA);
    await importarTransacoes(c.db, c.dono, { provedor: 'ofx', escopo: 'pj', transacoes: ct.transacoes });
    const pag = (await listarTransacoes(c.db, c.dono, { escopo: 'pj', classe: 'pagamento_fatura' }))[0]!;
    await expect(lancarTransacao(c.db, c.dono, pag.id, { categoriaId: c.cat('Administrativo') })).rejects.toThrow(/não vira despesa/);

    const r = await importarTransacoes(c.db, c.dono, { provedor: 'ofx', escopo: 'pj', transacoes: lerOfx(OFX_CARTAO.replace(/A(\d)/g, 'Z$1')).transacoes });
    expect(r.cartoesNaoIdentificados).toEqual(['4321']);
  });

  it('concilia com lançamento já existente em vez de duplicar', async () => {
    const { ids } = await criarLancamento(c.db, c.dono, {
      tipo: 'receita', descricao: 'Pix exemplo', categoriaId: c.cat('Outras receitas'), valorCentavos: 150000,
      vencimento: '2026-03-12', caixaId: c.caixas.pj, formaPagamento: 'pix',
    });
    const pix = (await listarTransacoes(c.db, c.dono, { escopo: 'pj', classe: 'pendente' })).find((t) => t.descricao.includes('PIX'))!;
    expect(pix.sugestao?.id).toBe(ids[0]);
    await conciliarTransacao(c.db, c.dono, pix.id, ids[0]!);
    const [l] = (await listarLancamentos(c.db, c.dono, { escopo: 'pj' })).filter((x) => x.id === ids[0]);
    expect(l).toMatchObject({ status: 'pago', dataPagamento: '2026-03-11' });
  });

  it('converte movimentos da Pluggy e do Inter', () => {
    expect(
      converterTransacaoPluggy(
        { id: 'p1', date: '2026-03-02T00:00:00Z', description: 'Loja', amount: 50.1, type: 'DEBIT', creditCardMetadata: { installmentNumber: 1, totalInstallments: 3, cardNumber: '9876' } },
        { type: 'CREDIT', number: null },
      ),
    ).toMatchObject({ valorCentavos: -5010, ehCartao: true, finalCartao: '9876', parcelaNumero: 1, parcelaTotal: 3 });
    expect(converterTransacaoInter({ idTransacao: 'i1', dataTransacao: '2026-03-02', tipoOperacao: 'D', valor: '10.00', titulo: 'Pix' })).toMatchObject({
      valorCentavos: -1000,
    });
  });
});
