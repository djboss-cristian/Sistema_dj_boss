import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { mensagemDeErro } from '@djboss/db/teste';
import { AcessoNegado, apagar } from '@djboss/core';
import { etiqueta, evento, filtroSalvo } from '@djboss/db/schema';
import {
  apagarFiltroGastos,
  cancelarLancamento,
  criarCentroCusto,
  criarLancamento,
  explorarGastos,
  listarFiltrosGastos,
  salvarFiltroGastos,
  type FiltrosGastos,
} from './index';
import { montarCenario } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let sexta: string;
let sabado: string;
let carro: string;

async function show(nome: string, data: string) {
  const [e] = await c.db
    .insert(evento)
    .values({ nome, data, cidade: 'Cidade Exemplo', status: 'verde', cacheCentavos: 500000, criadoPor: c.dono.usuarioId })
    .returning({ id: evento.id });
  return e!.id;
}

async function despesa(descricao: string, valorCentavos: number, vencimento: string, extra: Record<string, unknown> = {}) {
  return (
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao,
      categoriaId: c.cat('Logística'),
      valorCentavos,
      vencimento,
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
      ...extra,
    })
  ).ids[0]!;
}

const base: FiltrosGastos = { de: '2027-03-01', ate: '2027-03-31', escopo: 'pj' };

beforeAll(async () => {
  c = await montarCenario();
  sexta = await show('Sexta (exemplo)', '2027-03-05');
  sabado = await show('Sábado (exemplo)', '2027-03-06');
  carro = await criarCentroCusto(c.db, c.financeiro, 'Carro (exemplo)');
});
afterAll(() => c.fechar());

