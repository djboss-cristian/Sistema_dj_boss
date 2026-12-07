import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, ne } from 'drizzle-orm';
import { contrato, evento, eventoParcela, hold, lancamento, modeloContrato, negociacao, negociacaoHistorico } from '@djboss/db/schema';
import { AcessoNegado, tem } from '@djboss/core';
import { criarEvento, definirParcelas, registrarRepasse, quartaDoRepasse } from '@djboss/eventos';
import { abrirFicha } from '../../producao/src/ficha';
import { montarCenario } from '../../eventos/src/teste-apoio';
import { criarCliente } from './clientes';
import { criarHold, criarNegociacao, moverEtapa } from './funil';
import { lerModelo, preencherContrato, valoresDoContrato } from './contrato';
import {
  clientesParaReativar,
  contratosDoCliente,
  contratosDoShow,
  fecharVenda,
  lembretesDoCrm,
  simulacaoDaNegociacao,
  marcarParceria,
  parceriasDaCarteira,
  posVendaPendentes,
  prepararContrato,
  registrarContrato,
  registrarModeloContrato,
  registrarPosVenda,
  situacaoParceria,
  sugerirProximaData,
} from './venda';
import { docxDeExemplo, textoDoDocx } from './teste-docx';
import { salvarSimulacao } from '@djboss/simulador';

let c: Awaited<ReturnType<typeof montarCenario>>;
let casa: string;
let casaOutra: string;
let neg: string;
let negAVista: string;

const PARCELAS = [
  { vencimento: '2027-03-06', valorCentavos: 300000 },
  { vencimento: '2027-04-06', valorCentavos: 300000 },
  { vencimento: '2027-05-06', valorCentavos: 300000 },
];
const VENDA = { data: '2027-03-06', inicio: '22:00', cidade: 'Curitiba', uf: 'PR', cacheCentavos: 900000, parcelas: PARCELAS };

beforeAll(async () => {
  c = await montarCenario();
  casa = await criarCliente(c.db, c.vendedor, { nome: 'Casa Exemplo Curitiba', razaoSocial: 'Casa Exemplo Ltda', cidade: 'Curitiba', uf: 'PR' });
  casaOutra = await criarCliente(c.db, c.vendedor2, { nome: 'Casa do Outro Vendedor', cidade: 'Joinville', uf: 'SC' });
  neg = await criarNegociacao(c.db, c.vendedor, { clienteId: casa, titulo: 'Aniversário da casa', valorCentavos: 900000 });
  negAVista = await criarNegociacao(c.db, c.vendedor, { clienteId: casa, titulo: 'Festa de inverno' });
  await criarHold(c.db, c.vendedor, neg, { data: '2027-03-06', validade: '2027-03-01' }, '2027-02-01');
});
afterAll(() => c.fechar());

// ---------------------------------------------------------------------------

describe('modelo de contrato (.docx)', () => {
  it('lista os campos do modelo e avisa os que faltam', () => {
    const m = lerModelo(docxDeExemplo(['Contratante: {contratante}', 'Data: {data}', 'Valor: {valor}', 'Extra: {apelido}']));
    expect(m.campos).toEqual(['contratante', 'data', 'valor', 'apelido']);
    expect(m.faltando).toEqual(['cidade', 'forma_de_pagamento', 'parcelas']);
    expect(m.desconhecidos).toEqual(['apelido']);
  });

  it('recusa arquivo que não é .docx e campo mal escrito', () => {
    expect(() => lerModelo(new TextEncoder().encode('não sou um docx'))).toThrow(/\.docx/);
    expect(() => lerModelo(docxDeExemplo(['Contratante: {contratante']))).toThrow(/campo/i);
  });

  it('preenche os campos com os valores formatados (à vista e parcelado)', () => {
    const base = { contratante: 'Casa Exemplo Ltda', data: '2027-03-06', cidade: 'Curitiba', uf: 'PR', cacheCentavos: 900000 };
    const avista = valoresDoContrato({ ...base, parcelas: [] });
    expect(avista).toMatchObject({ data: '06/03/2027', cidade: 'Curitiba/PR', forma_de_pagamento: 'À vista' });
    expect(avista.valor).toMatch(/R\$\s9\.000,00/);
    expect(avista.parcelas).toMatch(/^Parcela única de R\$\s9\.000,00/);

    const parcelado = valoresDoContrato({ ...base, parcelas: PARCELAS });
    expect(parcelado.forma_de_pagamento).toBe('Parcelado em 3 vezes');
    expect(parcelado.parcelas).toMatch(/1ª parcela: R\$\s3\.000,00 em 06\/03\/2027; 2ª parcela: R\$\s3\.000,00 em 06\/04\/2027; 3ª parcela/);

    const modelo = docxDeExemplo(['Contratante: {contratante}', 'Valor: {valor} ({forma_de_pagamento})', 'Sem valor: [{apelido}]']);
    const texto = textoDoDocx(preencherContrato(modelo, parcelado));
    expect(texto).toMatch(/Contratante: Casa Exemplo Ltda/);
    expect(texto).toMatch(/Valor: R\$\s9\.000,00 \(Parcelado em 3 vezes\)/);
    expect(texto).toMatch(/Sem valor: \[\]/);
  });
});

