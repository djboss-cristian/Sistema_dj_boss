import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adiantamento, lancamento, pessoa, saldoAbertura } from '@djboss/db/schema';
import { AcessoNegado, carregarAcesso, definirPermissao } from '@djboss/core';
import { criarCliente, criarNegociacao, fecharVenda, moverEtapa, definirComissaoPadrao } from '@djboss/crm';
import { criarEvento } from '@djboss/eventos';
import {
  criarCentroCusto,
  criarLancamento,
  criarTransferencia,
  aberturasSql,
  faturasAbertasSql,
  hojeEmSaoPaulo,
  movimentosSql,
  saldosPorCaixa,
} from '@djboss/financeiro';
import { montarCenario } from '../../eventos/src/teste-apoio';
import { baixarRelatorio, gerarRelatorio, NOMES_GERADOR, PedidoInvalido, podeGerar, RELATORIOS_GERADOR, type RelatorioGerador } from './gerador';
import type { Tabela } from './arquivos';

let c: Awaited<ReturnType<typeof montarCenario>>;
let show1: string;
let centro: string;
const PERIODO = { de: '2033-03-01', ate: '2033-03-31' };
const pj = () => ({ caixaId: c.caixas.pj, formaPagamento: 'pix' as const, contaId: c.contaPj });
const gerar = (relatorio: RelatorioGerador, extra: Partial<{ escopo: 'pj' | 'pf'; de: string; ate: string }> = {}) =>
  gerarRelatorio(c.db, c.dono, { relatorio, escopo: 'pj', ...PERIODO, ...extra });
const soma = (t: Tabela, coluna: number) => t.linhas.reduce((s, l) => s + (Number(l[coluna]) || 0), 0);

