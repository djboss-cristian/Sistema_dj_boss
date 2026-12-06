import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import { lancamento } from '@djboss/db/schema';
import { apagar, restaurar } from '@djboss/core';
import { criarDespesaRecorrente, criarLancamento, dre, fluxoDeCaixa, saldosPorCaixa } from '@djboss/financeiro';
import { criarEvento, listarEventos, showsParaLancamento } from './eventos';
import { custoFixoDoMes, margemDoEvento } from './margem';
import { quartasDeRepasse } from './repasses';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

// Apagar um show leva junto os lançamentos dele: some da agenda, da margem, do caixa, do DRE e da quarta.
let c: Awaited<ReturnType<typeof montarCenario>>;
const hoje = '2027-03-01';
let principal: string;
let outro: string;
let recebido: string;
let modelo: string;
beforeAll(async () => {
  c = await montarCenario();
  principal = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Principal', data: '2027-03-06', cacheCentavos: 1000000 });
  outro = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Outro', data: '2027-03-07', cacheCentavos: 500000 });
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa',
    tipoDespesa: 'por_evento',
    descricao: 'Combustível (exemplo)',
    categoriaId: c.cat('Logística'),
    valorCentavos: 50000,
    vencimento: '2027-03-06',
    caixaId: c.caixas.pj,
    formaPagamento: 'pix',
    eventoId: principal,
  });
  recebido = (
    await criarLancamento(c.db, c.dono, {
      tipo: 'receita',
      descricao: 'Recebido avulso (exemplo)',
      categoriaId: c.cat('Shows'),
      valorCentavos: 70000,
      vencimento: '2027-03-02',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
      pago: true,
      dataPagamento: '2027-03-02',
    })
  ).ids[0]!;
  modelo = await criarDespesaRecorrente(
    c.db,
    c.dono,
    {
      tipo: 'fixa_mensal',
      descricao: 'Imóvel (exemplo)',
      categoriaId: c.cat('Imóvel'),
      valorCentavos: 300000,
      caixaId: c.caixas.pj,
      formaPagamento: 'boleto',
      diaVencimento: 10,
      inicio: hoje,
    },
    { hoje },
  );
});
afterAll(() => c.fechar());

const agenda = async () => (await listarEventos(c.db, c.dono, { de: '2027-03-01', ate: '2027-03-31' })).map((e) => e.nome);
const saldoPj = async () => (await saldosPorCaixa(c.db, c.financeiro, 'pj')).find((x) => x.caixaId === c.caixas.pj)!.saldoCentavos;
const fluxo = async () => {
  const f = await fluxoDeCaixa(c.db, c.financeiro, { caixaId: c.caixas.pj, de: '2027-03-01', ate: '2027-06-01', hoje });
  return {
    entradas: f.meses.reduce((s, m) => s + m.entradasPrevistas, 0),
    saidas: f.meses.reduce((s, m) => s + m.saidasPrevistas, 0),
  };
};
const dreMarco = () => dre(c.db, c.financeiro, { escopo: 'pj', de: '2027-03-01', ate: '2027-03-01' });
const quarta10 = async () => (await quartasDeRepasse(c.db, c.financeiro)).find((q) => q.quarta === '2027-03-10');

describe('apagar um show', () => {
  it('some de listarEventos, margemDoEvento, saldosPorCaixa, fluxoDeCaixa, DRE e quartasDeRepasse; restaurar devolve tudo', async () => {
    const doShow = await c.db
      .select()
      .from(lancamento)
      .where(and(eq(lancamento.eventoId, principal), isNull(lancamento.apagadoEm)));
    const receitas = doShow.filter((l) => l.tipo === 'receita').reduce((s, l) => s + (l.valorCentavos ?? 0), 0);
    const despesas = doShow.filter((l) => l.tipo === 'despesa').reduce((s, l) => s + (l.valorCentavos ?? 0), 0);
    expect(receitas).toBe(1000000);
    expect(despesas).toBeGreaterThan(50000); // comissão + combustível

    const antes = {
      agenda: await agenda(),
      saldo: await saldoPj(),
      fluxo: await fluxo(),
      dre: await dreMarco(),
      quarta: (await quarta10())!,
      margemOutro: (await margemDoEvento(c.db, c.financeiro, outro))!,
    };
    expect(antes.agenda).toEqual(['Principal', 'Outro']);
    expect(antes.quarta.shows.map((s) => s.nome)).toEqual(['Principal', 'Outro']);
    expect(antes.margemOutro.showsNoMes).toBe(2);

    const { lote } = await apagar(c.db, c.dono, 'evento', principal);

    expect(await agenda()).toEqual(['Outro']);
    expect((await showsParaLancamento(c.db, c.dono, hoje)).some((s) => s.id === principal)).toBe(false);
    await expect(margemDoEvento(c.db, c.financeiro, principal)).rejects.toThrow('Show não encontrado.');
    // O rateio do custo fixo passa a dividir só pelo show que ficou.
    const margemOutro = (await margemDoEvento(c.db, c.financeiro, outro))!;
    expect(margemOutro.showsNoMes).toBe(1);
    expect(margemOutro.rateioCentavos).toBe(300000);
    expect(await saldoPj()).toBe(antes.saldo); // nada do show foi pago
    expect(await fluxo()).toEqual({ entradas: antes.fluxo.entradas - receitas, saidas: antes.fluxo.saidas - despesas });
    const d = await dreMarco();
    expect(d.receitasCentavos).toBe(antes.dre.receitasCentavos - receitas);
    expect(d.custosCentavos).toBe(antes.dre.custosCentavos - despesas);
    const q = (await quarta10())!;
    expect(q.shows.map((s) => s.nome)).toEqual(['Outro']);
    expect(q.esperadoCentavos).toBe(antes.quarta.esperadoCentavos - antes.quarta.shows[0]!.esperadoCentavos);

    await restaurar(c.db, c.dono, lote);
    expect(await agenda()).toEqual(antes.agenda);
    expect(await saldoPj()).toBe(antes.saldo);
    expect(await fluxo()).toEqual(antes.fluxo);
    expect((await dreMarco()).resultadoCentavos).toBe(antes.dre.resultadoCentavos);
    expect((await quarta10())!.esperadoCentavos).toBe(antes.quarta.esperadoCentavos);
    expect((await margemDoEvento(c.db, c.financeiro, outro))!.showsNoMes).toBe(2);
  });

  it('lançamento pago apagado não soma no saldo do caixa', async () => {
    const saldo = await saldoPj();
    const { lote } = await apagar(c.db, c.dono, 'lancamento', recebido);
    expect(await saldoPj()).toBe(saldo - 70000);
    await restaurar(c.db, c.dono, lote);
    expect(await saldoPj()).toBe(saldo);
  });

  it('despesa fixa apagada não soma no custo fixo do mês (rateio da margem)', async () => {
    expect(await custoFixoDoMes(c.db, c.financeiro, '2027-03-01')).toEqual({ totalCentavos: 300000, semValor: 0 });
    const { lote } = await apagar(c.db, c.dono, 'despesa_modelo', modelo);
    expect(await custoFixoDoMes(c.db, c.financeiro, '2027-03-01')).toEqual({ totalCentavos: 0, semValor: 0 });
    await restaurar(c.db, c.dono, lote);
    expect((await custoFixoDoMes(c.db, c.financeiro, '2027-03-01')).totalCentavos).toBe(300000);
  });
});
