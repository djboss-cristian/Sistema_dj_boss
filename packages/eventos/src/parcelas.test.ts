import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, ne } from 'drizzle-orm';
import { lancamento } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { criarEvento, definirParcelas, editarEvento, listarParcelas } from './eventos';
import { quartasDeRepasse, registrarRepasse } from './repasses';
import { comissaoPorParcela, quartaDoRepasse } from './regras';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let show: string;
const PARCELAS = [
  { vencimento: '2027-03-06', valorCentavos: 300000 },
  { vencimento: '2027-04-06', valorCentavos: 300000 },
  { vencimento: '2027-05-06', valorCentavos: 300000 },
];

beforeAll(async () => {
  c = await montarCenario();
  show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show parcelado', cacheCentavos: 900000 });
});
afterAll(() => c.fechar());

const ativos = (id: string) =>
  c.db
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.eventoId, id), ne(lancamento.status, 'cancelado')))
    .orderBy(lancamento.origemEvento, lancamento.parcelaNumero);

describe('comissão proporcional por parcela', () => {
  it('divide a comissão na proporção de cada parcela; a última fica com o arredondamento', () => {
    expect(comissaoPorParcela(1000000, 2000, [333334, 333333, 333333])).toEqual([66666, 66666, 66668]);
    expect(comissaoPorParcela(900000, 2000, [300000, 300000, 300000])).toEqual([60000, 60000, 60000]);
  });
});

describe('cachê em parcelas', () => {
  it('cada parcela vira um cachê e uma comissão, no recebimento da quarta seguinte ao vencimento', async () => {
    await definirParcelas(c.db, c.financeiro, show, PARCELAS);
    const ls = await ativos(show);
    const caches = ls.filter((l) => l.origemEvento === 'cache');
    const comissoes = ls.filter((l) => l.origemEvento === 'comissao');
    expect(caches.map((l) => [l.parcelaNumero, l.parcelaTotal, l.valorCentavos, l.vencimento])).toEqual(
      PARCELAS.map((p, i) => [i + 1, 3, 300000, quartaDoRepasse(p.vencimento)]),
    );
    expect(comissoes.map((l) => l.valorCentavos)).toEqual([60000, 60000, 60000]);
    // Competência continua o mês do show; o cachê único deixou de existir.
    expect(ls.every((l) => l.competencia === '2027-03-01' && l.parcelaNumero != null)).toBe(true);
    expect(caches[1]!.descricao).toMatch(/parcela 2\/3/);
    expect((await listarParcelas(c.db, c.financeiro, show)).map((p) => p.numero)).toEqual([1, 2, 3]);
  });

  it('gravar as mesmas parcelas de novo não duplica nada', async () => {
    await definirParcelas(c.db, c.financeiro, show, PARCELAS);
    expect(await ativos(show)).toHaveLength(6);
  });

  it('a soma das parcelas precisa ser o cachê; só o financeiro define parcelas', async () => {
    await expect(
      definirParcelas(c.db, c.financeiro, show, [
        { vencimento: '2027-03-06', valorCentavos: 300000 },
        { vencimento: '2027-04-06', valorCentavos: 200000 },
      ]),
    ).rejects.toThrow(/soma/i);
    await expect(definirParcelas(c.db, c.vendedor, show, PARCELAS)).rejects.toThrow(AcessoNegado);
  });

  it('com parcelas, o cachê do show só muda junto com as parcelas', async () => {
    await expect(editarEvento(c.db, c.dono, show, { cacheCentavos: 1000000 })).rejects.toThrow(/parcelas/i);
  });

  it('o recebimento da quarta paga só a parcela daquela quarta', async () => {
    const quartas = await quartasDeRepasse(c.db, c.financeiro);
    expect(quartas.map((q) => q.quarta)).toEqual(PARCELAS.map((p) => quartaDoRepasse(p.vencimento)));
    expect(quartas[0]!.shows[0]).toMatchObject({ eventoId: show, parcela: '1/3', esperadoCentavos: 240000 });

    const primeira = quartaDoRepasse(PARCELAS[0]!.vencimento);
    await registrarRepasse(c.db, c.financeiro, {
      quarta: primeira,
      dataRecebimento: primeira,
      valorRecebidoCentavos: 240000,
      eventoIds: [show],
    });
    const ls = await ativos(show);
    expect(ls.filter((l) => l.status === 'pago').map((l) => l.parcelaNumero)).toEqual([1, 1]);
    expect(ls.filter((l) => l.status === 'previsto')).toHaveLength(4);
    await expect(
      registrarRepasse(c.db, c.financeiro, { quarta: primeira, dataRecebimento: primeira, valorRecebidoCentavos: 1, eventoIds: [show] }),
    ).rejects.toThrow(/já tem recebimento registrado/);

    const segunda = quartaDoRepasse(PARCELAS[1]!.vencimento);
    const r = await registrarRepasse(c.db, c.financeiro, {
      quarta: segunda,
      dataRecebimento: segunda,
      valorRecebidoCentavos: 240000,
      eventoIds: [show],
    });
    expect(r.esperadoCentavos).toBe(240000);
  });

  it('parcela já recebida não muda; as que faltam podem ser refeitas', async () => {
    await expect(
      definirParcelas(c.db, c.financeiro, show, [
        { vencimento: '2027-03-06', valorCentavos: 450000 },
        { vencimento: '2027-04-06', valorCentavos: 450000 },
      ]),
    ).rejects.toThrow(/recebimento registrado/);
    // Mantém 1 e 2 (recebidas) e troca o vencimento da 3.
    await definirParcelas(c.db, c.financeiro, show, [PARCELAS[0]!, PARCELAS[1]!, { vencimento: '2027-06-06', valorCentavos: 300000 }]);
    const terceira = (await ativos(show)).filter((l) => l.parcelaNumero === 3);
    expect(terceira.map((l) => l.vencimento)).toEqual([quartaDoRepasse('2027-06-06'), quartaDoRepasse('2027-06-06')]);
  });

  it('sem parcelas (à vista) continua um cachê só, como antes', async () => {
    const avista = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'À vista', cacheCentavos: 500000 });
    await definirParcelas(c.db, c.financeiro, avista, PARCELAS.slice(0, 2).map((p) => ({ ...p, valorCentavos: 250000 })));
    await definirParcelas(c.db, c.financeiro, avista, []);
    const ls = await ativos(avista);
    expect(ls.map((l) => [l.origemEvento, l.parcelaNumero, l.valorCentavos])).toEqual([
      ['cache', null, 500000],
      ['comissao', null, 100000],
    ]);
    expect(await listarParcelas(c.db, c.financeiro, avista)).toEqual([]);
  });
});
