import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado } from '@djboss/core';
import { criarDespesaRecorrente, criarLancamento, salvarConfiguracao } from '@djboss/financeiro';
import { cancelarEvento, criarEvento } from './eventos';
import { custoFixoDoMes, margemDoEvento } from './margem';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let principal: string;
beforeAll(async () => {
  c = await montarCenario();
  const hoje = '2027-03-01';
  const base = { caixaId: c.caixas.pj, formaPagamento: 'boleto' as const, diaVencimento: 10, inicio: hoje };
  // Custo fixo de março: 300.000 (imóvel) + 100.000 (contador) = 400.000. Internet sem valor fica de fora.
  await criarDespesaRecorrente(c.db, c.dono, { ...base, tipo: 'fixa_mensal', descricao: 'Imóvel (exemplo)', categoriaId: c.cat('Imóvel'), valorCentavos: 300000 }, { hoje });
  await criarDespesaRecorrente(c.db, c.dono, { ...base, tipo: 'fixa_mensal', descricao: 'Contador (exemplo)', categoriaId: c.cat('Administrativo'), valorCentavos: 100000 }, { hoje });
  await criarDespesaRecorrente(c.db, c.dono, { ...base, tipo: 'fixa_mensal', descricao: 'Internet (exemplo)', categoriaId: c.cat('Administrativo'), valorCentavos: null }, { hoje });
  // Despesa eventual não é custo fixo.
  await criarLancamento(c.db, c.dono, { tipo: 'despesa', descricao: 'Eventual', categoriaId: c.cat('Equipe'), valorCentavos: 999900, vencimento: '2027-03-15', caixaId: c.caixas.pj, formaPagamento: 'pix' });

  // Shows de março: 2 verdes + 1 amarelo contam no rateio; o cinza não.
  principal = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Principal', data: '2027-03-06', cacheCentavos: 1000000 });
  await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Outro verde', data: '2027-03-20' });
  await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Reserva', data: '2027-03-27', status: 'amarelo', prazoReserva: '2027-03-10' });
  const cancelado = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Cancelado', data: '2027-03-28' });
  await cancelarEvento(c.db, c.dono, cancelado, 'Teste');

  // Custos do show ligados no Novo lançamento: 50.000 + 30.000.
  const custo = { tipo: 'despesa' as const, tipoDespesa: 'por_evento' as const, caixaId: c.caixas.pj, formaPagamento: 'pix' as const, vencimento: '2027-03-06', eventoId: principal };
  await criarLancamento(c.db, c.dono, { ...custo, descricao: 'Combustível', categoriaId: c.cat('Logística'), valorCentavos: 50000 });
  await criarLancamento(c.db, c.dono, { ...custo, descricao: 'Filmmaker', categoriaId: c.cat('Equipe'), valorCentavos: 30000 });
});
afterAll(() => c.fechar());

describe('margem por show', () => {
  it('custo fixo do mês soma as despesas fixas com valor e conta as sem valor', async () => {
    expect(await custoFixoDoMes(c.db, c.financeiro, '2027-03-01')).toEqual({ totalCentavos: 400000, semValor: 1 });
  });

  it('margem = (cachê − comissão − custos − rateio) ÷ cachê, com o marcador', async () => {
    const m = (await margemDoEvento(c.db, c.financeiro, principal))!;
    // rateio = 400.000 ÷ 3 shows = 133.333
    expect(m).toMatchObject({
      cacheCentavos: 1000000,
      comissaoCentavos: 200000,
      custosCentavos: 80000,
      custoFixoCentavos: 400000,
      showsNoMes: 3,
      rateioCentavos: 133333,
      liquidoCentavos: 720000,
      resultadoCentavos: 586667,
      margemBp: 5867,
      classe: 'ressalva',
      rateioIncompleto: true,
    });
  });

  it('usa os limites salvos na Configuração', async () => {
    await salvarConfiguracao(c.db, c.financeiro, 'marcador_simulador', { boaBp: 5500, ressalvaBp: 4000 }, { hoje: '2027-03-01' });
    expect((await margemDoEvento(c.db, c.financeiro, principal))!.classe).toBe('vale');
  });

  it('sem alíquota na Configuração, o imposto não é calculado', async () => {
    expect(await margemDoEvento(c.db, c.financeiro, principal)).toMatchObject({ aliquotaImpostoBp: null, impostoCentavos: 0 });
  });

  it('com alíquota na Configuração, o imposto sobre o cachê entra na margem', async () => {
    await salvarConfiguracao(c.db, c.financeiro, 'aliquota_imposto', { aliquotaBp: 600 }, { hoje: '2027-03-01' });
    // 6% de 1.000.000 = 60.000; resultado 586.667 − 60.000 = 526.667
    expect(await margemDoEvento(c.db, c.financeiro, principal)).toMatchObject({
      aliquotaImpostoBp: 600,
      impostoCentavos: 60000,
      liquidoCentavos: 660000,
      resultadoCentavos: 526667,
      margemBp: 5267,
    });
    await salvarConfiguracao(c.db, c.financeiro, 'aliquota_imposto', { aliquotaBp: null }, { hoje: '2027-03-01' });
    expect((await margemDoEvento(c.db, c.financeiro, principal))!.impostoCentavos).toBe(0);
  });

  it('só quem tem Financeiro vê a margem', async () => {
    await expect(margemDoEvento(c.db, c.vendedor, principal)).rejects.toThrow(AcessoNegado);
    await expect(margemDoEvento(c.db, c.producao, principal)).rejects.toThrow(AcessoNegado);
    await expect(custoFixoDoMes(c.db, c.producao, '2027-03-01')).rejects.toThrow(AcessoNegado);
  });

  it('lançamento ligado a um show que não existe é recusado', async () => {
    await expect(
      criarLancamento(c.db, c.dono, {
        tipo: 'despesa',
        descricao: 'X',
        categoriaId: c.cat('Logística'),
        valorCentavos: 100,
        vencimento: '2027-03-06',
        caixaId: c.caixas.pj,
        formaPagamento: 'pix',
        eventoId: '00000000-0000-4000-8000-000000000000',
      }),
    ).rejects.toThrow(/show/i);
  });
});
