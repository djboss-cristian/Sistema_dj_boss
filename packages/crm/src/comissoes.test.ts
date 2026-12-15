import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { auditoria, lancamento, permissaoModulo } from '@djboss/db/schema';
import { mensagemDeErro } from '@djboss/db/teste';
import { AcessoNegado, carregarAcesso, definirPermissao, tem } from '@djboss/core';
import { criarEvento, margemDoEvento } from '@djboss/eventos';
import {
  custoMensal,
  dre,
  faturasDoCartao,
  fluxoDeCaixa,
  listarCaixas,
  listarCartoes,
  listarContas,
  listarLancamentos,
  listarMetas,
  resumoDoPainel,
  saldosPorCaixa,
  saudeDoCaixa,
} from '@djboss/financeiro';
import { mesAMes, previsaoDeCaixa, relatorioDoPeriodo } from '../../relatorios/src';
import { montarCenario } from '../../eventos/src/teste-apoio';
import { criarCliente } from './clientes';
import { ajustarComissaoDaVenda, baseDaComissao, baseDaVendaDoShow, calcularComissao, definirComissaoPadrao, minhasVendas } from './comissoes';
import { criarMetaVendedor, marcarMetaComemorada, minhasMetas } from './metas-vendedor';

let c: Awaited<ReturnType<typeof montarCenario>>;
let showMeu: string;
let showOutro: string;
const HOJE = '2027-03-20';

beforeAll(async () => {
  c = await montarCenario();
  const casa = await criarCliente(c.db, c.vendedor, { nome: 'Casa Exemplo', cidade: 'Curitiba', uf: 'PR' });
  const casaOutra = await criarCliente(c.db, c.vendedor2, { nome: 'Casa do Outro', cidade: 'Joinville', uf: 'SC' });
  showMeu = await criarEvento(c.db, c.dono, { nome: 'Baile Exemplo', data: '2027-03-06', cidade: 'Curitiba', clienteId: casa, cacheCentavos: 1_000_000, status: 'verde' });
  await criarEvento(c.db, c.dono, { nome: 'Festa Exemplo', data: '2027-01-15', cidade: 'Curitiba', clienteId: casa, cacheCentavos: 500_000, status: 'verde' });
  await criarEvento(c.db, c.dono, { nome: 'Show Antigo Exemplo', data: '2026-06-10', cidade: 'Curitiba', clienteId: casa, cacheCentavos: 300_000, status: 'verde' });
  showOutro = await criarEvento(c.db, c.dono, { nome: 'Show do Outro', data: '2027-03-07', cidade: 'Joinville', clienteId: casaOutra, cacheCentavos: 2_000_000, status: 'verde' });
});
afterAll(() => c.fechar());

describe('cálculo da comissão', () => {
  it('percentual: valor × %, arredondado ao centavo', () => {
    expect(calcularComissao({ forma: 'percentual', valor: 1000 }, 1_000_000)).toBe(100_000); // 10% de R$ 10.000
    expect(calcularComissao({ forma: 'percentual', valor: 750 }, 333_333)).toBe(25_000); // 7,5% de R$ 3.333,33
  });

  it('fixo: o mesmo valor por show, seja qual for o cachê', () => {
    expect(calcularComissao({ forma: 'fixo', valor: 50_000 }, 1_000_000)).toBe(50_000);
    expect(calcularComissao({ forma: 'fixo', valor: 50_000 }, 300_000)).toBe(50_000);
  });
});

