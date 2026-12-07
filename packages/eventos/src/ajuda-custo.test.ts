import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, ne } from 'drizzle-orm';
import { categoria, evento, lancamento, subcategoria } from '@djboss/db/schema';
import { AcessoNegado, definirPermissao } from '@djboss/core';
import { criarLancamento, salvarConfiguracao } from '@djboss/financeiro';
import { criarEvento, definirParcelas, editarEvento, obterEvento } from './eventos';
import { ajudaVersusViagem } from './gastos-show';
import { quartasDeRepasse, registrarRepasse } from './repasses';
import { quartaDoRepasse } from './regras';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;

beforeAll(async () => {
  c = await montarCenario();
  // Vendedor que cadastra os shows que fecha (Eventos: editar), como na tela.
  await definirPermissao(c.db, c.dono, c.vendedor.usuarioId, 'eventos', 'editar');
  c.vendedor = { ...c.vendedor, niveis: { ...c.vendedor.niveis, eventos: 'editar' } };
});
afterAll(() => c.fechar());

const ativos = (id: string) =>
  c.db
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.eventoId, id), ne(lancamento.status, 'cancelado')))
    .orderBy(lancamento.origemEvento, lancamento.parcelaNumero);

const PARCELAS = [
  { vencimento: '2027-03-06', valorCentavos: 300000 },
  { vencimento: '2027-04-06', valorCentavos: 300000 },
  { vencimento: '2027-05-06', valorCentavos: 300000 },
];

async function subcategoriaDe(nomeCategoria: string, nomeSub: string) {
  const [r] = await c.db
    .select({ categoriaId: categoria.id, subcategoriaId: subcategoria.id })
    .from(subcategoria)
    .innerJoin(categoria, eq(categoria.id, subcategoria.categoriaId))
    .where(and(eq(categoria.nome, nomeCategoria), eq(categoria.escopo, 'pj'), eq(subcategoria.nome, nomeSub)));
  return r!;
}

