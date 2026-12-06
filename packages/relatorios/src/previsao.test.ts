import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado } from '@djboss/core';
import { criarLancamento } from '@djboss/financeiro';
import { criarEvento, definirParcelas, marcarParcelaRecebida } from '@djboss/eventos';
import { eventoParcela } from '@djboss/db/schema';
import { and, eq } from 'drizzle-orm';
import { montarCenario } from '../../financeiro/src/teste-apoio';
import { previsaoDeCaixa } from './previsao';

let c: Awaited<ReturnType<typeof montarCenario>>;
const HOJE = '2032-03-15';

beforeAll(async () => {
  c = await montarCenario();
  const pj = { caixaId: c.caixas.pj, formaPagamento: 'pix' as const };
  const receita = (descricao: string, valorCentavos: number, data: string, pago = true) =>
    criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao, categoriaId: c.cat('Shows'), valorCentavos, vencimento: data, ...(pago ? { pago: true, dataPagamento: data } : {}) });
  const despesa = (descricao: string, valorCentavos: number, data: string, pago = true) =>
    criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao, categoriaId: c.cat('Administrativo'), valorCentavos, vencimento: data, ...(pago ? { pago: true, dataPagamento: data } : {}) });

  // Abril do ano passado (base do histórico de abril).
  await receita('Cachês abril/31', 1_000_000, '2031-04-10');
  await despesa('Despesas abril/31', 300_000, '2031-04-05');
  // Últimos 3 meses: dezembro vazio, janeiro e fevereiro com movimento.
  await receita('Cachê jan', 600_000, '2032-01-10');
  await receita('Cachê fev', 300_000, '2032-02-10');
  await despesa('Despesa fev', 100_000, '2032-02-20');
  // Março (mês atual): já recebido, a receber e uma despesa atrasada de fevereiro.
  await receita('Recebido mar', 200_000, '2032-03-02');
  await receita('A receber mar', 100_000, '2032-03-20', false);
  await despesa('Atrasada', 40_000, '2032-02-25', false);
  // Abril: lançado.
  await receita('A receber abr', 500_000, '2032-04-10', false);
  await despesa('A pagar abr', 350_000, '2032-04-15', false);
  // Compra no cartão: sai do caixa na fatura.
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa', descricao: 'Compra no cartão', categoriaId: c.cat('Logística'), valorCentavos: 20_000,
    vencimento: '2032-04-10', dataCompra: '2032-03-10', caixaId: c.caixas.pj, cartaoId: c.cartaoPj, formaPagamento: 'cartao_credito',
  });
});
afterAll(() => c.fechar());

const pedido = { escopo: 'pj' as const, hoje: HOJE };

describe('previsão de caixa', () => {
  it('6 meses a partir do mês atual, saindo do saldo de hoje', async () => {
    const r = await previsaoDeCaixa(c.db, c.dono, pedido);
    expect(r.meses.map((m) => m.mes)).toEqual(['2032-03-01', '2032-04-01', '2032-05-01', '2032-06-01', '2032-07-01', '2032-08-01']);
    expect(r.saldoInicialCentavos).toBe(1_700_000);
  });

  it('mês com histórico do ano passado: o provável é o maior entre o lançado e o histórico', async () => {
    const abril = (await previsaoDeCaixa(c.db, c.dono, pedido)).meses[1]!;
    expect(abril.lancado.entradasCentavos).toBe(500_000);
    expect(abril.historico).toMatchObject({ entradasCentavos: 1_000_000, saidasCentavos: 300_000, base: 'ano_passado' });
    // Saídas lançadas de abril: 350.000 + fatura do cartão 20.000 (vence em abril) > histórico 300.000.
    expect(abril.lancado.saidasCentavos).toBe(370_000);
    expect(abril.provavel).toEqual({ entradasCentavos: 1_000_000, saidasCentavos: 370_000 });
  });

  it('sem o mesmo mês no ano passado: média dos últimos 3 meses com movimento', async () => {
    const maio = (await previsaoDeCaixa(c.db, c.dono, pedido)).meses[2]!;
    expect(maio.historico).toMatchObject({ entradasCentavos: 450_000, saidasCentavos: 50_000, base: 'ultimos_meses' });
    expect(maio.provavel).toEqual({ entradasCentavos: 450_000, saidasCentavos: 50_000 });
  });

  it('mês atual: desconta o que já entrou, atrasado conta agora, e a faixa é de 20% nas entradas', async () => {
    const r = await previsaoDeCaixa(c.db, c.dono, pedido);
    const marco = r.meses[0]!;
    expect(marco.lancado).toEqual({ entradasCentavos: 100_000, saidasCentavos: 40_000 });
    // Histórico 450.000 − 200.000 já recebidos = 250.000 ainda por entrar.
    expect(marco.provavel).toEqual({ entradasCentavos: 250_000, saidasCentavos: 50_000 });
    expect(marco.saldoFinalCentavos).toBe(1_900_000);
    expect(marco.saldoMinimoCentavos).toBe(1_850_000);
    expect(marco.saldoMaximoCentavos).toBe(1_950_000);
  });

  it('fatura de cartão em aberto entra como saída lançada', async () => {
    const r = await previsaoDeCaixa(c.db, c.dono, pedido);
    expect(r.meses.reduce((s, m) => s + m.lancado.saidasCentavos, 0)).toBe(40_000 + 350_000 + 20_000);
  });

  it('PF separado e permissões', async () => {
    const pf = await previsaoDeCaixa(c.db, c.dono, { ...pedido, escopo: 'pf' });
    expect(pf.saldoInicialCentavos).toBe(0);
    expect(pf.meses[1]!.provavel).toEqual({ entradasCentavos: 0, saidasCentavos: 0 });
    await expect(previsaoDeCaixa(c.db, c.financeiro, pedido)).resolves.toBeDefined();
    await expect(previsaoDeCaixa(c.db, c.vendedor, pedido)).rejects.toBeInstanceOf(AcessoNegado);
  });
});

describe('parcela recebida antes do início do controle', () => {
  it('não entra no histórico nem no saldo da previsão', async () => {
    const antes = await previsaoDeCaixa(c.db, c.dono, pedido);
    // Parcela 1 venceu em janeiro (mês fechado); a parcela 2 fica fora da janela de 6 meses.
    const show = await criarEvento(c.db, c.dono, {
      nome: 'Show fictício', data: '2032-10-01', cidade: 'Cidade Fictícia', status: 'verde', cacheCentavos: 400_000,
    });
    await definirParcelas(c.db, c.dono, show, [
      { vencimento: '2032-01-05', valorCentavos: 200_000 },
      { vencimento: '2032-10-01', valorCentavos: 200_000 },
    ]);
    const [p1] = await c.db.select().from(eventoParcela).where(and(eq(eventoParcela.eventoId, show), eq(eventoParcela.numero, 1), eq(eventoParcela.ativo, true)));
    await marcarParcelaRecebida(c.db, c.dono, p1!.id, true);
    expect(await previsaoDeCaixa(c.db, c.dono, pedido)).toEqual(antes);
  });
});