beforeAll(async () => {
  c = await montarCenario();
  // Saldo de abertura da conta PJ: R$ 1.000,00.
  await c.db.insert(saldoAbertura).values({ contaId: c.contaPj, data: '2033-01-01', valorCentavos: 100_000, criadoPor: c.dono.usuarioId });

  // Reserva (amarelo) não gera lançamentos: serve só de destino de custo. Os shows verdes ficam em 2034, fora do período financeiro.
  show1 = await criarEvento(c.db, c.dono, { nome: 'Baile Exemplo', data: '2033-03-12', cidade: 'Curitiba', uf: 'PR', status: 'amarelo', prazoReserva: '2033-03-10' });
  await criarEvento(c.db, c.dono, { nome: 'Baile Verde', data: '2034-05-12', cidade: 'Curitiba', uf: 'PR', contratante: 'Casa Exemplo', cacheCentavos: 1_000_000, status: 'verde' });
  centro = await criarCentroCusto(c.db, c.dono, 'Estúdio exemplo');

  // Antes do período (entra no saldo inicial).
  await criarLancamento(c.db, c.dono, { ...pj(), tipo: 'receita', descricao: 'Cachê de fevereiro', categoriaId: c.cat('Shows'), valorCentavos: 50_000, vencimento: '2033-02-10', pago: true, dataPagamento: '2033-02-10' });
  // No período.
  await criarLancamento(c.db, c.dono, { ...pj(), tipo: 'receita', descricao: 'Cachê do baile', categoriaId: c.cat('Shows'), valorCentavos: 300_000, vencimento: '2033-03-05', pago: true, dataPagamento: '2033-03-05', eventoId: show1 });
  await criarLancamento(c.db, c.dono, { ...pj(), tipo: 'despesa', descricao: 'Transporte do baile', categoriaId: c.cat('Logística'), valorCentavos: 40_000, vencimento: '2033-03-07', pago: true, dataPagamento: '2033-03-07', eventoId: show1 });
  await criarLancamento(c.db, c.dono, { ...pj(), tipo: 'despesa', descricao: 'Aluguel do estúdio', categoriaId: c.cat('Administrativo'), valorCentavos: 60_000, vencimento: '2033-03-09', pago: true, dataPagamento: '2033-03-09', centroCustoId: centro });
  await criarLancamento(c.db, c.dono, { caixaId: c.caixas.pj, formaPagamento: 'dinheiro', tipo: 'despesa', descricao: 'Lanche em dinheiro', categoriaId: c.cat('Administrativo'), valorCentavos: 5_000, vencimento: '2033-03-10', pago: true, dataPagamento: '2033-03-10' });
  await criarLancamento(c.db, c.dono, {
    ...pj(), tipo: 'despesa', descricao: 'Material dividido', categoriaId: c.cat('Logística'), valorCentavos: 20_000, vencimento: '2033-03-11', pago: true, dataPagamento: '2033-03-11',
    rateio: { modo: 'manual', destinos: [{ centroCustoId: centro, valorCentavos: 5_000 }, { eventoId: show1, valorCentavos: 15_000 }] },
  });
  // Previstos (não entram no extrato).
  await criarLancamento(c.db, c.dono, { ...pj(), tipo: 'receita', descricao: 'Cachê a receber', categoriaId: c.cat('Shows'), valorCentavos: 70_000, vencimento: '2033-03-20' });
  await criarLancamento(c.db, c.dono, { ...pj(), tipo: 'despesa', descricao: 'Internet a pagar', categoriaId: c.cat('Administrativo'), valorCentavos: 12_000, vencimento: '2033-03-25' });
  // Compra no cartão: conta como gasto, mas não mexe no caixa.
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa', descricao: 'Compra no cartão', categoriaId: c.cat('Logística'), valorCentavos: 8_000, vencimento: '2033-04-10', dataCompra: '2033-03-15',
    caixaId: c.caixas.pj, cartaoId: c.cartaoPj, formaPagamento: 'cartao_credito',
  });
  // Despesa do PF não aparece no PJ.
  await criarLancamento(c.db, c.dono, { caixaId: c.caixas.pf, formaPagamento: 'pix', tipo: 'despesa', descricao: 'Mercado PF', categoriaId: c.catPf('Mercado e alimentação'), valorCentavos: 7_000, vencimento: '2033-03-08', pago: true, dataPagamento: '2033-03-08' });
  // Transferência PJ → PF.
  await criarTransferencia(c.db, c.dono, { caixaOrigemId: c.caixas.pj, contaOrigemId: c.contaPj, caixaDestinoId: c.caixas.pf, valorCentavos: 10_000, data: '2033-03-14', formaPagamento: 'pix' });

  // Adiantamento (gravado direto, igual ao que o Financeiro grava): entrega 18/03 (sai da conta), gasto em dinheiro sem conta,
  // acerto 25/03 com devolução da sobra. A entrega e o acerto mexem no caixa; o gasto não.
  const [p] = await c.db.insert(pessoa).values({ nomeCompleto: 'Ana Exemplo', criadoPor: c.dono.usuarioId }).returning();
  const [adi] = await c.db
    .insert(adiantamento)
    .values({
      pessoaId: p!.id, caixaId: c.caixas.pj, contaId: c.contaPj, valorCentavos: 30_000, data: '2033-03-18', descricao: 'Viagem a Curitiba',
      acertoTipo: 'devolucao', acertoValorCentavos: 9_000, acertoData: '2033-03-25', acertoContaId: c.contaPj, acertadoEm: new Date(), criadoPor: c.dono.usuarioId,
    })
    .returning();
  await c.db.insert(lancamento).values({
    tipo: 'despesa', tipoDespesa: 'eventual', categoriaId: c.cat('Logística'), descricao: 'Hotel', valorCentavos: 21_000, competencia: '2033-03-01', vencimento: '2033-03-19',
    status: 'pago', dataPagamento: '2033-03-19', caixaId: c.caixas.pj, contaId: null, formaPagamento: 'dinheiro', adiantamentoId: adi!.id, criadoPor: c.dono.usuarioId,
  });
});
afterAll(() => c.fechar());

