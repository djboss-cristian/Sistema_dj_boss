import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado } from '@djboss/core';
import { criarLancamento } from '@djboss/financeiro';
import { criarEvento, definirParcelas, marcarParcelaRecebida } from '@djboss/eventos';
import { eventoParcela } from '@djboss/db/schema';
import { and, eq } from 'drizzle-orm';
import { montarCenario } from '../../financeiro/src/teste-apoio';
import {
  encaixeNoCaixa,
  listarSimulacoesConsorcio,
  removerSimulacaoConsorcio,
  salvarSimulacaoConsorcio,
  simularConsorcio,
  sobraMediaDoPj,
} from './consorcio';

// Carta de R$ 200.000, 60 meses, 15% de administração e 2% de fundo de reserva.
const VAN = { cartaCentavos: 20_000_000, prazoMeses: 60, taxaAdministracao: 15, fundoReserva: 2 };

describe('simulador de consórcio (conferido à mão)', () => {
  it('parcela = 200.000 × 1,17 ÷ 60 = 3.900,00; custo total 234.000,00', () => {
    const r = simularConsorcio(VAN);
    expect(r.parcelaInicialCentavos).toBe(390_000);
    expect(r.custoTotalCentavos).toBe(23_400_000);
    expect(r.custoAlemDaCartaCentavos).toBe(3_400_000);
    expect(r.porAno).toHaveLength(5);
  });

  it('reajuste anual de 5% corrige a parcela a cada 12 meses', () => {
    const r = simularConsorcio({ ...VAN, reajusteAnual: 5 });
    expect(r.porAno.map((a) => a.parcelaCentavos)).toEqual([390_000, 409_500, 429_975, 451_474, 474_047]);
    expect(r.custoTotalCentavos).toBe(12 * (390_000 + 409_500 + 429_975 + 451_474 + 474_047));
    expect(r.parcelaFinalCentavos).toBe(474_047);
  });

  it('lance de R$ 20.000 reduz a parcela; seguro de 0,05% ao mês soma R$ 100 por mês', () => {
    const lance = simularConsorcio({ ...VAN, lanceCentavos: 2_000_000 });
    expect(lance.parcelaInicialCentavos).toBe(356_667); // 214.000 ÷ 60
    expect(lance.custoTotalCentavos).toBe(2_000_000 + 60 * 356_667);
    expect(simularConsorcio({ ...VAN, seguroMensal: 0.05 }).parcelaInicialCentavos).toBe(400_000);
    expect(() => simularConsorcio({ ...VAN, lanceCentavos: 23_400_000 })).toThrow(/lance/i);
  });

  it('prazo que não fecha o ano: o último ano tem os meses que sobram', () => {
    const r = simularConsorcio({ ...VAN, prazoMeses: 30 });
    expect(r.porAno.map((a) => a.meses)).toEqual([12, 12, 6]);
  });

  it('compara com financiamento (Price) e com juntar na Reserva', () => {
    const r = simularConsorcio({ ...VAN, jurosFinanciamentoMensal: 1 });
    expect(Math.abs(r.financiamento.parcelaCentavos - 444_889)).toBeLessThanOrEqual(1);
    expect(r.financiamento.custoTotalCentavos).toBe(r.financiamento.parcelaCentavos * 60);
    expect(r.reserva.depositoMensalCentavos).toBe(333_333);
    const comRendimento = simularConsorcio({ ...VAN, rendimentoReservaMensal: 1 });
    expect(comRendimento.reserva.depositoMensalCentavos).toBeLessThan(333_333);
    expect(comRendimento.reserva.rendimentoCentavos).toBeGreaterThan(0);
  });

  it('cabe até 30% da sobra, atenção até 50%, acima não cabe', () => {
    expect(encaixeNoCaixa(300_000, 1_000_000)).toEqual({ percentual: 30, folgaCentavos: 700_000, encaixe: 'cabe' });
    expect(encaixeNoCaixa(400_000, 1_000_000).encaixe).toBe('atencao');
    expect(encaixeNoCaixa(600_000, 1_000_000).encaixe).toBe('nao_cabe');
    expect(encaixeNoCaixa(100_000, 0)).toEqual({ percentual: null, folgaCentavos: -100_000, encaixe: 'nao_cabe' });
  });
});