describe('show com ajuda de custo', () => {
  let show: string;

  it('à vista: cachê artístico, ajuda (categoria Ajuda de custo) e comissão só sobre o artístico', async () => {
    show = await criarEvento(c.db, c.dono, {
      ...SHOW_VERDE,
      nome: 'Show com ajuda',
      cacheCentavos: 900000,
      ajudaCustoCentavos: 180000,
    });
    const ls = await ativos(show);
    const ajudaCat = await subcategoriaDe('Shows', 'Ajuda de custo');
    expect(ls.map((l) => [l.origemEvento, l.valorCentavos])).toEqual([
      ['cache', 720000],
      ['comissao', 144000],
      ['ajuda', 180000],
    ]);
    const ajuda = ls.find((l) => l.origemEvento === 'ajuda')!;
    expect(ajuda).toMatchObject({ tipo: 'receita', categoriaId: ajudaCat.categoriaId, subcategoriaId: ajudaCat.subcategoriaId });
    expect(ajuda.vencimento).toBe(quartaDoRepasse(SHOW_VERDE.data));
    expect(ajuda.descricao).toMatch(/^Ajuda de custo: /);
  });

  it('a tela do show mostra valor total, ajuda, cachê artístico, comissão e repasse esperado', async () => {
    const d = await obterEvento(c.db, c.dono, show);
    expect(d.cacheCentavos).toBe(900000);
    expect(d.ajudaCustoCentavos).toBe(180000);
    expect(d.financeiro).toMatchObject({ cacheArtisticoCentavos: 720000, comissaoCentavos: 144000, esperadoCentavos: 756000 });
  });

  it('o recebimento da quarta espera o total menos a comissão', async () => {
    const q = (await quartasDeRepasse(c.db, c.financeiro)).find((x) => x.shows.some((s) => s.eventoId === show))!;
    const s = q.shows.find((x) => x.eventoId === show)!;
    expect(s).toMatchObject({ cacheCentavos: 900000, ajudaCentavos: 180000, comissaoCentavos: 144000, esperadoCentavos: 756000 });
  });

  it('em parcelas, a ajuda vai na última e a comissão é proporcional aos artísticos', async () => {
    await definirParcelas(c.db, c.financeiro, show, PARCELAS);
    const ls = await ativos(show);
    const caches = ls.filter((l) => l.origemEvento === 'cache');
    const comissoes = ls.filter((l) => l.origemEvento === 'comissao');
    const ajudas = ls.filter((l) => l.origemEvento === 'ajuda');
    expect(caches.map((l) => l.valorCentavos)).toEqual([300000, 300000, 120000]);
    expect(comissoes.map((l) => l.valorCentavos)).toEqual([60000, 60000, 24000]);
    expect(ajudas.map((l) => [l.parcelaNumero, l.parcelaTotal, l.valorCentavos, l.vencimento])).toEqual([
      [3, 3, 180000, quartaDoRepasse('2027-05-06')],
    ]);
    expect(ajudas[0]!.descricao).toMatch(/parcela 3\/3/);
  });

  it('gravar de novo não duplica a ajuda', async () => {
    await definirParcelas(c.db, c.financeiro, show, PARCELAS);
    await editarEvento(c.db, c.dono, show, { observacoes: 'Nada de valor mudou.' });
    expect((await ativos(show)).filter((l) => l.origemEvento === 'ajuda')).toHaveLength(1);
    expect(await ativos(show)).toHaveLength(7);
  });

  it('ajuda de 350000 nas mesmas parcelas dá erro e nada muda', async () => {
    await expect(editarEvento(c.db, c.dono, show, { ajudaCustoCentavos: 350000 })).rejects.toThrow(
      'A última parcela precisa ser maior que a ajuda de custo',
    );
    const [e] = await c.db.select().from(evento).where(eq(evento.id, show));
    expect(e!.ajudaCustoCentavos).toBe(180000);
  });

  it('mudar a ajuda refaz cachê, comissão e ajuda; zerar cancela a ajuda', async () => {
    await editarEvento(c.db, c.dono, show, { ajudaCustoCentavos: 100000 });
    let ls = await ativos(show);
    expect(ls.filter((l) => l.origemEvento === 'cache').map((l) => l.valorCentavos)).toEqual([300000, 300000, 200000]);
    expect(ls.filter((l) => l.origemEvento === 'ajuda').map((l) => l.valorCentavos)).toEqual([100000]);
    expect(ls.filter((l) => l.origemEvento === 'comissao').reduce((s, l) => s + l.valorCentavos!, 0)).toBe(160000);

    await editarEvento(c.db, c.dono, show, { ajudaCustoCentavos: 0 });
    ls = await ativos(show);
    expect(ls.filter((l) => l.origemEvento === 'ajuda')).toHaveLength(0);
    expect(ls.filter((l) => l.origemEvento === 'cache').map((l) => l.valorCentavos)).toEqual([300000, 300000, 300000]);
    expect(ls.filter((l) => l.origemEvento === 'comissao').map((l) => l.valorCentavos)).toEqual([60000, 60000, 60000]);
  });

  it('voltar a parcelar em duas move a ajuda para a nova última parcela, sem órfã', async () => {
    await editarEvento(c.db, c.dono, show, { ajudaCustoCentavos: 180000 });
    await definirParcelas(c.db, c.financeiro, show, [
      { vencimento: '2027-03-06', valorCentavos: 450000 },
      { vencimento: '2027-04-06', valorCentavos: 450000 },
    ]);
    const ls = await ativos(show);
    expect(ls.filter((l) => l.origemEvento === 'ajuda').map((l) => [l.parcelaNumero, l.valorCentavos])).toEqual([[2, 180000]]);
    expect(ls.filter((l) => l.origemEvento === 'cache').map((l) => l.valorCentavos)).toEqual([450000, 270000]);
    expect(ls).toHaveLength(5); // 2 cachês, 2 comissões e 1 ajuda
  });

  it('a ajuda não pode ser maior ou igual ao valor total', async () => {
    await expect(
      criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Ajuda demais', cacheCentavos: 100000, ajudaCustoCentavos: 100000 }),
    ).rejects.toThrow(/ajuda de custo/i);
  });
});

describe('show antigo (sem ajuda)', () => {
  it('gera os mesmos lançamentos de antes: cachê inteiro e 20% de comissão, sem ajuda', async () => {
    const show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show sem ajuda', data: '2027-03-13' });
    const ls = await ativos(show);
    expect(ls.map((l) => [l.origemEvento, l.valorCentavos])).toEqual([
      ['cache', 1000000],
      ['comissao', 200000],
    ]);
    const d = await obterEvento(c.db, c.dono, show);
    expect(d.ajudaCustoCentavos).toBe(0);
    expect(d.financeiro).toMatchObject({ cacheArtisticoCentavos: 1000000, comissaoCentavos: 200000, esperadoCentavos: 800000 });
  });
});