describe('explorarGastos: período e categoria', () => {
  it('soma por categoria dentro do período, e o total é a soma dos itens', async () => {
    await despesa('Gasolina (exemplo)', 20000, '2027-03-02');
    await despesa('Pedágio (exemplo)', 5000, '2027-03-20');
    await despesa('Fora do período (exemplo)', 99900, '2027-04-02');
    await despesa('Aparelho (exemplo)', 30000, '2027-03-10', { categoriaId: c.cat('Equipamento') });
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'receita',
      descricao: 'Receita não é gasto (exemplo)',
      categoriaId: c.cat('Shows'),
      valorCentavos: 777700,
      vencimento: '2027-03-15',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
    });
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Gasto pessoal (exemplo)',
      categoriaId: c.catPf('Lazer'),
      valorCentavos: 1234,
      vencimento: '2027-03-12',
      caixaId: c.caixas.pf,
      formaPagamento: 'pix',
    });

    const r = await explorarGastos(c.db, c.financeiro, base);
    expect(r.totalCentavos).toBe(55000);
    expect(r.itens.map((i) => i.descricao).sort()).toEqual(['Aparelho (exemplo)', 'Gasolina (exemplo)', 'Pedágio (exemplo)']);
    expect(r.porCategoria.map((x) => [x.categoria, x.valorCentavos])).toEqual([
      ['Equipamento', 30000],
      ['Logística', 25000],
    ]);
    expect(r.porCategoria.reduce((s, x) => s + x.valorCentavos, 0)).toBe(r.totalCentavos);
    expect(r.itens.reduce((s, i) => s + i.valorCentavos, 0)).toBe(r.totalCentavos);

    const soLogistica = await explorarGastos(c.db, c.financeiro, { ...base, categoriaIds: [c.cat('Logística')] });
    expect(soLogistica.totalCentavos).toBe(25000);
    expect(soLogistica.porCategoria).toHaveLength(1);

    const pf = await explorarGastos(c.db, c.financeiro, { ...base, escopo: 'pf' });
    expect(pf.totalCentavos).toBe(1234);
  });

  it('o dia inicial e o final entram no período', async () => {
    const r = await explorarGastos(c.db, c.financeiro, { ...base, de: '2027-03-02', ate: '2027-03-02' });
    expect(r.itens.map((i) => i.descricao)).toEqual(['Gasolina (exemplo)']);
  });

  it('cancelado e lixeira ficam de fora', async () => {
    const cancelado = await despesa('Cancelado (exemplo)', 11100, '2027-03-08');
    await cancelarLancamento(c.db, c.financeiro, cancelado, 'Teste');
    const lixo = await despesa('Na lixeira (exemplo)', 22200, '2027-03-09');
    await apagar(c.db, c.financeiro, 'lancamento', lixo);
    const r = await explorarGastos(c.db, c.financeiro, base);
    expect(r.itens.map((i) => i.descricao)).not.toContain('Cancelado (exemplo)');
    expect(r.itens.map((i) => i.descricao)).not.toContain('Na lixeira (exemplo)');
    expect(r.totalCentavos).toBe(55000);
  });

  it('filtra por forma de pagamento, conta, cartão e etiqueta', async () => {
    await despesa('Boleto (exemplo)', 7000, '2027-03-11', { formaPagamento: 'boleto', etiquetas: ['viagem-exemplo'] });
    await despesa('Na conta (exemplo)', 3000, '2027-03-11', { contaId: c.contaPj });
    const boleto = await explorarGastos(c.db, c.financeiro, { ...base, formaPagamento: 'boleto' });
    expect(boleto.itens.map((i) => i.descricao)).toEqual(['Boleto (exemplo)']);
    const naConta = await explorarGastos(c.db, c.financeiro, { ...base, contaId: c.contaPj });
    expect(naConta.itens.map((i) => i.descricao)).toEqual(['Na conta (exemplo)']);
    const semCartao = await explorarGastos(c.db, c.financeiro, { ...base, cartaoId: c.cartaoPj });
    expect(semCartao.itens).toEqual([]);
    expect(semCartao.totalCentavos).toBe(0);
    expect(semCartao.porCategoria).toEqual([]);

    const todos = await explorarGastos(c.db, c.financeiro, { ...base, formaPagamento: 'boleto' });
    const etiquetaId = (await c.db.select().from(etiqueta).where(eq(etiqueta.nome, 'viagem-exemplo')))[0]!.id;
    expect(todos.totalCentavos).toBe(7000);
    const porEtiqueta = await explorarGastos(c.db, c.financeiro, { ...base, etiquetaIds: [etiquetaId] });
    expect(porEtiqueta.itens.map((i) => i.descricao)).toEqual(['Boleto (exemplo)']);
  });
});

describe('explorarGastos: rateio', () => {
  it('sem filtro de show, o lançamento rateado conta inteiro, uma vez só', async () => {
    const antes = await explorarGastos(c.db, c.financeiro, { ...base, de: '2027-03-25', ate: '2027-03-25' });
    expect(antes.totalCentavos).toBe(0);
    await despesa('Hotel (exemplo)', 90000, '2027-03-25', {
      rateio: { modo: 'manual', destinos: [{ eventoId: sexta, valorCentavos: 60000 }, { eventoId: sabado, valorCentavos: 20000 }, { centroCustoId: carro, valorCentavos: 10000 }] },
    });
    const r = await explorarGastos(c.db, c.financeiro, { ...base, de: '2027-03-25', ate: '2027-03-25' });
    expect(r.totalCentavos).toBe(90000);
    expect(r.itens).toHaveLength(1);
    expect(r.porCategoria).toEqual([{ categoriaId: c.cat('Logística'), categoria: 'Logística', valorCentavos: 90000 }]);
  });

  it('filtrando por show ou centro de custo, entra só a parte', async () => {
    const dia = { ...base, de: '2027-03-25', ate: '2027-03-25' };
    const naSexta = await explorarGastos(c.db, c.financeiro, { ...dia, eventoId: sexta });
    expect(naSexta.totalCentavos).toBe(60000);
    expect(naSexta.itens).toHaveLength(1);
    expect(naSexta.itens[0]).toMatchObject({ valorCentavos: 60000, valorTotalCentavos: 90000, rateado: true });
    expect((await explorarGastos(c.db, c.financeiro, { ...dia, eventoId: sabado })).totalCentavos).toBe(20000);
    const noCarro = await explorarGastos(c.db, c.financeiro, { ...dia, centroCustoId: carro });
    expect(noCarro.totalCentavos).toBe(10000);
    expect(noCarro.porCategoria.reduce((s, x) => s + x.valorCentavos, 0)).toBe(10000);
  });

  it('gasto ligado direto a um show (sem rateio) entra inteiro no filtro do show', async () => {
    await despesa('Som do show (exemplo)', 15000, '2027-03-26', { eventoId: sabado });
    const dia = { ...base, de: '2027-03-26', ate: '2027-03-26' };
    expect((await explorarGastos(c.db, c.financeiro, { ...dia, eventoId: sabado })).totalCentavos).toBe(15000);
    expect((await explorarGastos(c.db, c.financeiro, { ...dia, eventoId: sexta })).totalCentavos).toBe(0);
  });
});