// ---------------------------------------------------------------------------

describe('fechar venda', () => {
  let eventoId: string;

  it('dois cliques ao mesmo tempo criam um show só, com as parcelas uma vez', async () => {
    const [r1, r2] = await Promise.all([
      fecharVenda(c.db, c.vendedor, neg, VENDA),
      fecharVenda(c.db, c.vendedor, neg, VENDA),
    ]);
    expect(r1.eventoId).toBe(r2.eventoId);
    expect([r1.criado, r2.criado].sort()).toEqual([false, true]);
    eventoId = r1.eventoId;

    const shows = await c.db.select().from(evento).where(eq(evento.id, eventoId));
    expect(shows).toHaveLength(1);
    expect(shows[0]).toMatchObject({ origem: 'crm', status: 'verde', clienteId: casa, vendedorId: c.vendedor.usuarioId, cacheCentavos: 900000, nome: 'Aniversário da casa' });
    const parcelas = await c.db.select().from(eventoParcela).where(and(eq(eventoParcela.eventoId, eventoId), eq(eventoParcela.ativo, true)));
    expect(parcelas).toHaveLength(3);
    const ls = await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, eventoId), ne(lancamento.status, 'cancelado')));
    expect(ls).toHaveLength(6);
    expect(ls.filter((l) => l.origemEvento === 'cache').map((l) => l.vencimento).sort()).toEqual(PARCELAS.map((p) => quartaDoRepasse(p.vencimento)));
  });

  it('a negociação fica fechada, ligada ao show, e o hold vira show', async () => {
    const [n] = await c.db.select().from(negociacao).where(eq(negociacao.id, neg));
    expect(n).toMatchObject({ etapa: 'fechado', eventoId, valorCentavos: 900000 });
    const hs = await c.db.select().from(hold).where(eq(hold.negociacaoId, neg));
    expect(hs.map((h) => h.situacao)).toEqual(['convertido']);
    const fechados = await c.db
      .select()
      .from(negociacaoHistorico)
      .where(and(eq(negociacaoHistorico.negociacaoId, neg), eq(negociacaoHistorico.para, 'fechado')));
    expect(fechados).toHaveLength(1);
  });

  it('fechar de novo devolve o mesmo show, sem criar nada', async () => {
    const r = await fecharVenda(c.db, c.vendedor, neg, { ...VENDA, cacheCentavos: 1 });
    expect(r).toEqual({ eventoId, criado: false });
    expect(await c.db.select().from(evento).where(eq(evento.origem, 'crm'))).toHaveLength(1);
  });

  it('à vista: um cachê só, como os shows de hoje', async () => {
    const r = await fecharVenda(c.db, c.vendedor, negAVista, { ...VENDA, data: '2027-06-12', cacheCentavos: 500000, parcelas: [] });
    const ls = await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, r.eventoId), ne(lancamento.status, 'cancelado')));
    expect(ls.map((l) => [l.origemEvento, l.parcelaNumero, l.valorCentavos]).sort()).toEqual([
      ['cache', null, 500000],
      ['comissao', null, 100000],
    ]);
  });

  it('parcelas que não somam o cachê não criam nada; negociação perdida não fecha', async () => {
    const n2 = await criarNegociacao(c.db, c.vendedor, { clienteId: casa, titulo: 'Réveillon' });
    const antes = (await c.db.select().from(evento)).length;
    await expect(
      fecharVenda(c.db, c.vendedor, n2, { ...VENDA, parcelas: [{ vencimento: '2027-03-06', valorCentavos: 100 }, { vencimento: '2027-04-06', valorCentavos: 100 }] }),
    ).rejects.toThrow(/soma/i);
    expect((await c.db.select().from(evento)).length).toBe(antes);
    const [n] = await c.db.select().from(negociacao).where(eq(negociacao.id, n2));
    expect(n).toMatchObject({ etapa: 'lead', eventoId: null });

    await moverEtapa(c.db, c.vendedor, n2, 'perdido', 'Fechou com outro DJ');
    await expect(fecharVenda(c.db, c.vendedor, n2, VENDA)).rejects.toThrow(/perdida/i);
  });

  it('carteira: ninguém fecha venda de negociação de outra carteira; quem não tem CRM também não', async () => {
    const n = await criarNegociacao(c.db, c.vendedor2, { clienteId: casaOutra, titulo: 'Show do outro' });
    await expect(fecharVenda(c.db, c.vendedor, n, VENDA)).rejects.toThrow(AcessoNegado);
    await expect(fecharVenda(c.db, c.producao, neg, VENDA)).rejects.toThrow(AcessoNegado);
  });

  // ---------------------------------------------------------------------------

  describe('contrato', () => {
    it('sem modelo enviado, nenhum contrato é gerado', async () => {
      await expect(prepararContrato(c.db, c.vendedor, eventoId)).rejects.toThrow(/modelo de contrato/i);
      expect(await c.db.select().from(contrato)).toHaveLength(0);
    });

    it('só o dono envia o modelo; o novo substitui o anterior', async () => {
      await expect(
        registrarModeloContrato(c.db, c.vendedor, { nomeArquivo: 'modelo.docx', caminho: 'modelos/a.docx', tamanhoBytes: 1000 }),
      ).rejects.toThrow(AcessoNegado);
      await registrarModeloContrato(c.db, c.dono, { nomeArquivo: 'modelo antigo.docx', caminho: 'modelos/a.docx', tamanhoBytes: 1000 });
      await registrarModeloContrato(c.db, c.dono, { nomeArquivo: 'modelo.docx', caminho: 'modelos/b.docx', tamanhoBytes: 1200 });
      const ativos = await c.db.select().from(modeloContrato).where(eq(modeloContrato.ativo, true));
      expect(ativos.map((m) => m.caminho)).toEqual(['modelos/b.docx']);
    });

    it('com modelo: valores do show e do cliente, e cada geração é uma nova versão', async () => {
      const p = await prepararContrato(c.db, c.vendedor, eventoId);
      expect(p.modelo.caminho).toBe('modelos/b.docx');
      expect(p.valores).toMatchObject({ contratante: 'Casa Exemplo Ltda', data: '06/03/2027', cidade: 'Curitiba/PR', forma_de_pagamento: 'Parcelado em 3 vezes' });

      const v1 = await registrarContrato(c.db, c.vendedor, { eventoId, modeloId: p.modelo.id, caminho: `${eventoId}/1.docx` });
      const v2 = await registrarContrato(c.db, c.vendedor, { eventoId, modeloId: p.modelo.id, caminho: `${eventoId}/2.docx` });
      expect([v1.versao, v2.versao]).toEqual([1, 2]);
      expect(v2.nomeArquivo).toMatch(/v2\.docx$/);
      expect((await contratosDoShow(c.db, c.vendedor, eventoId)).map((x) => x.versao)).toEqual([2, 1]);
      expect((await contratosDoCliente(c.db, c.vendedor, casa)).map((x) => x.versao)).toEqual([2, 1]);
    });

    it('carteira: outro vendedor não gera nem vê os contratos', async () => {
      await expect(prepararContrato(c.db, c.vendedor2, eventoId)).rejects.toThrow(AcessoNegado);
      await expect(contratosDoCliente(c.db, c.vendedor2, casa)).rejects.toThrow(AcessoNegado);
    });
  });

  // ---------------------------------------------------------------------------

  describe('pós-venda', () => {
    it('lembra do show que passou sem retorno, só para a carteira dele', async () => {
      expect((await posVendaPendentes(c.db, c.vendedor, '2027-03-10')).map((p) => p.eventoId)).toEqual([eventoId]);
      expect(await posVendaPendentes(c.db, c.vendedor2, '2027-03-10')).toEqual([]);
      // Antes do show não há o que lembrar.
      expect(await posVendaPendentes(c.db, c.vendedor, '2027-03-05')).toEqual([]);
    });

    it('registra o retorno, sugere a próxima data e para de lembrar', async () => {
      await expect(registrarPosVenda(c.db, c.vendedor2, eventoId, { feedback: 'X' }, '2027-03-10')).rejects.toThrow(AcessoNegado);
      await expect(registrarPosVenda(c.db, c.vendedor, eventoId, { nota: 6, feedback: 'X' }, '2027-03-10')).rejects.toThrow(/nota/i);
      const r = await registrarPosVenda(c.db, c.vendedor, eventoId, { nota: 5, feedback: 'Casa cheia, querem repetir.' }, '2027-03-10');
      expect(r.proximaDataSugerida).toBe('2027-06-04'); // um show só: 90 dias depois dele
      expect(await posVendaPendentes(c.db, c.vendedor, '2027-03-10')).toEqual([]);
      await expect(registrarPosVenda(c.db, c.vendedor, eventoId, { feedback: 'De novo' }, '2027-03-10')).rejects.toThrow(/já tem/i);
    });
  });
});

