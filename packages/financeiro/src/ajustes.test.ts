import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { categoria, despesaModelo, lancamento } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import {
  aplicarCorrecaoBalao,
  criarDespesaRecorrente,
  definirCorrecaoBalao,
  editarLancamento,
  informarValor,
  lancarParcelasAtrasadas,
  listarAjustes,
  marcarComoPago,
  obterLancamento,
  pagarComJuros,
  registrarAjuste,
  sincronizarRecorrentes,
} from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
const HOJE = '2027-06-15';
const o = { hoje: HOJE };
let parcelaImovel: string;
let balao: string;

const doModelo = (id: string) =>
  c.db.select().from(lancamento).where(eq(lancamento.despesaModeloId, id)).orderBy(asc(lancamento.competencia));
const doMes = async (id: string, competencia: string) =>
  (await c.db.select().from(lancamento).where(and(eq(lancamento.despesaModeloId, id), eq(lancamento.competencia, competencia))))[0]!;
const contar = async () => (await c.db.select({ n: sql<number>`count(*)::int` }).from(lancamento))[0]!.n;

beforeAll(async () => {
  c = await montarCenario();
  const base = { caixaId: c.caixas.pj, formaPagamento: 'boleto' as const, categoriaId: c.cat('Imóvel') };
  // Imóvel: despesa fixa comum, no caixa PJ.
  parcelaImovel = await criarDespesaRecorrente(
    c.db, c.dono,
    { ...base, tipo: 'fixa_mensal', descricao: 'Parcela do apartamento (exemplo)', valorCentavos: 375_000, diaVencimento: 15, inicio: '2027-04-01' },
    o,
  );
  balao = await criarDespesaRecorrente(
    c.db, c.dono,
    { ...base, tipo: 'balao_anual', descricao: 'Balão do apartamento (exemplo)', valorCentavos: 1_000_000, diaVencimento: 10, mesVencimento: 3, numeroParcelas: 10, inicio: '2027-01-01' },
    o,
  );
});
afterAll(() => c.fechar());

describe('cada parcela é uma ocorrência própria', () => {
  it('editar o valor de uma ocorrência não muda nenhuma outra (nem depois de sincronizar)', async () => {
    const antes = await doModelo(balao);
    const alvo = antes.find((l) => l.competencia === '2027-05-01')!;
    await editarLancamento(c.db, c.dono, alvo.id, { valorCentavos: 123_456 });
    await informarValor(c.db, c.dono, (await doMes(parcelaImovel, '2027-07-01')).id, 400_000);
    await sincronizarRecorrentes(c.db, c.dono.usuarioId, o);

    const depois = await doModelo(balao);
    expect(depois).toHaveLength(antes.length);
    for (const l of depois) {
      const original = antes.find((x) => x.id === l.id)!;
      expect(l.valorCentavos).toBe(l.id === alvo.id ? 123_456 : original.valorCentavos);
    }
    expect((await doMes(parcelaImovel, '2027-06-01')).valorCentavos).toBe(375_000);
    expect((await doMes(parcelaImovel, '2027-08-01')).valorCentavos).toBe(375_000);
  });
});

describe('parcelas atrasadas', () => {
  it('lança os meses vencidos sem valor ("a levantar") e rodar de novo não duplica', async () => {
    const criadas = await lancarParcelasAtrasadas(c.db, c.dono, parcelaImovel, { de: '2027-01-01', ate: '2027-03-01' }, o);
    expect(criadas).toBe(3);
    const total = await contar();
    expect(await lancarParcelasAtrasadas(c.db, c.dono, parcelaImovel, { de: '2027-01-01', ate: '2027-03-01' }, o)).toBe(0);
    expect(await contar()).toBe(total);

    const jan = await doMes(parcelaImovel, '2027-01-01');
    expect(jan).toMatchObject({ valorCentavos: null, status: 'previsto', vencimento: '2027-01-15', caixaId: c.caixas.pj });
    expect(jan.observacoes).toMatch(/a levantar/i);
    // O mês que já existia não muda.
    expect((await doMes(parcelaImovel, '2027-04-01')).valorCentavos).toBe(375_000);
  });

  it('não aceita mês futuro nem quem só vê o Financeiro', async () => {
    await expect(lancarParcelasAtrasadas(c.db, c.dono, parcelaImovel, { de: '2027-07-01', ate: '2027-09-01' }, o)).rejects.toThrow(/vencid/);
    await expect(lancarParcelasAtrasadas(c.db, c.leitor, parcelaImovel, { de: '2027-01-01', ate: '2027-01-01' }, o)).rejects.toBeInstanceOf(AcessoNegado);
  });
});