describe('explorarGastos: acesso', () => {
  it('o vendedor não vê o Financeiro', async () => {
    await expect(explorarGastos(c.db, c.vendedor, base)).rejects.toThrow(AcessoNegado);
    await expect(salvarFiltroGastos(c.db, c.vendedor, 'X', base)).rejects.toThrow(AcessoNegado);
  });

  it('o leitor (só ver) pode explorar', async () => {
    const r = await explorarGastos(c.db, c.leitor, base);
    expect(r.totalCentavos).toBeGreaterThan(0);
  });

  it('período inválido é recusado', async () => {
    expect(await mensagemDeErro(explorarGastos(c.db, c.financeiro, { ...base, de: '2027-04-01', ate: '2027-03-01' }))).toMatch(/período/i);
    expect(await mensagemDeErro(explorarGastos(c.db, c.financeiro, { ...base, de: 'ontem' }))).toMatch(/período|data/i);
  });
});

describe('filtro salvo de Explorar gastos', () => {
  const completo: FiltrosGastos = {
    de: '2027-03-01',
    ate: '2027-03-31',
    escopo: 'pj',
    categoriaIds: ['5b1a6f1e-3c53-4a3f-9a41-0a0f6f2f9a11'],
    formaPagamento: 'pix',
    centroCustoId: '7d6c5b4a-3f2e-4d1c-8b0a-9f8e7d6c5b4a',
  };

  it('volta igual ao que foi salvo, só para quem salvou, com a tela marcada', async () => {
    const id = await salvarFiltroGastos(c.db, c.financeiro, 'Pix de março (exemplo)', completo);
    const [linha] = await c.db.select().from(filtroSalvo).where(eq(filtroSalvo.id, id));
    expect(linha!.tela).toBe('explorar');
    expect(await listarFiltrosGastos(c.db, c.financeiro)).toEqual([{ id, nome: 'Pix de março (exemplo)', filtros: completo }]);
    expect(await listarFiltrosGastos(c.db, c.leitor)).toEqual([]);
    expect(await mensagemDeErro(salvarFiltroGastos(c.db, c.financeiro, 'Pix de março (exemplo)', completo))).toMatch(/já existe/i);
    await expect(apagarFiltroGastos(c.db, c.leitor, id)).rejects.toThrow(AcessoNegado);
    await apagarFiltroGastos(c.db, c.financeiro, id);
    expect(await listarFiltrosGastos(c.db, c.financeiro)).toEqual([]);
  });

  it('recusa nome vazio e filtro inválido', async () => {
    expect(await mensagemDeErro(salvarFiltroGastos(c.db, c.financeiro, ' ', completo))).toMatch(/nome/i);
    expect(await mensagemDeErro(salvarFiltroGastos(c.db, c.financeiro, 'Ruim', { ...completo, formaPagamento: 'ouro' as never }))).toMatch(/forma/i);
  });
});
