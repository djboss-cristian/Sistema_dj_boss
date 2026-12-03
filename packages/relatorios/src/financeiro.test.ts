import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado } from '@djboss/core';
import { cancelarLancamento, criarLancamento, faturasDoCartao, pagarFatura } from '@djboss/financeiro';
import { montarCenario } from '../../financeiro/src/teste-apoio';
import { mesAMes, relatorioDoPeriodo } from './financeiro';

let c: Awaited<ReturnType<typeof montarCenario>>;

// 01/03/2032 é segunda-feira: a semana de referência vai de 01 a 07/03/2032.
beforeAll(async () => {
  c = await montarCenario();
  const pj = { caixaId: c.caixas.pj, formaPagamento: 'pix' as const };
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao: 'Cachê pago exemplo', categoriaId: c.cat('Shows'), valorCentavos: 100_000, vencimento: '2032-03-03', pago: true, dataPagamento: '2032-03-03' });
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao: 'Cachê a receber exemplo', categoriaId: c.cat('Shows'), valorCentavos: 50_000, vencimento: '2032-03-05' });
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa', descricao: 'Compra no cartão exemplo', categoriaId: c.cat('Logística'), valorCentavos: 10_000,
    vencimento: '2032-03-10', dataCompra: '2032-03-02', caixaId: c.caixas.pj, cartaoId: c.cartaoPj, formaPagamento: 'cartao_credito',
  });
  const [fatura] = await faturasDoCartao(c.db, c.dono, c.cartaoPj);
  await pagarFatura(c.db, c.dono, { faturaId: fatura!.id, dataPagamento: '2032-03-04', formaPagamento: 'pix', contaId: c.contaPj });
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao: 'Contador sem valor', categoriaId: c.cat('Administrativo'), valorCentavos: null, vencimento: '2032-03-04' });
  const cancelado = await criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao: 'Despesa cancelada', categoriaId: c.cat('Administrativo'), valorCentavos: 30_000, vencimento: '2032-03-04' });
  await cancelarLancamento(c.db, c.dono, cancelado.ids[0]!, 'Teste fictício');
  await criarLancamento(c.db, c.dono, { tipo: 'despesa', descricao: 'Mercado PF', categoriaId: c.catPf('Mercado e alimentação'), valorCentavos: 7_000, vencimento: '2032-03-02', caixaId: c.caixas.pf, formaPagamento: 'pix', pago: true, dataPagamento: '2032-03-02' });
  // Semana anterior (23 a 29/02/2032) e mesma semana do ano passado (03 a 09/03/2031).
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao: 'Internet exemplo', categoriaId: c.cat('Administrativo'), valorCentavos: 20_000, vencimento: '2032-02-25', pago: true, dataPagamento: '2032-02-25' });
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao: 'Cachê ano passado', categoriaId: c.cat('Shows'), valorCentavos: 80_000, vencimento: '2031-03-04', pago: true, dataPagamento: '2031-03-04' });
});
afterAll(() => c.fechar());

describe('relatório do período', () => {
  it('soma entradas e saídas da semana, separando o que já foi pago do que está previsto', async () => {
    const r = await relatorioDoPeriodo(c.db, c.dono, { escopo: 'pj', granularidade: 'semana', referencia: '2032-03-03' });
    expect(r.intervalo).toMatchObject({ de: '2032-03-01', ate: '2032-03-07' });
    expect(r.atual).toEqual({
      entradasCentavos: 150_000,
      entradasPrevistasCentavos: 50_000,
      saidasCentavos: 10_000,
      saidasPrevistasCentavos: 0,
      resultadoCentavos: 140_000,
    });
  });

  it('pagamento de fatura, cancelado e despesa sem valor não entram; sem valor é contado à parte', async () => {
    const r = await relatorioDoPeriodo(c.db, c.dono, { escopo: 'pj', granularidade: 'semana', referencia: '2032-03-03' });
    expect(r.atual.saidasCentavos).toBe(10_000);
    expect(r.semValor).toBe(1);
  });

  it('PJ e PF nunca se misturam', async () => {
    const pf = await relatorioDoPeriodo(c.db, c.dono, { escopo: 'pf', granularidade: 'semana', referencia: '2032-03-03' });
    expect(pf.atual).toMatchObject({ entradasCentavos: 0, saidasCentavos: 7_000 });
  });

  it('compara com a semana anterior e com a mesma semana do ano passado, por categoria', async () => {
    const r = await relatorioDoPeriodo(c.db, c.dono, { escopo: 'pj', granularidade: 'semana', referencia: '2032-03-03' });
    expect(r.anterior.saidasCentavos).toBe(20_000);
    expect(r.anoPassado.entradasCentavos).toBe(80_000);
    const porNome = Object.fromEntries(r.categorias.map((l) => [l.nome, l]));
    expect(porNome['Shows']).toMatchObject({ tipo: 'receita', atualCentavos: 150_000, anteriorCentavos: 0, anoPassadoCentavos: 80_000 });
    expect(porNome['Logística']).toMatchObject({ tipo: 'despesa', atualCentavos: 10_000 });
    expect(porNome['Administrativo']).toMatchObject({ tipo: 'despesa', atualCentavos: 0, anteriorCentavos: 20_000 });
  });

  it('dia e mês usam os mesmos critérios', async () => {
    const dia = await relatorioDoPeriodo(c.db, c.dono, { escopo: 'pj', granularidade: 'dia', referencia: '2032-03-02' });
    expect(dia.atual.saidasCentavos).toBe(10_000);
    const mes = await relatorioDoPeriodo(c.db, c.dono, { escopo: 'pj', granularidade: 'mes', referencia: '2032-03-20' });
    expect(mes.atual.entradasCentavos).toBe(150_000);
    expect(mes.anterior.saidasCentavos).toBe(20_000);
  });

  it('precisa de Relatórios e de Financeiro', async () => {
    const pedido = { escopo: 'pj' as const, granularidade: 'semana' as const, referencia: '2032-03-03' };
    await expect(relatorioDoPeriodo(c.db, c.financeiro, pedido)).resolves.toBeDefined();
    await expect(relatorioDoPeriodo(c.db, c.leitor, pedido)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(relatorioDoPeriodo(c.db, c.vendedor, pedido)).rejects.toBeInstanceOf(AcessoNegado);
  });
});

describe('mês a mês', () => {
  it('12 meses lado a lado, geral e por categoria', async () => {
    const r = await mesAMes(c.db, c.dono, { escopo: 'pj', ate: '2032-03-01' });
    expect(r.meses).toHaveLength(12);
    expect(r.meses[0]!.mes).toBe('2031-04-01');
    expect(r.meses.at(-1)).toEqual({ mes: '2032-03-01', entradasCentavos: 150_000, saidasCentavos: 10_000, resultadoCentavos: 140_000 });
    expect(r.meses.at(-2)).toMatchObject({ mes: '2032-02-01', saidasCentavos: 20_000 });
    const adm = r.categorias.find((l) => l.nome === 'Administrativo')!;
    expect(adm.valores.at(-2)).toBe(20_000);
    expect(adm.totalCentavos).toBe(20_000);
  });
});