describe('fragmentos de SQL do Financeiro', () => {
  it('são funções que devolvem SQL novo e completo (não dependem da ordem de carga dos módulos)', async () => {
    const { PgDialect } = await import('drizzle-orm/pg-core');
    const dialeto = new PgDialect();
    for (const f of [movimentosSql, aberturasSql, faturasAbertasSql]) {
      expect(f()).not.toBe(f());
      expect(dialeto.sqlToQuery(f()).sql).toMatch(/^\s*select /);
    }
  });

  it('erro de pedido é PedidoInvalido (mensagem segura para a tela)', async () => {
    await expect(gerar('extrato', { de: '2033-03-31', ate: '2033-03-01' })).rejects.toBeInstanceOf(PedidoInvalido);
  });
});

describe('lista e acesso', () => {
  it('tem os nove relatórios, com nome', () => {
    expect(RELATORIOS_GERADOR).toHaveLength(9);
    expect(NOMES_GERADOR.extrato).toBe('Extrato real');
    expect(NOMES_GERADOR.balanco).toBe('Balanço do período');
    expect(NOMES_GERADOR.shows_cidade_contratante).toBe('Shows por cidade e por contratante');
  });

  it('vendedor não gera relatório financeiro', async () => {
    for (const r of ['extrato', 'balanco', 'gastos_categoria', 'gastos_centro', 'dre'] as const) {
      expect(podeGerar(c.vendedor, r)).toBe(false);
      await expect(gerarRelatorio(c.db, c.vendedor, { relatorio: r, escopo: 'pj', ...PERIODO })).rejects.toBeInstanceOf(AcessoNegado);
    }
  });

  it('o dono gera todos; relatórios comerciais pedem Relatórios (e CRM para vendas, funil e comissões)', async () => {
    for (const r of RELATORIOS_GERADOR) expect(podeGerar(c.dono, r)).toBe(true);
    await definirPermissao(c.db, c.dono, c.vendedor.usuarioId, 'relatorios', 'ver');
    const v = await carregarAcesso(c.db, c.vendedor.usuarioId);
    expect(podeGerar(v, 'vendas')).toBe(true);
    expect(podeGerar(v, 'comissoes')).toBe(true);
    expect(podeGerar(v, 'extrato')).toBe(false);
    expect(podeGerar(c.leitor, 'extrato')).toBe(false);
  });

  it('período inválido é recusado', async () => {
    await expect(gerar('extrato', { de: '2033-03-31', ate: '2033-03-01' })).rejects.toThrow('Período inválido.');
  });
});