describe('recebimento com ajuda', () => {
  it('o depósito esperado inclui a ajuda (total − comissão)', async () => {
    const show = await criarEvento(c.db, c.dono, {
      ...SHOW_VERDE,
      nome: 'Show recebido com ajuda',
      data: '2027-03-20',
      cacheCentavos: 900000,
      ajudaCustoCentavos: 180000,
    });
    const quarta = quartaDoRepasse('2027-03-20');
    const r = await registrarRepasse(c.db, c.financeiro, {
      quarta,
      dataRecebimento: quarta,
      valorRecebidoCentavos: 756000,
      eventoIds: [show],
    });
    expect(r).toMatchObject({ esperadoCentavos: 756000, diferencaCentavos: 0 });
    expect((await ativos(show)).every((l) => l.status === 'pago')).toBe(true);
    // Recebido: a ajuda fica travada como o cachê.
    await expect(editarEvento(c.db, c.dono, show, { ajudaCustoCentavos: 100000 })).rejects.toThrow(/recebimento/);
  });
});

describe('comissão editável por show', () => {
  it('show novo pega a comissão padrão da Configuração', async () => {
    await salvarConfiguracao(c.db, c.dono, 'comissao_padrao_bp', 1500);
    const show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show padrão 15', data: '2027-04-03' });
    const [e] = await c.db.select().from(evento).where(eq(evento.id, show));
    expect(e!.comissaoBp).toBe(1500);
    // O vendedor também cria com a padrão da Configuração.
    const doVendedor = await criarEvento(c.db, c.vendedor, { ...SHOW_VERDE, nome: 'Show do vendedor', data: '2027-04-10' });
    const [v] = await c.db.select().from(evento).where(eq(evento.id, doVendedor));
    expect(v!.comissaoBp).toBe(1500);
    await salvarConfiguracao(c.db, c.dono, 'comissao_padrao_bp', 2000);
  });

  it('quem vê o Financeiro muda a comissão do show; 10% dá 72000 sobre 720000 de artístico', async () => {
    const show = await criarEvento(c.db, c.dono, {
      ...SHOW_VERDE,
      nome: 'Show 10%',
      data: '2027-04-17',
      cacheCentavos: 900000,
      ajudaCustoCentavos: 180000,
      comissaoBp: 1000,
    });
    const ls = await ativos(show);
    expect(ls.find((l) => l.origemEvento === 'comissao')!.valorCentavos).toBe(72000);
  });

  it('quem não vê o Financeiro não muda a comissão no servidor', async () => {
    await expect(
      criarEvento(c.db, c.vendedor, { ...SHOW_VERDE, nome: 'Vendedor com comissão', data: '2027-04-24', comissaoBp: 500 }),
    ).rejects.toBeInstanceOf(AcessoNegado);
    const show = await criarEvento(c.db, c.vendedor, { ...SHOW_VERDE, nome: 'Vendedor sem comissão', data: '2027-04-24' });
    await expect(editarEvento(c.db, c.vendedor, show, { comissaoBp: 500 })).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('o vendedor não vê comissão nem repasse do show', async () => {
    const show = await criarEvento(c.db, c.vendedor, {
      ...SHOW_VERDE,
      nome: 'Vendedor com ajuda',
      data: '2027-05-01',
      cacheCentavos: 900000,
      ajudaCustoCentavos: 180000,
    });
    const d = await obterEvento(c.db, c.vendedor, show);
    expect(d.financeiro).toBeNull();
  });
});

describe('ajuda recebida × gasto de viagem', () => {
  it('soma os gastos de viagem do show (Combustível, Alimentação, Hospedagem, Pedágio, Estacionamento)', async () => {
    const show = await criarEvento(c.db, c.dono, {
      ...SHOW_VERDE,
      nome: 'Show viagem',
      data: '2027-05-08',
      cacheCentavos: 900000,
      ajudaCustoCentavos: 180000,
    });
    const gasto = async (sub: string, valorCentavos: number) => {
      const s = await subcategoriaDe('Logística', sub);
      await criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: `${sub} (exemplo)`,
        categoriaId: s.categoriaId,
        subcategoriaId: s.subcategoriaId,
        valorCentavos,
        vencimento: '2027-05-08',
        caixaId: c.caixas.pj,
        formaPagamento: 'pix',
        eventoId: show,
        tipoDespesa: 'por_evento',
      });
    };
    await gasto('Combustível', 40000);
    await gasto('Hospedagem', 70000);
    await gasto('Pedágio', 5000);
    await gasto('Manutenção do veículo', 99000); // não é gasto de viagem
    const v = await ajudaVersusViagem(c.db, c.financeiro, show);
    expect(v).toMatchObject({ ajudaCentavos: 180000, gastoViagemCentavos: 115000, sobraCentavos: 65000 });
    await expect(ajudaVersusViagem(c.db, c.vendedor, show)).rejects.toBeInstanceOf(AcessoNegado);
  });
});
