import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado } from '@djboss/core';
import { pessoa } from '@djboss/db/schema';
import { montarCenario } from './teste-apoio';
import { alertasDeOrcamento, criarLancamento, definirOrcamento, fluxoDeCaixa, resumoDoPainel, salvarConfiguracao, saudeDoCaixa } from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const lancar = (extra: Record<string, unknown>) =>
  criarLancamento(c.db, c.financeiro, {
    tipo: 'despesa',
    descricao: 'Item (exemplo)',
    categoriaId: c.cat('Administrativo'),
    valorCentavos: 100,
    vencimento: '2027-01-10',
    caixaId: c.caixas.pj,
    formaPagamento: 'pix',
    ...extra,
  } as Parameters<typeof criarLancamento>[2]);

describe('fluxo de caixa', () => {
  it('realizado, previsto, atrasado no mês atual e fatura aberta no vencimento', async () => {
    const hoje = '2027-01-15';
    await lancar({ tipo: 'receita', categoriaId: c.cat('Shows'), valorCentavos: 100000, vencimento: '2027-01-05', pago: true, dataPagamento: '2027-01-05' });
    await lancar({ valorCentavos: 30000, vencimento: '2027-02-08' });
    await lancar({ valorCentavos: 10000, vencimento: '2026-12-20' });
    await lancar({ valorCentavos: null, vencimento: '2027-02-08' });
    await lancar({ valorCentavos: 20000, formaPagamento: 'cartao_credito', cartaoId: c.cartaoPj, dataCompra: '2027-01-20' });

    const f = await fluxoDeCaixa(c.db, c.dono, { caixaId: c.caixas.pj, de: '2026-12-01', ate: '2027-03-01', hoje });
    expect(f.saldoInicialCentavos).toBe(0);
    expect(f.meses.map((m) => [m.mes, m.entradasRealizadas, m.saidasRealizadas, m.entradasPrevistas, m.saidasPrevistas, m.saldoFinal])).toEqual([
      ['2026-12-01', 0, 0, 0, 0, 0],
      ['2027-01-01', 100000, 0, 0, 10000, 90000],
      ['2027-02-01', 0, 0, 0, 50000, 40000],
      ['2027-03-01', 0, 0, 0, 0, 40000],
    ]);
  });
});

describe('orçamento', () => {
  it('alerta ao atingir o limite; pendente de valor não conta', async () => {
    const mes = '2027-05-01';
    await definirOrcamento(c.db, c.financeiro, c.cat('Logística'), 50000);
    await lancar({ categoriaId: c.cat('Logística'), valorCentavos: 40000, vencimento: '2027-05-10' });
    await lancar({ categoriaId: c.cat('Logística'), valorCentavos: null, vencimento: '2027-05-10' });
    let [a] = (await alertasDeOrcamento(c.db, c.dono, mes)).filter((x) => x.categoriaId === c.cat('Logística'));
    expect(a).toMatchObject({ gastoCentavos: 40000, limiteCentavos: 50000, atingido: false, alerta: true, percentual: 80 });

    await lancar({ categoriaId: c.cat('Logística'), valorCentavos: 10000, formaPagamento: 'cartao_credito', cartaoId: c.cartaoPj, dataCompra: '2027-05-11' });
    [a] = (await alertasDeOrcamento(c.db, c.dono, mes)).filter((x) => x.categoriaId === c.cat('Logística'));
    expect(a).toMatchObject({ gastoCentavos: 50000, atingido: true, alerta: false, percentual: 100 });
  });

  it('marca alerta em 80% e respeita o limite configurado', async () => {
    const mes = '2027-05-01';
    await definirOrcamento(c.db, c.financeiro, c.cat('Equipe'), 100000);
    await lancar({ categoriaId: c.cat('Equipe'), valorCentavos: 79999, vencimento: '2027-05-02' });
    let [a] = (await alertasDeOrcamento(c.db, c.dono, mes)).filter((x) => x.categoriaId === c.cat('Equipe'));
    expect(a).toMatchObject({ alerta: false, atingido: false });

    await lancar({ categoriaId: c.cat('Equipe'), valorCentavos: 1, vencimento: '2027-05-03' });
    [a] = (await alertasDeOrcamento(c.db, c.dono, mes)).filter((x) => x.categoriaId === c.cat('Equipe'));
    expect(a).toMatchObject({ alerta: true, atingido: false, percentual: 80 });

    [a] = (await alertasDeOrcamento(c.db, c.dono, mes, undefined, 9000)).filter((x) => x.categoriaId === c.cat('Equipe'));
    expect(a).toMatchObject({ alerta: false, atingido: false });
  });

  it('só quem edita define orçamento', async () => {
    await expect(definirOrcamento(c.db, c.leitor, c.cat('Equipe'), 100)).rejects.toThrow(AcessoNegado);
  });
});