describe('extrato real', () => {
  it('só pagos e recebidos, por data de pagamento, com saldo acumulado', async () => {
    const [t] = await gerar('extrato');
    expect(t!.colunas.map((x) => x.titulo)).toEqual(['Data', 'Descrição', 'Categoria', 'Conta ou cartão', 'Entrada', 'Saída', 'Saldo']);
    const descricoes = t!.linhas.map((l) => String(l[1]));
    expect(descricoes).toHaveLength(8);
    expect(descricoes[0]).toBe('Cachê do baile');
    expect(descricoes[1]).toBe('Transporte do baile');
    expect(descricoes.slice(-2)).toEqual(['Adiantamento: Viagem a Curitiba', 'Acerto do adiantamento: Viagem a Curitiba']);
    expect(descricoes.some((d) => d.startsWith('Transferência'))).toBe(true);
    const datas = t!.linhas.map((l) => String(l[0]));
    expect([...datas].sort()).toEqual(datas);
    expect(datas.every((d) => d >= PERIODO.de && d <= PERIODO.ate)).toBe(true);
  });

  it('extrato não traz previstos, compra no cartão nem outro caixa', async () => {
    const [t] = await gerar('extrato');
    const texto = JSON.stringify(t!.linhas);
    expect(texto).not.toContain('Cachê a receber');
    expect(texto).not.toContain('Internet a pagar');
    expect(texto).not.toContain('Compra no cartão');
    expect(texto).not.toContain('Mercado PF');
    expect(texto).not.toContain('Cachê de fevereiro');
    expect(texto).not.toContain('Hotel');
  });

  it('conta, cartão ou Dinheiro; adiantamento entra como movimento da conta', async () => {
    const [t] = await gerar('extrato');
    const por = Object.fromEntries(t!.linhas.map((l) => [l[1] as string, l]));
    expect(por['Cachê do baile']![3]).toBe('Conta PJ');
    expect(por['Lanche em dinheiro']![3]).toBe('Dinheiro');
    expect(por['Cachê do baile']).toMatchObject({ 0: '2033-03-05', 2: 'Shows', 4: 300_000, 5: null });
    expect(por['Adiantamento: Viagem a Curitiba']).toMatchObject({ 3: 'Conta PJ', 4: null, 5: 30_000 });
    expect(por['Acerto do adiantamento: Viagem a Curitiba']).toMatchObject({ 3: 'Conta PJ', 4: 9_000, 5: null });
  });

  it('o saldo final é o mesmo do Financeiro (saldosPorCaixa)', async () => {
    const [t] = await gerar('extrato', { ate: '2033-12-31' });
    const ultimo = t!.linhas.at(-1)!;
    const saldoPj = (await saldosPorCaixa(c.db, c.dono, 'pj')).reduce((s, x) => s + x.saldoCentavos, 0);
    expect(ultimo[6]).toBe(saldoPj);
    // Saldo acumulado linha a linha.
    let acc = 100_000 + 50_000;
    for (const l of t!.linhas) {
      acc += (Number(l[4]) || 0) - (Number(l[5]) || 0);
      expect(l[6]).toBe(acc);
    }
  });
});

describe('balanço do período', () => {
  it('saldo final = inicial + entradas − saídas, por caixa e no total', async () => {
    const [t] = await gerar('balanco');
    expect(t!.colunas.map((x) => x.titulo)).toEqual(['Caixa', 'Saldo inicial', 'Entradas', 'Saídas', 'Saldo final', 'Entradas previstas', 'Saídas previstas']);
    for (const l of t!.linhas) expect(l[4]).toBe((l[1] as number) + (l[2] as number) - (l[3] as number));
    const operacional = t!.linhas.find((l) => l[0] === 'Operacional PJ')!;
    // Entradas: cachê 300.000 + devolução do adiantamento 9.000. Saídas: 40.000 + 60.000 + 5.000 + 20.000 + transferência 10.000 + adiantamento 30.000.
    expect(operacional.slice(1)).toEqual([150_000, 309_000, 165_000, 294_000, 70_000, 12_000]);
    expect(t!.linhas.some((l) => l[0] === 'Reserva empresarial')).toBe(false);
    // O caixa pessoal é separado: recebeu a transferência e pagou o mercado.
    const [pf] = await gerar('balanco', { escopo: 'pf' });
    expect(pf!.linhas).toEqual([['Pessoal PF', 0, 10_000, 7_000, 3_000, 0, 0]]);
  });

  it('bate com o saldo do Financeiro e traz o que ficou previsto em aberto', async () => {
    const [t] = await gerar('balanco', { ate: '2033-12-31' });
    const saldos = await saldosPorCaixa(c.db, c.dono, 'pj');
    for (const s of saldos) {
      const linha = t!.linhas.find((l) => l[0] === s.nome);
      if (linha) expect(linha[4]).toBe(s.saldoCentavos);
    }
    expect(soma(t!, 5)).toBe(70_000);
    // Internet a pagar (12.000) e a fatura do cartão em aberto (8.000, vence em abril).
    expect(soma(t!, 6)).toBe(12_000 + 8_000);
  });
});

