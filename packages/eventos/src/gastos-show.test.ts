import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AcessoNegado, apagar, expurgar, restaurar } from '@djboss/core';
import { lancamento, lancamentoRateio } from '@djboss/db/schema';
import { cancelarLancamento, criarLancamento, definirRateio } from '@djboss/financeiro';
import { cancelarEvento, criarEvento } from './eventos';
import { gastosDoShow, sugerirCentroCusto, sugerirRateio } from './gastos-show';
import { margemDoEvento } from './margem';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

// Sábado 06/03/2027: a semana vai de segunda 01/03 a domingo 07/03.
let c: Awaited<ReturnType<typeof montarCenario>>;
let quarta: string;
let quinta: string;
let sexta: string;
let sabado: string;
let domingo: string;
let segunda: string;
let hotel: string;
let direto: string;

const despesa = async (descricao: string, valorCentavos: number, extra: Record<string, unknown> = {}) =>
  (
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao,
      categoriaId: c.cat('Logística'),
      valorCentavos,
      vencimento: '2027-03-06',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
      ...extra,
    })
  ).ids[0]!;

beforeAll(async () => {
  c = await montarCenario();
  const ev = (nome: string, data: string, extra: Record<string, unknown> = {}) => criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome, data, ...extra });
  quarta = await ev('Quarta (exemplo)', '2027-03-03');
  quinta = await ev('Quinta (exemplo)', '2027-03-04', { status: 'amarelo', prazoReserva: '2027-03-02' });
  sexta = await ev('Sexta (exemplo)', '2027-03-05', { cacheCentavos: 900000 });
  sabado = await ev('Sábado (exemplo)', '2027-03-06', { cacheCentavos: 600000 });
  domingo = await ev('Domingo (exemplo)', '2027-03-07', { cacheCentavos: 300000 });
  segunda = await ev('Segunda (exemplo)', '2027-03-08');
  const cancelado = await ev('Cancelado (exemplo)', '2027-03-06', { inicio: '18:00', fim: '19:00', cidade: 'Outra Cidade' });
  await cancelarEvento(c.db, c.dono, cancelado, 'Teste');

  // Hotel de 900 no fim de semana, dividido por três; combustível de 100 direto no sábado.
  hotel = await despesa('Hotel fim de semana (exemplo)', 90000);
  await definirRateio(c.db, c.financeiro, hotel, [{ eventoId: sexta }, { eventoId: sabado }, { eventoId: domingo }], 'igual');
  direto = await despesa('Combustível (exemplo)', 10000, { eventoId: sabado, tipoDespesa: 'por_evento' });
});
afterAll(() => c.fechar());

describe('sugerirRateio', () => {
  it('sexta, sábado e domingo da mesma semana vêm juntos, mais os shows a até 2 dias', async () => {
    const s = await sugerirRateio(c.db, c.financeiro, '2027-03-06');
    // Quinta fica a 2 dias (reserva amarela entra); quarta fica a 3 dias; o cinza e a segunda (outra semana, 2 dias) entram/saem pela regra.
    expect(s.map((x) => x.eventoId)).toEqual([quinta, sexta, sabado, domingo, segunda]);
    expect(s.map((x) => x.eventoId)).not.toContain(quarta);
    expect(s[1]!.rotulo).toBe('05/03 - Sexta (exemplo)');
  });

  it('lançando na sexta, o fim de semana inteiro é sugerido', async () => {
    const s = await sugerirRateio(c.db, c.financeiro, '2027-03-05');
    expect(s.map((x) => x.eventoId)).toEqual([quarta, quinta, sexta, sabado, domingo]);
  });

  it('o vendedor não usa', async () => {
    await expect(sugerirRateio(c.db, c.vendedor, '2027-03-06')).rejects.toThrow(AcessoNegado);
  });
});