describe('correção anual do balão', () => {
  it('gera o próximo ciclo corrigido sem mexer no que já foi pago; aplicar de novo não muda nada', async () => {
    await marcarComoPago(c.db, c.dono, (await doMes(balao, '2027-03-01')).id, { dataPagamento: '2027-03-10' });
    await definirCorrecaoBalao(c.db, c.dono, balao, { forma: 'percentual', valor: 1000 }); // 10%

    const r = await aplicarCorrecaoBalao(c.db, c.dono, balao, o);
    expect(r).toEqual({ ciclo: 2028, aplicada: true, totalAnteriorCentavos: 1_000_000, novoTotalCentavos: 1_100_000 });

    const lancs = await doModelo(balao);
    const de2028 = lancs.filter((l) => l.competencia.startsWith('2028'));
    expect(de2028.map((l) => l.valorCentavos)).toEqual(Array(de2028.length).fill(110_000));
    // Ciclo atual intacto: a paga e a editada à mão ficam como estão.
    expect((await doMes(balao, '2027-03-01')).valorCentavos).toBe(100_000);
    expect((await doMes(balao, '2027-05-01')).valorCentavos).toBe(123_456);
    expect((await doMes(balao, '2027-12-01')).valorCentavos).toBe(100_000);

    const total = await contar();
    expect(await aplicarCorrecaoBalao(c.db, c.dono, balao, o)).toMatchObject({ ciclo: 2028, aplicada: false, novoTotalCentavos: 1_100_000 });
    expect(await contar()).toBe(total);
    expect((await doMes(balao, '2028-03-01')).valorCentavos).toBe(110_000);
    const [m] = await c.db.select().from(despesaModelo).where(eq(despesaModelo.id, balao));
    expect(m).toMatchObject({ valorCentavos: 1_100_000, correcaoCicloAplicado: 2028 });
  });

  it('correção em valor soma ao total do ano; sem correção cadastrada, avisa', async () => {
    const outro = await criarDespesaRecorrente(
      c.db, c.dono,
      { caixaId: c.caixas.pj, formaPagamento: 'boleto', categoriaId: c.cat('Imóvel'), tipo: 'balao_anual', descricao: 'Outro balão (exemplo)', valorCentavos: 500_000, diaVencimento: 5, mesVencimento: 9, numeroParcelas: 5, inicio: '2027-01-01' },
      o,
    );
    await expect(aplicarCorrecaoBalao(c.db, c.dono, outro, o)).rejects.toThrow(/correção/);
    await definirCorrecaoBalao(c.db, c.dono, outro, { forma: 'valor', valor: 50_000 });
    // Setembro de 2027 ainda não começou: é o próximo ciclo.
    expect(await aplicarCorrecaoBalao(c.db, c.dono, outro, o)).toMatchObject({ ciclo: 2027, aplicada: true, novoTotalCentavos: 550_000 });
    expect((await doMes(outro, '2027-09-01')).valorCentavos).toBe(110_000);
  });
});