describe('sobra real do PJ e simulações salvas', () => {
  let c: Awaited<ReturnType<typeof montarCenario>>;
  const HOJE = '2027-06-15';

  beforeAll(async () => {
    c = await montarCenario();
    const pj = { caixaId: c.caixas.pj, formaPagamento: 'pix' as const };
    await criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao: 'Cachê mai', categoriaId: c.cat('Shows'), valorCentavos: 600_000, vencimento: '2027-05-10', pago: true, dataPagamento: '2027-05-10' });
    await criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao: 'Despesa abr', categoriaId: c.cat('Administrativo'), valorCentavos: 120_000, vencimento: '2027-04-05', pago: true, dataPagamento: '2027-04-05' });
    // A receber: não é sobra real.
    await criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao: 'A receber mar', categoriaId: c.cat('Shows'), valorCentavos: 900_000, vencimento: '2027-03-10' });
    // Mês atual: fica fora (não fechou).
    await criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao: 'Cachê jun', categoriaId: c.cat('Shows'), valorCentavos: 50_000, vencimento: '2027-06-02', pago: true, dataPagamento: '2027-06-02' });
    // PF não entra.
    await criarLancamento(c.db, c.dono, { caixaId: c.caixas.pf, formaPagamento: 'pix', tipo: 'receita', descricao: 'Entrada PF', categoriaId: c.catPf('Outras entradas pessoais'), valorCentavos: 800_000, vencimento: '2027-05-01', pago: true, dataPagamento: '2027-05-01' });
    // Compra no cartão conta na data da compra.
    await criarLancamento(c.db, c.dono, {
      tipo: 'despesa', descricao: 'Compra no cartão', categoriaId: c.cat('Logística'), valorCentavos: 30_000,
      vencimento: '2027-03-10', dataCompra: '2027-02-10', caixaId: c.caixas.pj, cartaoId: c.cartaoPj, formaPagamento: 'cartao_credito',
    });
  });
  afterAll(() => c.fechar());

  it('média do resultado realizado do PJ nos 6 meses fechados', async () => {
    const r = await sobraMediaDoPj(c.db, c.dono, HOJE);
    expect(r.meses.map((m) => m.mes)).toEqual(['2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01']);
    expect(r.meses.map((m) => m.resultadoCentavos)).toEqual([0, 0, -30_000, 0, -120_000, 600_000]);
    expect(r.mediaCentavos).toBe(75_000);
  });

  it('parcela recebida antes do início do controle não muda a sobra média', async () => {
    const antes = await sobraMediaDoPj(c.db, c.dono, HOJE);
    const show = await criarEvento(c.db, c.dono, {
      nome: 'Show fictício', data: '2027-09-04', cidade: 'Cidade Fictícia', status: 'verde', cacheCentavos: 400_000,
    });
    await definirParcelas(c.db, c.dono, show, [
      { vencimento: '2027-03-02', valorCentavos: 200_000 },
      { vencimento: '2027-09-04', valorCentavos: 200_000 },
    ]);
    const [p1] = await c.db.select().from(eventoParcela).where(and(eq(eventoParcela.eventoId, show), eq(eventoParcela.numero, 1), eq(eventoParcela.ativo, true)));
    await marcarParcelaRecebida(c.db, c.dono, p1!.id, true);
    expect(await sobraMediaDoPj(c.db, c.dono, HOJE)).toEqual(antes);
  });

  it('salva, lista e remove; vendedor e quem não tem Relatórios não acessam', async () => {
    const id = await salvarSimulacaoConsorcio(c.db, c.financeiro, 'Van 60 meses', { ...VAN, reajusteAnual: 5 });
    const lista = await listarSimulacoesConsorcio(c.db, c.dono);
    expect(lista.map((s) => [s.nome, s.parametros.reajusteAnual])).toEqual([['Van 60 meses', 5]]);
    await expect(listarSimulacoesConsorcio(c.db, c.vendedor)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(sobraMediaDoPj(c.db, c.leitor, HOJE)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(salvarSimulacaoConsorcio(c.db, c.dono, '  ', VAN)).rejects.toThrow(/nome/);
    await removerSimulacaoConsorcio(c.db, c.dono, id);
    expect(await listarSimulacoesConsorcio(c.db, c.dono)).toEqual([]);
  });
});