// ---------------------------------------------------------------------------

describe('próxima data sugerida', () => {
  it('usa o intervalo de costume da casa (mediana entre os shows)', () => {
    expect(sugerirProximaData(['2026-01-01', '2026-03-02', '2026-05-01'], '2026-05-10')).toBe('2026-06-30');
    // Se a data já passou, anda mais um intervalo.
    expect(sugerirProximaData(['2026-01-01', '2026-03-02', '2026-05-01'], '2026-08-01')).toBe('2026-08-29');
  });

  it('com menos de dois shows, 90 dias depois do último (ou de hoje)', () => {
    expect(sugerirProximaData(['2026-05-01'], '2026-05-10')).toBe('2026-07-30');
    expect(sugerirProximaData([], '2026-05-10')).toBe('2026-08-08');
  });
});

describe('parcerias: três datas por ano, com 2 a 3 meses entre elas', () => {
  it('mostra quantas faltam, a próxima janela e quando lembrar', () => {
    const s = situacaoParceria(['2027-01-10', '2027-03-20'], '2027-05-01');
    expect(s).toMatchObject({ datasNoAno: 2, faltam: 1, janela: { de: '2027-05-19', ate: '2027-06-18' }, lembrar: false });
    expect(situacaoParceria(['2027-01-10', '2027-03-20'], '2027-05-10').lembrar).toBe(true);
    // Já tem data marcada à frente: não precisa lembrar.
    expect(situacaoParceria(['2027-01-10', '2027-03-20', '2027-06-01'], '2027-05-10')).toMatchObject({ datasNoAno: 3, faltam: 0, lembrar: false });
    // Ano sem nenhuma data: lembra já.
    expect(situacaoParceria([], '2027-02-01')).toMatchObject({ datasNoAno: 0, faltam: 3, janela: null, lembrar: true });
  });

  it('marca a parceria só na própria carteira e lista com a situação', async () => {
    await expect(marcarParceria(c.db, c.vendedor2, casa, true)).rejects.toThrow(AcessoNegado);
    await marcarParceria(c.db, c.vendedor, casa, true);
    const lista = await parceriasDaCarteira(c.db, c.vendedor, '2027-05-10');
    expect(lista.map((p) => p.clienteId)).toEqual([casa]);
    expect(lista[0]!.situacao.datasNoAno).toBe(2); // março (parcelado) e junho (à vista)
    expect(await parceriasDaCarteira(c.db, c.vendedor2, '2027-05-10')).toEqual([]);
  });
});