describe('ajustes e juros', () => {
  it('pagar com juros: a parcela fica com o valor base e o juros vira ajuste separado', async () => {
    const parcela = await doMes(parcelaImovel, '2027-05-01');
    await pagarComJuros(c.db, c.dono, parcela.id, { dataPagamento: '2027-05-20', contaId: c.contaPj, jurosCentavos: 4_500, multaCentavos: 7_500 });

    const d = await obterLancamento(c.db, c.dono, parcela.id, HOJE);
    expect(d).toMatchObject({ status: 'pago', valorCentavos: 375_000, dataPagamento: '2027-05-20' });
    expect(d.ajustes.map((a) => [a.tipoAjuste, a.valorCentavos])).toEqual([['juros', 4_500], ['multa', 7_500]]);
    expect(d.totalPagoCentavos).toBe(375_000 + 4_500 + 7_500);

    const [cat] = await c.db.select().from(categoria).where(eq(categoria.nome, 'Ajustes e juros'));
    const ajustes = await c.db.select().from(lancamento).where(isNotNull(lancamento.ajusteDeId));
    expect(ajustes.every((a) => a.categoriaId === cat!.id && a.status === 'pago' && a.caixaId === c.caixas.pj && a.despesaModeloId === null)).toBe(true);
  });

  it('rodar de novo não duplica: o ajuste do mesmo tipo é atualizado', async () => {
    const parcela = await doMes(parcelaImovel, '2027-05-01');
    const total = await contar();
    const cats = (await c.db.select().from(categoria)).length;
    await pagarComJuros(c.db, c.dono, parcela.id, { dataPagamento: '2027-05-20', jurosCentavos: 5_000 });
    await registrarAjuste(c.db, c.dono, parcela.id, { tipo: 'multa', valorCentavos: 7_500, data: '2027-05-20' });
    expect(await contar()).toBe(total);
    expect((await c.db.select().from(categoria)).length).toBe(cats);
    const d = await obterLancamento(c.db, c.dono, parcela.id, HOJE);
    expect(d.ajustes.map((a) => [a.tipoAjuste, a.valorCentavos])).toEqual([['juros', 5_000], ['multa', 7_500]]);
    expect(d.valorCentavos).toBe(375_000);
  });

  it('desconto entra negativo; ajuste só em parcela paga; a lista mostra data, origem, tipo e valor', async () => {
    const parcela = await doMes(parcelaImovel, '2027-04-01');
    await expect(registrarAjuste(c.db, c.dono, parcela.id, { tipo: 'desconto', valorCentavos: 1_000, data: '2027-04-15' })).rejects.toThrow(/paga/);
    await marcarComoPago(c.db, c.dono, parcela.id, { dataPagamento: '2027-04-14' });
    await registrarAjuste(c.db, c.dono, parcela.id, { tipo: 'desconto', valorCentavos: 1_000, data: '2027-04-14' });
    expect((await obterLancamento(c.db, c.dono, parcela.id, HOJE)).totalPagoCentavos).toBe(374_000);

    const lista = await listarAjustes(c.db, c.leitor, { escopo: 'pj' });
    expect(lista.map((a) => [a.data, a.tipo, a.valorCentavos, a.parcelaCompetencia])).toEqual([
      ['2027-05-20', 'juros', 5_000, '2027-05-01'],
      ['2027-05-20', 'multa', 7_500, '2027-05-01'],
      ['2027-04-14', 'desconto', -1_000, '2027-04-01'],
    ]);
    expect(lista[0]).toMatchObject({ parcelaId: expect.any(String), parcelaDescricao: 'Parcela do apartamento (exemplo)', parcelaValorCentavos: 375_000 });
  });

  it('só quem edita o Financeiro lança ajuste; vendedor não vê', async () => {
    const parcela = await doMes(parcelaImovel, '2027-05-01');
    await expect(registrarAjuste(c.db, c.leitor, parcela.id, { tipo: 'juros', valorCentavos: 1, data: '2027-05-20' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(listarAjustes(c.db, c.vendedor, {})).rejects.toBeInstanceOf(AcessoNegado);
  });
});