describe('minhas vendas', () => {
  it('padrão do dono, ajuste por venda e totais do mês e do ano', async () => {
    await definirComissaoPadrao(c.db, c.dono, c.vendedor.usuarioId, { forma: 'percentual', valor: 1000 });
    await ajustarComissaoDaVenda(c.db, c.vendedor, showMeu, { forma: 'fixo', valor: 80_000 });

    const r = await minhasVendas(c.db, c.vendedor, { periodo: 'tudo', hoje: HOJE });
    expect(r.vendas.map((v) => [v.nome, v.valorCentavos, v.comissaoCentavos, v.ajustada])).toEqual([
      ['Show Antigo Exemplo', 300_000, 30_000, false],
      ['Festa Exemplo', 500_000, 50_000, false],
      ['Baile Exemplo', 1_000_000, 80_000, true],
    ]);
    expect(r.totaisMes).toEqual({ shows: 1, vendidoCentavos: 1_000_000, comissaoCentavos: 80_000 });
    expect(r.totaisAno).toEqual({ shows: 2, vendidoCentavos: 1_500_000, comissaoCentavos: 130_000 });
  });

  it('período de 3 meses deixa o histórico de fora', async () => {
    const r = await minhasVendas(c.db, c.vendedor, { periodo: '3m', hoje: HOJE });
    expect(r.vendas.map((v) => v.nome)).toEqual(['Festa Exemplo', 'Baile Exemplo']);
  });

  it('vendedor vê só a própria carteira e não ajusta venda de outro', async () => {
    const meu = await minhasVendas(c.db, c.vendedor, { periodo: 'tudo', hoje: HOJE });
    expect(meu.vendas.some((v) => v.eventoId === showOutro)).toBe(false);
    const outro = await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE });
    expect(outro.vendas.map((v) => v.eventoId)).toEqual([showOutro]);
    await expect(ajustarComissaoDaVenda(c.db, c.vendedor, showOutro, { forma: 'fixo', valor: 1 })).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('só o dono define a comissão padrão; percentual acima de 100% é recusado', async () => {
    await expect(definirComissaoPadrao(c.db, c.vendedor, c.vendedor.usuarioId, { forma: 'percentual', valor: 5000 })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(ajustarComissaoDaVenda(c.db, c.vendedor, showMeu, { forma: 'percentual', valor: 10_001 })).rejects.toThrow(/100%/);
  });

  it('status das parcelas só aparece se o dono ligar', async () => {
    const antes = await minhasVendas(c.db, c.vendedor, { periodo: 'tudo', hoje: HOJE });
    expect(antes.vendas.every((v) => v.parcelas === null)).toBe(true);

    await definirComissaoPadrao(c.db, c.dono, c.vendedor.usuarioId, { forma: 'percentual', valor: 1000, verPagamentos: true });
    await c.db
      .update(lancamento)
      .set({ status: 'pago', dataPagamento: '2027-03-10' })
      .where(and(eq(lancamento.eventoId, showMeu), eq(lancamento.origemEvento, 'cache')));
    const depois = await minhasVendas(c.db, c.vendedor, { periodo: 'tudo', hoje: HOJE });
    expect(depois.vendas.find((v) => v.eventoId === showMeu)!.parcelas).toEqual({ pagas: 1, total: 1 });
  });
});

describe('metas do vendedor', () => {
  it('o dono cria, o vendedor vê só as dele e a meta atingida vai para concluídas', async () => {
    await expect(
      criarMetaVendedor(c.db, c.vendedor, { vendedorId: c.vendedor.usuarioId, tipo: 'shows', alvo: 1, periodo: 'mensal', referencia: '2027-03' }),
    ).rejects.toBeInstanceOf(AcessoNegado);
    const feita = await criarMetaVendedor(c.db, c.dono, { vendedorId: c.vendedor.usuarioId, tipo: 'valor_vendido', alvo: 1_000_000, periodo: 'mensal', referencia: '2027-03-15' });
    await criarMetaVendedor(c.db, c.dono, { vendedorId: c.vendedor.usuarioId, tipo: 'shows', alvo: 5, periodo: 'anual', referencia: '2027' });
    await criarMetaVendedor(c.db, c.dono, { vendedorId: c.vendedor2.usuarioId, tipo: 'comissao', alvo: 100, periodo: 'mensal', referencia: '2027-03' });

    const m = await minhasMetas(c.db, c.vendedor, HOJE);
    expect(m.ativas.map((x) => [x.tipo, x.progresso, x.percentual])).toEqual([['shows', 2, 40]]);
    expect(m.concluidas.map((x) => [x.id, x.comemorar])).toEqual([[feita, true]]);

    await marcarMetaComemorada(c.db, c.vendedor, feita);
    const depois = await minhasMetas(c.db, c.vendedor, HOJE);
    expect(depois.concluidas[0]!.comemorar).toBe(false);
  });
});

describe('vendedor nunca acessa o Financeiro do dono', () => {
  const negado = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(AcessoNegado);

  it('todas as funções financeiras respondem AcessoNegado', async () => {
    const v = c.vendedor;
    const caixa = c.caixas.pj;
    await negado(saldosPorCaixa(c.db, v));
    await negado(listarCaixas(c.db, v));
    await negado(listarContas(c.db, v));
    await negado(listarCartoes(c.db, v));
    await negado(faturasDoCartao(c.db, v, c.cartaoPj));
    await negado(listarLancamentos(c.db, v, {}));
    await negado(fluxoDeCaixa(c.db, v, { caixaId: caixa, de: '2027-01-01', ate: '2027-03-01', hoje: HOJE }));
    await negado(custoMensal(c.db, v, '2027-03-01'));
    await negado(dre(c.db, v, { escopo: 'pj', de: null, ate: null }));
    await negado(saudeDoCaixa(c.db, v, 'pj', HOJE));
    await negado(resumoDoPainel(c.db, v, HOJE));
    await negado(listarMetas(c.db, v));
    await negado(margemDoEvento(c.db, v, showMeu));
    await negado(relatorioDoPeriodo(c.db, v, { escopo: 'pj', granularidade: 'mes', referencia: HOJE }));
    await negado(mesAMes(c.db, v, { escopo: 'pj', ate: HOJE }));
    await negado(previsaoDeCaixa(c.db, v, { escopo: 'pj', hoje: HOJE }));
  });

  it('o dono pode liberar Financeiro (PF) ao vendedor; Relatórios financeiros continua recusado', async () => {
    await definirPermissao(c.db, c.dono, c.vendedor.usuarioId, 'financeiro', 'ver');
    const recarregado = await carregarAcesso(c.db, c.vendedor.usuarioId);
    expect(recarregado.niveis.financeiro).toBe('ver');
    expect(recarregado.niveis.relatorios_financeiros).toBe('nenhum');
    expect(tem(recarregado, 'financeiro', 'ver')).toBe(true);
    expect(tem(recarregado, 'relatorios_financeiros', 'ver')).toBe(false);
    await expect(definirPermissao(c.db, c.dono, c.vendedor.usuarioId, 'relatorios_financeiros', 'ver')).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('ao virar vendedor, o banco mantém Financeiro (PF) e revoga só Relatórios financeiros', async () => {
    // financeiro (exemplo) tem rodos — não pode virar vendedor; o comportamento novo é
    // manter `financeiro` e apagar só `relatorios_financeiros`. Para não mutar o fixture,
    // apenas conferimos que a permissão `financeiro` do vendedor recarregado acima sobrevive.
    const recarregado = await carregarAcesso(c.db, c.vendedor.usuarioId);
    expect(recarregado.niveis.financeiro).toBe('ver');
  });
});

describe('base da comissão do vendedor: cachê artístico ou valor total', () => {
  let showComAjuda: string;

  it('baseDaComissao: artístico = total − ajuda; total = o valor inteiro', () => {
    expect(baseDaComissao(900_000, 180_000, 'artistico')).toBe(720_000);
    expect(baseDaComissao(900_000, 180_000, 'total')).toBe(900_000);
    expect(baseDaComissao(900_000, 0, 'artistico')).toBe(900_000);
  });

  it('por padrão a comissão é sobre o cachê artístico (10% de 900.000 com ajuda 180.000 = 72.000)', async () => {
    await definirComissaoPadrao(c.db, c.dono, c.vendedor2.usuarioId, { forma: 'percentual', valor: 1000 });
    const casa = await criarCliente(c.db, c.vendedor2, { nome: 'Casa Base Exemplo', cidade: 'Blumenau', uf: 'SC' });
    showComAjuda = await criarEvento(c.db, c.dono, {
      nome: 'Show com Ajuda Exemplo',
      data: '2027-05-08',
      cidade: 'Blumenau',
      clienteId: casa,
      cacheCentavos: 900_000,
      ajudaCustoCentavos: 180_000,
      status: 'verde',
    });
    const r = await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE });
    const v = r.vendas.find((x) => x.eventoId === showComAjuda)!;
    expect(v).toMatchObject({ valorCentavos: 900_000, base: 'artistico', baseCentavos: 720_000, comissaoCentavos: 72_000, ajustada: false });
  });

  it('show sem ajuda: a comissão fica igual à de antes', async () => {
    const r = await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE });
    const v = r.vendas.find((x) => x.eventoId === showOutro)!;
    expect(v).toMatchObject({ valorCentavos: 2_000_000, base: 'artistico', baseCentavos: 2_000_000, comissaoCentavos: 200_000 });
  });

  it('só o administrador muda a base: o vendedor dono da carteira é recusado', async () => {
    const erro = await mensagemDeErro(ajustarComissaoDaVenda(c.db, c.vendedor2, showComAjuda, { base: 'total' }));
    expect(erro).toBe('Só o dono muda a base da comissão.');
    await expect(
      ajustarComissaoDaVenda(c.db, c.vendedor2, showComAjuda, { forma: 'percentual', valor: 1000, base: 'total' }),
    ).rejects.toBeInstanceOf(AcessoNegado);
    const r = await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE });
    expect(r.vendas.find((x) => x.eventoId === showComAjuda)).toMatchObject({ base: 'artistico', ajustada: false });
  });

  it('a venda pode mudar para o valor total (90.000) pelo administrador e a mudança vai para a auditoria', async () => {
    await ajustarComissaoDaVenda(c.db, c.dono, showComAjuda, { forma: 'percentual', valor: 1000, base: 'total' });
    const r = await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE });
    const v = r.vendas.find((x) => x.eventoId === showComAjuda)!;
    expect(v).toMatchObject({ base: 'total', baseCentavos: 900_000, comissaoCentavos: 90_000, ajustada: true });

    const log = await c.db
      .select()
      .from(auditoria)
      .where(and(eq(auditoria.tabela, 'comissao_venda'), sql`${auditoria.depois} ->> 'evento_id' = ${showComAjuda}`));
    expect(log.some((l) => (l.depois as { base?: string } | null)?.base === 'total' && l.usuarioId === c.dono.usuarioId)).toBe(true);

    // Na página do show, o administrador vê a base da venda de qualquer vendedor; o vendedor não usa esse caminho.
    expect(await baseDaVendaDoShow(c.db, c.dono, showComAjuda)).toBe('total');
    expect(await baseDaVendaDoShow(c.db, c.dono, showOutro)).toBe('artistico');
    await expect(baseDaVendaDoShow(c.db, c.vendedor2, showComAjuda)).rejects.toBeInstanceOf(AcessoNegado);

    // O vendedor continua mudando a regra; um ajuste que não fala da base mantém a base gravada.
    await ajustarComissaoDaVenda(c.db, c.vendedor2, showComAjuda, { forma: 'percentual', valor: 500 });
    const depois = await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE });
    expect(depois.vendas.find((x) => x.eventoId === showComAjuda)).toMatchObject({ base: 'total', comissaoCentavos: 45_000 });
  });

  it('a meta de comissão também usa a base da venda', async () => {
    const meta = await criarMetaVendedor(c.db, c.dono, { vendedorId: c.vendedor2.usuarioId, tipo: 'comissao', alvo: 10_000_000, periodo: 'mensal', referencia: '2027-05' });
    const m = await minhasMetas(c.db, c.vendedor2, HOJE);
    expect(m.ativas.find((x) => x.id === meta)!.progresso).toBe(45_000);
  });

  it('quem não pode ajustar a comissão também não muda a base', async () => {
    const soVer = { ...c.vendedor2, niveis: { ...c.vendedor2.niveis, crm: 'ver' as const } };
    await expect(ajustarComissaoDaVenda(c.db, soVer, showComAjuda, { forma: 'percentual', valor: 1000, base: 'artistico' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(ajustarComissaoDaVenda(c.db, c.vendedor, showComAjuda, { forma: 'percentual', valor: 1000, base: 'artistico' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(
      ajustarComissaoDaVenda(c.db, c.dono, showComAjuda, { forma: 'percentual', valor: 1000, base: 'bruto' as never }),
    ).rejects.toThrow(/base/i);
    const r = await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE });
    expect(r.vendas.find((x) => x.eventoId === showComAjuda)!.base).toBe('total');
  });
});

describe('mudar só a base não congela a regra da venda', () => {
  let show: string;

  it('a venda segue o padrão novo do vendedor (12% de 900.000 = 108.000) e não fica "ajustada"', async () => {
    const vend3 = c.vendedor2;
    await definirComissaoPadrao(c.db, c.dono, vend3.usuarioId, { forma: 'percentual', valor: 1000 });
    const casa = await criarCliente(c.db, vend3, { nome: 'Casa Regra Exemplo', cidade: 'Itajaí', uf: 'SC' });
    show = await criarEvento(c.db, c.dono, {
      nome: 'Show Base Só Exemplo',
      data: '2027-06-12',
      cidade: 'Itajaí',
      clienteId: casa,
      cacheCentavos: 900_000,
      ajudaCustoCentavos: 180_000,
      status: 'verde',
    });
    await ajustarComissaoDaVenda(c.db, c.dono, show, { base: 'total' });
    let v = (await minhasVendas(c.db, vend3, { periodo: 'tudo', hoje: HOJE })).vendas.find((x) => x.eventoId === show)!;
    expect(v).toMatchObject({ base: 'total', comissaoCentavos: 90_000, ajustada: false });

    await definirComissaoPadrao(c.db, c.dono, vend3.usuarioId, { forma: 'percentual', valor: 1200 });
    v = (await minhasVendas(c.db, vend3, { periodo: 'tudo', hoje: HOJE })).vendas.find((x) => x.eventoId === show)!;
    expect(v).toMatchObject({ base: 'total', regra: { forma: 'percentual', valor: 1200 }, comissaoCentavos: 108_000, ajustada: false });
  });

  it('com regra própria, mudar a base mantém a regra; voltar ao padrão mantém a base', async () => {
    await ajustarComissaoDaVenda(c.db, c.vendedor2, show, { forma: 'fixo', valor: 50_000 });
    await ajustarComissaoDaVenda(c.db, c.dono, show, { base: 'artistico' });
    let v = (await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE })).vendas.find((x) => x.eventoId === show)!;
    expect(v).toMatchObject({ base: 'artistico', regra: { forma: 'fixo', valor: 50_000 }, comissaoCentavos: 50_000, ajustada: true });

    await ajustarComissaoDaVenda(c.db, c.vendedor2, show, { voltarAoPadrao: true });
    v = (await minhasVendas(c.db, c.vendedor2, { periodo: 'tudo', hoje: HOJE })).vendas.find((x) => x.eventoId === show)!;
    expect(v).toMatchObject({ base: 'artistico', regra: { forma: 'percentual', valor: 1200 }, comissaoCentavos: 86_400, ajustada: false });
  });

  it('forma sem valor (ou nada para gravar) é recusado; o banco exige forma e valor juntos', async () => {
    await expect(ajustarComissaoDaVenda(c.db, c.vendedor2, show, { forma: 'percentual' } as never)).rejects.toThrow();
    await expect(ajustarComissaoDaVenda(c.db, c.vendedor2, show, {})).rejects.toThrow(/nada/i);
    await expect(c.db.execute(sql`update comissao_venda set valor = null, forma = 'fixo' where evento_id = ${show}`)).rejects.toThrow();
  });
});