describe('reativação: clientes sem contato há 6 meses ou mais', () => {
  it('lista da carteira quem está parado ou nunca teve contato', async () => {
    const antiga = await criarCliente(c.db, c.vendedor, { nome: 'Casa Antiga', cidade: 'Londrina', uf: 'PR' });
    const nunca = await criarCliente(c.db, c.vendedor, { nome: 'Casa Sem Contato', cidade: 'Maringá', uf: 'PR' });
    await criarEvento(c.db, c.dono, { nome: 'Show antigo', data: '2026-01-10', cidade: 'Londrina', clienteId: antiga, cacheCentavos: 400000, status: 'verde' });

    const lista = await clientesParaReativar(c.db, c.vendedor, '2027-09-01');
    const ids = lista.map((x) => x.id);
    expect(ids).toContain(antiga);
    expect(ids).toContain(nunca);
    expect(ids).not.toContain(casa); // show em junho de 2027
    expect(ids).not.toContain(casaOutra); // outra carteira
    expect(lista.find((x) => x.id === antiga)).toMatchObject({ ultimoContato: '2026-01-10' });
    expect(lista.find((x) => x.id === nunca)).toMatchObject({ ultimoContato: null });
    // Primeiro quem nunca teve contato, depois o contato mais antigo.
    expect(ids.indexOf(nunca)).toBeLessThan(ids.indexOf(antiga));
  });
});

