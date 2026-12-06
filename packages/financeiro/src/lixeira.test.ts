import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apagar, restaurar } from '@djboss/core';
import {
  alertasDeOrcamento,
  criarDespesaRecorrente,
  criarLancamento,
  criarMeta,
  custoMensal,
  custoNoPeriodo,
  definirOrcamento,
  dre,
  faturasDoCartao,
  fluxoDeCaixa,
  listarLancamentos,
  listarMetas,
  resumoDoPainel,
  saldosPorCaixa,
} from './index';
import { montarCenario } from './teste-apoio';

// Cada soma do financeiro: o que está na lixeira não soma; restaurado, volta a somar.
let c: Awaited<ReturnType<typeof montarCenario>>;
const hoje = '2027-04-05';
let recebido: string;
let aPagar: string;
let compra: string;
let modelo: string;
beforeAll(async () => {
  c = await montarCenario();
  const base = { caixaId: c.caixas.pj, formaPagamento: 'pix' as const };
  recebido = (await criarLancamento(c.db, c.financeiro, {
    ...base,
    tipo: 'receita',
    descricao: 'Recebido (exemplo)',
    categoriaId: c.cat('Shows'),
    valorCentavos: 100000,
    vencimento: '2027-04-02',
    pago: true,
    dataPagamento: '2027-04-02',
  })).ids[0]!;
  aPagar = (await criarLancamento(c.db, c.financeiro, {
    ...base,
    tipo: 'despesa',
    descricao: 'A pagar (exemplo)',
    categoriaId: c.cat('Logística'),
    valorCentavos: 40000,
    vencimento: '2027-04-08',
  })).ids[0]!;
  compra = (await criarLancamento(c.db, c.financeiro, {
    caixaId: c.caixas.pj,
    tipo: 'despesa',
    descricao: 'Compra no cartão (exemplo)',
    categoriaId: c.cat('Equipe'),
    valorCentavos: 25000,
    formaPagamento: 'cartao_credito',
    cartaoId: c.cartaoPj,
    dataCompra: '2027-04-04',
    vencimento: '2027-05-10',
  })).ids[0]!;
  modelo = await criarDespesaRecorrente(
    c.db,
    c.financeiro,
    {
      ...base,
      formaPagamento: 'boleto',
      tipo: 'fixa_mensal',
      descricao: 'Aluguel (exemplo)',
      categoriaId: c.cat('Imóvel'),
      valorCentavos: 300000,
      diaVencimento: 20,
      inicio: '2027-04-01',
    },
    { hoje },
  );
  await definirOrcamento(c.db, c.financeiro, c.cat('Logística'), 40000);
  await criarMeta(c.db, c.financeiro, { escopo: 'pj', nome: 'Reserva (exemplo)', valorAlvoCentavos: 10_000_000, fonte: 'saldo_escopo' });
});
afterAll(() => c.fechar());

const saldoPj = async () => (await saldosPorCaixa(c.db, c.financeiro, 'pj')).find((x) => x.caixaId === c.caixas.pj)!.saldoCentavos;
const fluxoAbril = async () =>
  (await fluxoDeCaixa(c.db, c.financeiro, { caixaId: c.caixas.pj, de: '2027-04-01', ate: '2027-05-01', hoje })).meses[0]!;
const dreAbril = () => dre(c.db, c.financeiro, { escopo: 'pj', de: '2027-04-01', ate: '2027-04-01' });