describe('painel', () => {
  it('mostra contas atrasadas, a vencer em 7 dias, itens sem valor e fatura como um item só', async () => {
    const hoje = '2027-08-10';
    await lancar({ descricao: 'Atrasada', valorCentavos: 1000, vencimento: '2027-08-01' });
    await lancar({ descricao: 'Vence logo', valorCentavos: 2000, vencimento: '2027-08-15' });
    await lancar({ descricao: 'Vence depois', valorCentavos: 3000, vencimento: '2027-08-30' });
    await lancar({ descricao: 'Sem valor', valorCentavos: null, vencimento: '2027-08-12' });
    await lancar({ tipo: 'receita', categoriaId: c.cat('Shows'), descricao: 'Cachê atrasado', valorCentavos: 9000, vencimento: '2027-08-05' });
    await lancar({ descricao: 'Compra A', valorCentavos: 500, formaPagamento: 'cartao_credito', cartaoId: c.cartaoPj, dataCompra: '2027-07-20' });
    await lancar({ descricao: 'Compra B', valorCentavos: 700, formaPagamento: 'cartao_credito', cartaoId: c.cartaoPj, dataCompra: '2027-07-25' });

    const p = await resumoDoPainel(c.db, c.dono, hoje);
    // Os testes anteriores deixaram outras contas vencidas; fatura vencida também aparece como um item.
    expect(p.pagarAtrasadas.map((x) => x.descricao)).toContain('Atrasada');
    expect(p.pagarAtrasadas.map((x) => x.descricao)).toContain('Fatura Cartão PJ 06/2027');
    expect(p.pagarAtrasadas.some((x) => x.descricao.startsWith('Compra'))).toBe(false);
    expect(p.pagarProximas.map((x) => [x.descricao, x.valorCentavos])).toEqual([
      ['Fatura Cartão PJ 08/2027', 1200],
      ['Vence logo', 2000],
    ]);
    expect(p.receberAtrasadas.map((x) => x.descricao)).toEqual(['Cachê atrasado']);
    expect(p.itensSemValor).toBeGreaterThanOrEqual(1);
  });

  it('despesa paga por outra pessoa fica fora das contas a pagar (tem a aba "A reembolsar")', async () => {
    const hoje = '2027-09-10';
    const [p] = await c.db.insert(pessoa).values({ nomeCompleto: 'Pessoa Exemplo Painel', criadoPor: c.dono.usuarioId }).returning();
    const { ids: [vencida] } = await lancar({ descricao: 'Táxi pago por outra pessoa', valorCentavos: 4000, vencimento: '2027-09-01', pagoPorPessoaId: p!.id });
    const { ids: [proxima] } = await lancar({ descricao: 'Almoço pago por outra pessoa', valorCentavos: 2500, vencimento: '2027-09-12', pagoPorPessoaId: p!.id });
    const r = await resumoDoPainel(c.db, c.dono, hoje, 'pj');
    const ids = [...r.pagarAtrasadas, ...r.pagarProximas].map((x) => x.id);
    expect(ids).not.toContain(vencida);
    expect(ids).not.toContain(proxima);
  });

  it('sem permissão, nada', async () => {
    await expect(resumoDoPainel(c.db, c.vendedor, '2027-08-10')).rejects.toThrow(AcessoNegado);
  });
});

describe('orçamento na saúde do caixa', () => {
  it('usa o percentual configurado: 95% avisa "passou de 90%", 85% não avisa', async () => {
    const hoje = '2028-03-15';
    await salvarConfiguracao(c.db, c.dono, 'orcamento_alerta_bp', 9000, { hoje });
    await definirOrcamento(c.db, c.financeiro, c.cat('Equipe'), 100000);
    await definirOrcamento(c.db, c.financeiro, c.cat('Logística'), 100000);
    await lancar({ categoriaId: c.cat('Equipe'), valorCentavos: 95000, vencimento: '2028-03-05' });
    await lancar({ categoriaId: c.cat('Logística'), valorCentavos: 85000, vencimento: '2028-03-06' });
    const r = await saudeDoCaixa(c.db, c.dono, 'pj', hoje);
    const item = r.recomendacoes.find((x) => x.chave === 'orcamento-alerta');
    expect(item?.texto).toBe('Equipe passou de 90% do mês');
    expect(item?.texto).not.toContain('Logística');
    await salvarConfiguracao(c.db, c.dono, 'orcamento_alerta_bp', 8000, { hoje });
  });
});