describe('CRM desligado não quebra eventos, financeiro e produção', () => {
  it('quem não tem CRM trabalha normalmente no show que veio do CRM', async () => {
    expect(tem(c.financeiro, 'crm', 'ver')).toBe(false);
    expect(await lembretesDoCrm(c.db, c.financeiro, '2027-03-10')).toEqual({ posVenda: [], parcerias: [] });

    const [show] = await c.db.select().from(evento).where(eq(evento.nome, 'Aniversário da casa'));
    await definirParcelas(c.db, c.financeiro, show!.id, PARCELAS);
    const quarta = quartaDoRepasse(PARCELAS[0]!.vencimento);
    const r = await registrarRepasse(c.db, c.financeiro, { quarta, dataRecebimento: quarta, valorRecebidoCentavos: 240000, eventoIds: [show!.id] });
    expect(r.esperadoCentavos).toBe(240000);

    const ficha = await abrirFicha(c.db, c.dono, show!.id);
    expect(ficha.eventoId).toBe(show!.id);
  });

  it('show criado sem CRM continua igual', async () => {
    const id = await criarEvento(c.db, c.dono, { nome: 'Show manual', data: '2027-08-07', cidade: 'Cidade Exemplo', cacheCentavos: 300000, status: 'verde' });
    const [e] = await c.db.select().from(evento).where(eq(evento.id, id));
    expect(e!.origem).toBe('manual');
  });
});

// ---------------------------------------------------------------------------

describe('fechar venda com a ajuda de custo da simulação', () => {
  const entrada = (mais: Record<string, unknown> = {}) => ({
    origem: 'Curitiba/PR',
    destino: 'Ponta Grossa/PR',
    distanciaKm: 230,
    transporte: 'carro',
    kmPorLitro: '9,5',
    precoLitroCentavos: 619,
    precoLitroData: '2026-12-01',
    pessoas: 3,
    alimentacaoPorPessoaCentavos: 6_000,
    cacheCentavos: 800_000,
    data: '2027-07-10',
    ...mais,
  });

  it('a simulação da casa sugere a ajuda e o show nasce com a mesma ajudaCustoCentavos', async () => {
    const casaSim = await criarCliente(c.db, c.vendedor, { nome: 'Casa Simulada Exemplo', cidade: 'Ponta Grossa', uf: 'PR' });
    const negSim = await criarNegociacao(c.db, c.vendedor, { clienteId: casaSim, titulo: 'Show simulado', valorCentavos: 800_000 });
    expect(await simulacaoDaNegociacao(c.db, c.vendedor, negSim)).toBeNull();
    await salvarSimulacao(c.db, c.vendedor, { titulo: 'Ponta Grossa antiga', clienteId: casaSim, entrada: entrada({ ajudaCustoCentavos: 50_000 }) });
    await salvarSimulacao(c.db, c.vendedor, { titulo: 'Ponta Grossa em julho', clienteId: casaSim, entrada: entrada({ ajudaCustoCentavos: 150_000 }) });

    const s = await simulacaoDaNegociacao(c.db, c.vendedor, negSim);
    expect(s).toMatchObject({ titulo: 'Ponta Grossa em julho', cacheCentavos: 800_000, ajudaCustoCentavos: 150_000 });
    // Outra carteira não enxerga a simulação nem a negociação.
    await expect(simulacaoDaNegociacao(c.db, c.vendedor2, negSim)).rejects.toThrow(AcessoNegado);

    const r = await fecharVenda(c.db, c.vendedor, negSim, {
      ...VENDA,
      data: '2027-07-10',
      cidade: 'Ponta Grossa',
      cacheCentavos: 800_000,
      ajudaCustoCentavos: s!.ajudaCustoCentavos,
      parcelas: [],
    });
    const [e] = await c.db.select().from(evento).where(eq(evento.id, r.eventoId));
    expect(e).toMatchObject({ cacheCentavos: 800_000, ajudaCustoCentavos: 150_000 });
    // A comissão da agência incide só sobre o artístico (800.000 − 150.000), como no simulador.
    const ls = await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, r.eventoId), ne(lancamento.status, 'cancelado')));
    expect(ls.find((l) => l.origemEvento === 'comissao')!.valorCentavos).toBe(130_000);
  });

  it('ajuda maior ou igual ao valor total é recusada e não cria o show', async () => {
    const casaSim = await criarCliente(c.db, c.vendedor, { nome: 'Casa Ajuda Grande Exemplo', cidade: 'Castro', uf: 'PR' });
    const n = await criarNegociacao(c.db, c.vendedor, { clienteId: casaSim, titulo: 'Ajuda demais' });
    await expect(
      fecharVenda(c.db, c.vendedor, n, { ...VENDA, data: '2027-07-17', cacheCentavos: 300_000, ajudaCustoCentavos: 300_000, parcelas: [] }),
    ).rejects.toThrow(/ajuda/i);
    const [neg2] = await c.db.select().from(negociacao).where(eq(negociacao.id, n));
    expect(neg2!.eventoId).toBeNull();
  });
});
