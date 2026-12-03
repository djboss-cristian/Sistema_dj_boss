import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { lancamento } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { criarDespesaRecorrente, definirValorFinanciado, listarCategorias, marcarComoPago } from '@djboss/financeiro';
import { montarCenario } from '../../financeiro/src/teste-apoio';
import { painelDeDividas, relatorioDoImovel } from './dividas';

let c: Awaited<ReturnType<typeof montarCenario>>;
let emprestimo: string;
const HOJE = '2027-06-15';

async function pagar(modeloId: string, competencia: string, data: string) {
  const [l] = await c.db
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(eq(lancamento.despesaModeloId, modeloId), eq(lancamento.competencia, competencia)));
  await marcarComoPago(c.db, c.dono, l!.id, { dataPagamento: data });
}

beforeAll(async () => {
  c = await montarCenario();
  const base = { caixaId: c.caixas.pj, formaPagamento: 'boleto' as const, diaVencimento: 10 };
  const o = { hoje: HOJE };

  emprestimo = await criarDespesaRecorrente(
    c.db, c.dono,
    { ...base, tipo: 'parcelada', descricao: 'Empréstimo exemplo', categoriaId: c.cat('Administrativo'), valorCentavos: 1_200_000, numeroParcelas: 12, inicio: '2027-01-10' },
    o,
  );
  await definirValorFinanciado(c.db, c.dono, emprestimo, 1_000_000);
  for (let m = 1; m <= 5; m++) await pagar(emprestimo, `2027-0${m}-01`, `2027-0${m}-10`);

  const quitada = await criarDespesaRecorrente(
    c.db, c.dono,
    { ...base, tipo: 'parcelada', descricao: 'Parcelado antigo', categoriaId: c.cat('Logística'), valorCentavos: 200_000, numeroParcelas: 2, inicio: '2026-11-10' },
    o,
  );
  await pagar(quitada, '2026-11-01', '2026-11-10');
  await pagar(quitada, '2026-12-01', '2026-12-10');

  await criarDespesaRecorrente(
    c.db, c.dono,
    { ...base, tipo: 'fixa_prazo', descricao: 'Equipamento com prazo', categoriaId: c.cat('Logística'), valorCentavos: 50_000, inicio: '2027-05-01', termino: '2027-08-01' },
    o,
  );
  // Fixa mensal comum: não é dívida.
  await criarDespesaRecorrente(c.db, c.dono, { ...base, tipo: 'fixa_mensal', descricao: 'Internet', categoriaId: c.cat('Administrativo'), valorCentavos: 20_000, inicio: '2027-01-01' }, o);

  // Imóvel: parcela mensal e balão anual em 10 vezes, pagos pela PJ.
  const imovel = (await listarCategorias(c.db, c.dono, 'pj')).find((x) => x.nome === 'Imóvel')!;
  const sub = (nome: string) => imovel.subcategorias.find((s) => s.nome === nome)!.id;
  const parcela = await criarDespesaRecorrente(
    c.db, c.dono,
    { ...base, diaVencimento: 15, tipo: 'fixa_mensal', descricao: 'Parcela do imóvel', categoriaId: imovel.id, subcategoriaId: sub('Parcela'), valorCentavos: 375_000, inicio: '2027-01-01' },
    o,
  );
  await criarDespesaRecorrente(
    c.db, c.dono,
    { ...base, tipo: 'balao_anual', descricao: 'Balão do imóvel', categoriaId: imovel.id, subcategoriaId: sub('Balão anual'), valorCentavos: 1_000_000, mesVencimento: 3, numeroParcelas: 10, inicio: '2027-01-01' },
    o,
  );
  await pagar(parcela, '2027-01-01', '2027-01-15');
});
afterAll(() => c.fechar());

describe('painel de dívidas', () => {
  it('parcelas pagas e restantes, saldo, pago no ano e juros batem com os lançamentos', async () => {
    const r = await painelDeDividas(c.db, c.dono, { hoje: HOJE });
    const e = r.abertas.find((d) => d.id === emprestimo)!;
    expect(e).toMatchObject({
      totalParcelas: 12,
      pagas: 5,
      restantes: 7,
      pagoCentavos: 500_000,
      pagoNoAnoCentavos: 500_000,
      faltaPagarCentavos: 700_000,
      totalContratoCentavos: 1_200_000,
      valorFinanciadoCentavos: 1_000_000,
      jurosCentavos: 200_000,
      quitada: false,
    });
    expect(e.proximos[0]).toMatchObject({ vencimento: '2027-06-10', valorCentavos: 100_000, parcela: '6/12', atrasado: true });
  });

  it('sem valor financiado, sem juros; fixa comum e imóvel ficam fora; quitada sai das abertas', async () => {
    const r = await painelDeDividas(c.db, c.dono, { hoje: HOJE });
    expect(r.abertas.map((d) => d.descricao)).toEqual(['Empréstimo exemplo', 'Equipamento com prazo']);
    expect(r.abertas[1]).toMatchObject({ totalParcelas: 4, pagas: 0, faltaPagarCentavos: 200_000, jurosCentavos: null });
    expect(r.quitadas.map((d) => d.descricao)).toEqual(['Parcelado antigo']);
    expect(r.totais).toEqual({ faltaPagarCentavos: 900_000, pagoNoAnoCentavos: 500_000, jurosCentavos: 200_000, semPrazo: 0 });
  });

  it('só quem tem Relatórios e Financeiro vê; valor financiado só com Financeiro (editar)', async () => {
    await expect(painelDeDividas(c.db, c.vendedor, { hoje: HOJE })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(painelDeDividas(c.db, c.leitor, { hoje: HOJE })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(definirValorFinanciado(c.db, c.leitor, emprestimo, 1)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(painelDeDividas(c.db, c.financeiro, { hoje: HOJE })).resolves.toBeTruthy();
  });
});

describe('relatório do imóvel', () => {
  it('parcelas mensais e balão do ano, com o caixa de cada pagamento', async () => {
    const r = await relatorioDoImovel(c.db, c.dono, { ano: 2027, hoje: HOJE });
    expect(r.dividas.map((d) => [d.descricao, d.totalParcelas])).toEqual([
      ['Balão do imóvel', null],
      ['Parcela do imóvel', null],
    ]);
    expect(r.pagamentos.filter((p) => p.tipo === 'Parcela')).toHaveLength(12);
    expect(r.pagamentos.filter((p) => p.tipo === 'Balão anual').map((p) => p.parcela)).toEqual(
      Array.from({ length: 10 }, (_, i) => `${i + 1}/10`),
    );
    expect(r.pagoNoAnoCentavos).toBe(375_000);
    expect(r.aPagarNoAnoCentavos).toBe(11 * 375_000 + 1_000_000);
    expect(r.porCaixa).toHaveLength(1);
    expect(r.porCaixa[0]!.totalCentavos).toBe(375_000);
    expect(r.pagamentos[0]).toMatchObject({ status: 'pago', dataPagamento: '2027-01-15' });
  });

  it('vendedor não vê', async () => {
    await expect(relatorioDoImovel(c.db, c.vendedor, { ano: 2027, hoje: HOJE })).rejects.toBeInstanceOf(AcessoNegado);
  });
});