describe('margem e gastos do show com rateio', () => {
  it('a margem do show com 1/3 de um hotel de 900 usa 300', async () => {
    expect((await margemDoEvento(c.db, c.financeiro, sexta))!.custosCentavos).toBe(30000);
    expect((await margemDoEvento(c.db, c.financeiro, domingo))!.custosCentavos).toBe(30000);
    // Sábado: 300 do hotel + 100 de combustível direto.
    expect((await margemDoEvento(c.db, c.financeiro, sabado))!.custosCentavos).toBe(40000);
  });

  it('gastos do show: diretos e partes do rateio, com a origem', async () => {
    const g = await gastosDoShow(c.db, c.financeiro, sabado);
    expect(g).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lancamentoId: hotel, origem: 'rateio', valorCentavos: 30000, categoria: 'Logística' }),
        expect.objectContaining({ lancamentoId: direto, origem: 'direto', valorCentavos: 10000, descricao: 'Combustível (exemplo)' }),
      ]),
    );
    expect(g).toHaveLength(2);
  });

  it('lançamento com rateio não conta de novo pelo show direto', async () => {
    const id = await despesa('Van (exemplo)', 20000, { eventoId: sexta, tipoDespesa: 'por_evento' });
    expect((await margemDoEvento(c.db, c.financeiro, sexta))!.custosCentavos).toBe(50000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sabado }], 'igual');
    expect((await margemDoEvento(c.db, c.financeiro, sexta))!.custosCentavos).toBe(40000);
    expect((await margemDoEvento(c.db, c.financeiro, sabado))!.custosCentavos).toBe(50000);
    // Mesmo que alguém religue o show direto, a parte do rateio é o que vale.
    await c.db.update(lancamento).set({ eventoId: sexta }).where(eq(lancamento.id, id));
    expect((await margemDoEvento(c.db, c.financeiro, sexta))!.custosCentavos).toBe(40000);
    await cancelarLancamento(c.db, c.financeiro, id, 'Teste');
    expect((await margemDoEvento(c.db, c.financeiro, sexta))!.custosCentavos).toBe(30000);
  });

  it('o hotel na lixeira some dos gastos e da margem; restaurado, volta', async () => {
    const { lote } = await apagar(c.db, c.financeiro, 'lancamento', hotel);
    expect((await margemDoEvento(c.db, c.financeiro, sexta))!.custosCentavos).toBe(0);
    expect((await gastosDoShow(c.db, c.financeiro, sabado)).map((g) => g.lancamentoId)).not.toContain(hotel);
    await restaurar(c.db, c.financeiro, lote);
    expect((await margemDoEvento(c.db, c.financeiro, sexta))!.custosCentavos).toBe(30000);
  });

  it('apagar um show que está na divisão de um gasto vivo é recusado (as partes têm que somar o gasto)', async () => {
    const a = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'A (exemplo)', data: '2027-04-02' });
    const b = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'B (exemplo)', data: '2027-04-03' });
    const id = await despesa('Hotel pago (exemplo)', 20000, { pago: true, dataPagamento: '2027-04-03' });
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: a }, { eventoId: b }], 'igual');
    await expect(apagar(c.db, c.dono, 'evento', b)).rejects.toThrow('Este show está na divisão de "Hotel pago (exemplo)". Tire o show da divisão antes de apagar.');
    // Previsto também trava.
    const previsto = await despesa('Hotel previsto (exemplo)', 20000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: a }], 'igual');
    await definirRateio(c.db, c.financeiro, previsto, [{ eventoId: a }, { eventoId: b }], 'igual');
    await expect(apagar(c.db, c.dono, 'evento', b)).rejects.toThrow(/divisão de "Hotel previsto/);
    // Tirando o show da divisão, apaga.
    await definirRateio(c.db, c.financeiro, previsto, [{ eventoId: a }], 'igual');
    await apagar(c.db, c.dono, 'evento', b);
    expect((await gastosDoShow(c.db, c.financeiro, a)).map((g) => g.valorCentavos)).toEqual([20000, 20000]);
  });

  it('show que só tem parte de gasto cancelado pode ser apagado; no expurgo a parte sai e não conta em lugar nenhum', async () => {
    const extra = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Extra (exemplo)', data: '2027-03-06', inicio: '01:00', fim: '02:00' });
    const id = await despesa('Som extra (exemplo)', 20000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: extra }, { eventoId: domingo }], 'igual');
    await cancelarLancamento(c.db, c.financeiro, id, 'Teste');
    const { lote } = await apagar(c.db, c.dono, 'evento', extra);
    expect((await margemDoEvento(c.db, c.financeiro, domingo))!.custosCentavos).toBe(30000);
    await expect(gastosDoShow(c.db, c.financeiro, extra)).rejects.toThrow(/não encontrado/i);
    expect((await sugerirRateio(c.db, c.financeiro, '2027-03-06')).map((s) => s.eventoId)).not.toContain(extra);
    await expurgar(c.db, c.dono, lote);
    const resto = await c.db.select().from(lancamentoRateio).where(eq(lancamentoRateio.lancamentoId, id));
    expect(resto.map((r) => r.eventoId)).toEqual([domingo]);
  });

  it('gasto na lixeira com parte num show que foi apagado depois só volta com o show de volta', async () => {
    const x = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'X (exemplo)', data: '2027-04-10' });
    const id = await despesa('Hotel X (exemplo)', 20000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: x }, { eventoId: domingo }], 'igual');
    const { lote: loteGasto } = await apagar(c.db, c.financeiro, 'lancamento', id);
    const { lote: loteShow } = await apagar(c.db, c.dono, 'evento', x);
    await expect(restaurar(c.db, c.financeiro, loteGasto)).rejects.toThrow('Restaure antes o show X (exemplo) (10/04/2027).');
    await restaurar(c.db, c.dono, loteShow);
    await restaurar(c.db, c.financeiro, loteGasto);
    expect((await gastosDoShow(c.db, c.financeiro, x)).map((g) => g.valorCentavos)).toEqual([10000]);
  });

  it('o vendedor e a produção não veem os gastos do show', async () => {
    await expect(gastosDoShow(c.db, c.vendedor, sabado)).rejects.toThrow(AcessoNegado);
    await expect(gastosDoShow(c.db, c.producao, sabado)).rejects.toThrow(AcessoNegado);
  });
});

describe('sugerirCentroCusto', () => {
  it('show do dia; sem show no dia, o da véspera; sem nenhum, nada', async () => {
    expect(await sugerirCentroCusto(c.db, c.financeiro, '2027-03-05')).toEqual({ eventoId: sexta });
    expect(await sugerirCentroCusto(c.db, c.financeiro, '2027-03-09')).toEqual({ eventoId: segunda });
    expect(await sugerirCentroCusto(c.db, c.financeiro, '2027-03-20')).toBeNull();
    await expect(sugerirCentroCusto(c.db, c.vendedor, '2027-03-05')).rejects.toThrow(AcessoNegado);
  });
});