describe('apagado não soma (financeiro)', () => {
  it('saldosPorCaixa, fluxoDeCaixa, DRE e metas de saldo: o recebido apagado sai', async () => {
    const saldo = await saldoPj();
    const fluxo = await fluxoAbril();
    const d = await dreAbril();
    const meta = (await listarMetas(c.db, c.financeiro, { escopo: 'pj' }))[0]!;
    expect(meta.valorAtualCentavos).toBe(Math.max(0, saldo));

    const { lote } = await apagar(c.db, c.financeiro, 'lancamento', recebido);
    expect(await saldoPj()).toBe(saldo - 100000);
    expect((await fluxoAbril()).entradasRealizadas).toBe(fluxo.entradasRealizadas - 100000);
    expect((await dreAbril()).receitasCentavos).toBe(d.receitasCentavos - 100000);
    expect((await listarMetas(c.db, c.financeiro, { escopo: 'pj' }))[0]!.valorAtualCentavos).toBe(Math.max(0, saldo - 100000));
    expect((await listarLancamentos(c.db, c.financeiro, {})).some((l) => l.id === recebido)).toBe(false);

    await restaurar(c.db, c.financeiro, lote);
    expect(await saldoPj()).toBe(saldo);
    expect((await dreAbril()).receitasCentavos).toBe(d.receitasCentavos);
  });

  it('custoMensal, custoNoPeriodo, resumoDoPainel, orçamento e fluxo previsto: a conta a pagar apagada sai', async () => {
    const custo = await custoMensal(c.db, c.financeiro, '2027-04-01', 'pj');
    const periodo = await custoNoPeriodo(c.db, c.financeiro, { de: '2027-04-01', ate: '2027-04-01', escopo: 'pj' });
    const fluxo = await fluxoAbril();
    expect((await resumoDoPainel(c.db, c.financeiro, hoje, 'pj')).pagarProximas.some((x) => x.id === aPagar)).toBe(true);
    expect((await alertasDeOrcamento(c.db, c.financeiro, '2027-04-01', 'pj')).find((x) => x.nome === 'Logística')!.gastoCentavos).toBe(40000);

    const { lote } = await apagar(c.db, c.financeiro, 'lancamento', aPagar);
    expect((await custoMensal(c.db, c.financeiro, '2027-04-01', 'pj')).totalCentavos).toBe(custo.totalCentavos - 40000);
    expect((await custoNoPeriodo(c.db, c.financeiro, { de: '2027-04-01', ate: '2027-04-01', escopo: 'pj' })).totalCentavos).toBe(
      periodo.totalCentavos - 40000,
    );
    expect((await fluxoAbril()).saidasPrevistas).toBe(fluxo.saidasPrevistas - 40000);
    expect((await resumoDoPainel(c.db, c.financeiro, hoje, 'pj')).pagarProximas.some((x) => x.id === aPagar)).toBe(false);
    expect((await alertasDeOrcamento(c.db, c.financeiro, '2027-04-01', 'pj')).find((x) => x.nome === 'Logística')?.gastoCentavos ?? 0).toBe(0);

    await restaurar(c.db, c.financeiro, lote);
    expect((await custoMensal(c.db, c.financeiro, '2027-04-01', 'pj')).totalCentavos).toBe(custo.totalCentavos);
  });

  it('faturasDoCartao: a compra apagada sai do total da fatura', async () => {
    const total = async () => (await faturasDoCartao(c.db, c.financeiro, c.cartaoPj)).reduce((s, f) => s + f.totalCentavos, 0);
    expect(await total()).toBe(25000);
    const { lote } = await apagar(c.db, c.financeiro, 'lancamento', compra);
    expect(await total()).toBe(0);
    await restaurar(c.db, c.financeiro, lote);
    expect(await total()).toBe(25000);
  });

  it('despesa recorrente apagada leva as previstas: some do custo do mês e do DRE', async () => {
    const custo = await custoMensal(c.db, c.financeiro, '2027-04-01', 'pj');
    const d = await dreAbril();
    const { lote } = await apagar(c.db, c.financeiro, 'despesa_modelo', modelo);
    expect((await custoMensal(c.db, c.financeiro, '2027-04-01', 'pj')).totalCentavos).toBe(custo.totalCentavos - 300000);
    expect((await dreAbril()).despesasCentavos).toBe(d.despesasCentavos - 300000);
    await restaurar(c.db, c.financeiro, lote);
    expect((await dreAbril()).despesasCentavos).toBe(d.despesasCentavos);
  });
});