describe('gastos por categoria', () => {
  it('nome, total, % do total (bp) e quantidade', async () => {
    const [t] = await gerar('gastos_categoria');
    expect(t!.colunas).toEqual([
      { titulo: 'Categoria', tipo: 'texto' },
      { titulo: 'Total', tipo: 'reais' },
      { titulo: '% do total', tipo: 'percentual' },
      { titulo: 'Quantidade', tipo: 'numero' },
    ]);
    const por = Object.fromEntries(t!.linhas.map((l) => [l[0] as string, l]));
    // Logística: 40.000 + 20.000 + 8.000 (cartão) + 21.000 (hotel do adiantamento) = 89.000, 4 lançamentos.
    expect(por['Logística']).toMatchObject({ 1: 89_000, 3: 4 });
    expect(por['Administrativo']).toMatchObject({ 1: 77_000, 3: 3 });
    const total = soma(t!, 1);
    expect(total).toBe(89_000 + 77_000);
    expect(por['Logística']![2]).toBe(Math.round((89_000 * 10_000) / total));
    expect(soma(t!, 3)).toBe(7);
  });
});

describe('gastos por centro de custo', () => {
  it('os shows contam como centro e o rateio é dividido', async () => {
    const [t] = await gerar('gastos_centro');
    const por = Object.fromEntries(t!.linhas.map((l) => [l[0] as string, l]));
    expect(por['Estúdio exemplo']).toMatchObject({ 1: 65_000, 3: 2 });
    expect(por['Show: Baile Exemplo']).toMatchObject({ 1: 40_000 + 15_000, 3: 2 });
    expect(por['Sem centro de custo']).toBeDefined();
    expect(soma(t!, 1)).toBe(89_000 + 77_000);
    expect(por['Sem centro de custo']).toMatchObject({ 1: 46_000 });
  });
});

describe('DRE', () => {
  it('traz as linhas do DRE do período', async () => {
    const [t] = await gerar('dre');
    const por = Object.fromEntries(t!.linhas.map((l) => [`${l[0]}|${l[1]}`, l[2]]));
    expect(por['Receitas|Total de receitas']).toBe(370_000);
    expect(por['Resultado do período|']).toBe(370_000 - 166_000);
    expect(por['Resultado bruto|']).toBe(370_000 - 40_000);
  });
});

describe('vendas, funil, comissões e shows', () => {
  let fechadaEm: string;
  beforeAll(async () => {
    const casa = await criarCliente(c.db, c.vendedor, { nome: 'Casa Venda', cidade: 'Joinville', uf: 'SC' });
    await definirComissaoPadrao(c.db, c.dono, c.vendedor.usuarioId, { forma: 'percentual', valor: 1000 });
    const n1 = await criarNegociacao(c.db, c.vendedor, { clienteId: casa, titulo: 'Festa Venda', valorCentavos: 500_000 });
    await moverEtapa(c.db, c.vendedor, n1, 'proposta');
    await fecharVenda(c.db, c.vendedor, n1, { data: '2034-05-20', cidade: 'Joinville', uf: 'SC', cacheCentavos: 500_000, ajudaCustoCentavos: 100_000 } as never);
    const n2 = await criarNegociacao(c.db, c.vendedor, { clienteId: casa, titulo: 'Perdida', valorCentavos: 100_000 });
    await moverEtapa(c.db, c.vendedor, n2, 'perdido', 'Data ocupada');
    await criarNegociacao(c.db, c.vendedor, { clienteId: casa, titulo: 'Lead novo', valorCentavos: 50_000 });
    fechadaEm = hojeEmSaoPaulo();
  });
  const hoje = () => ({ de: `${fechadaEm.slice(0, 4)}-01-01`, ate: `${fechadaEm.slice(0, 4)}-12-31` });

  it('vendas: data de fechamento, show, contratante, vendedor, valor e comissão', async () => {
    const [t] = await gerar('vendas', hoje());
    expect(t!.colunas.map((x) => x.titulo)).toEqual(['Data de fechamento', 'Show', 'Contratante', 'Vendedor', 'Valor', 'Comissão']);
    expect(t!.linhas).toEqual([[fechadaEm, 'Festa Venda', 'Casa Venda', 'Vend Exemplo', 500_000, 40_000]]);
  });

  it('comissões: base artística por padrão (valor − ajuda de custo)', async () => {
    const [t] = await gerar('comissoes', { de: '2034-05-01', ate: '2034-05-31' });
    expect(t!.colunas.map((x) => x.titulo)).toEqual(['Vendedor', 'Shows', 'Base', 'Comissão']);
    expect(t!.linhas).toEqual([['Vend Exemplo', 1, 400_000, 40_000]]);
  });

  it('funil: quantidade, valor e conversão para a próxima etapa (bp)', async () => {
    const [t] = await gerar('funil', hoje());
    const por = Object.fromEntries(t!.linhas.map((l) => [l[0] as string, l]));
    expect(t!.colunas.map((x) => x.titulo)).toEqual(['Etapa', 'Quantidade', 'Valor', 'Conversão para a próxima etapa']);
    // Cada etapa conta quem chegou nela ou além; a venda pulou "Qualificado" mas conta nele.
    expect(por['Lead']).toMatchObject({ 1: 3, 2: 650_000, 3: 3333 });
    expect(por['Qualificado']).toMatchObject({ 1: 1, 2: 500_000, 3: 10_000 });
    expect(por['Proposta']).toMatchObject({ 1: 1, 3: 10_000 });
    expect(por['Negociação']).toMatchObject({ 1: 1, 3: 10_000 });
    expect(por['Fechado']).toMatchObject({ 1: 1, 2: 500_000, 3: null });
    expect(por['Perdido']).toMatchObject({ 1: 1, 2: 100_000, 3: null });
  });

  it('shows por cidade e por contratante: duas tabelas com quantidade, total e ticket médio', async () => {
    const [cidades, contratantes] = await gerar('shows_cidade_contratante', { de: '2034-05-01', ate: '2034-05-31' });
    expect(cidades!.colunas.map((x) => x.titulo)).toEqual(['Cidade', 'Shows', 'Total', 'Ticket médio']);
    expect(cidades!.linhas).toEqual([
      ['Curitiba (PR)', 1, 1_000_000, 1_000_000],
      ['Joinville (SC)', 1, 500_000, 500_000],
    ]);
    expect(contratantes!.colunas[0]!.titulo).toBe('Contratante');
    expect(contratantes!.linhas.map((l) => [l[0], l[1], l[2]])).toEqual([
      ['Casa Exemplo', 1, 1_000_000],
      [expect.any(String), 1, 500_000],
    ]);
  });
});

describe('período vazio e arquivos', () => {
  it('gera as tabelas com zero linhas', async () => {
    for (const r of RELATORIOS_GERADOR) {
      const tabelas = await gerar(r, { de: '2020-01-01', ate: '2020-01-31' });
      expect(tabelas.length).toBeGreaterThan(0);
      for (const t of tabelas) expect(t.linhas, `${r} / ${t.titulo}`).toHaveLength(0);
    }
  });

  it('baixa PDF (uma por tabela, páginas juntas) e planilha, e registra na auditoria', async () => {
    const pdf = await baixarRelatorio(c.db, c.dono, { relatorio: 'shows_cidade_contratante', formato: 'pdf', escopo: 'pj', de: '2034-05-01', ate: '2034-05-31' });
    expect(pdf.tipoMime).toBe('application/pdf');
    expect(Buffer.from(pdf.bytes.slice(0, 5)).toString()).toBe('%PDF-');
    expect(pdf.nome).toBe('relatorio-shows_cidade_contratante-pj-2034-05-01-a-2034-05-31.pdf');
    const { PDFDocument } = await import('pdf-lib');
    expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(2);
    const xlsx = await baixarRelatorio(c.db, c.dono, { relatorio: 'extrato', formato: 'xlsx', escopo: 'pj', ...PERIODO });
    expect(Buffer.from(xlsx.bytes.slice(0, 2)).toString()).toBe('PK');
    await expect(baixarRelatorio(c.db, c.vendedor, { relatorio: 'extrato', formato: 'pdf', escopo: 'pj', ...PERIODO })).rejects.toBeInstanceOf(AcessoNegado);
  });
});
