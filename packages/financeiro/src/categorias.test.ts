import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { mensagemDeErro } from '@djboss/db/teste';
import { categoria, configuracao, despesaModelo, lancamento, orcamento, subcategoria } from '@djboss/db/schema';
import { apagar, restaurar } from '@djboss/core';
import {
  CATEGORIAS_PADRAO,
  VERSAO_CATEGORIAS_PADRAO,
  atualizarCategoriasPadrao,
  CATEGORIA_AJUDA_DE_CUSTO,
  CATEGORIA_EQUIPE_DO_SHOW,
  acharCategoriaPadrao,
  categoriaDoSistema,
  criarCategoria,
  criarDespesaRecorrente,
  criarLancamento,
  criarSubcategoria,
  definirOrcamento,
  garantirCategoriasPadrao,
  juntarCategorias,
  listarCategorias,
  removerCategoria,
} from './index';
import { montarCenario } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(async () => {
  await c.fechar();
});

const base = () => ({ caixaId: c.caixas.pj, formaPagamento: 'pix' as const });

describe('categorias padrão novas', () => {
  it('rodar duas vezes não duplica nada', async () => {
    const antes = await c.db.select().from(categoria);
    const subsAntes = await c.db.select().from(subcategoria);
    await garantirCategoriasPadrao(c.db, c.dono);
    await garantirCategoriasPadrao(c.db, c.dono);
    expect(await c.db.select().from(categoria)).toHaveLength(antes.length);
    expect(await c.db.select().from(subcategoria)).toHaveLength(subsAntes.length);
    expect(new Set(CATEGORIAS_PADRAO.map((x) => `${x.nome}|${x.tipo}|${x.escopo ?? 'pj'}`)).size).toBe(CATEGORIAS_PADRAO.length);
  });

  it('cria as receitas e despesas novas, com Ajuda de custo e Equipe do show acháveis pelo nome', async () => {
    const cats = await listarCategorias(c.db, c.dono, 'pj');
    for (const nome of ['Distribuição musical', 'Venda de equipamento', 'Publicidade e parcerias', 'Licenciamento']) {
      expect(cats.find((x) => x.nome === nome)?.tipo).toBe('receita');
    }
    expect(cats.find((x) => x.nome === 'Equipamento')?.tipo).toBe('despesa');
    const subs = (nome: string) => cats.find((x) => x.nome === nome)!.subcategorias.map((s) => s.nome);
    expect(subs(CATEGORIA_AJUDA_DE_CUSTO.categoria)).toContain(CATEGORIA_AJUDA_DE_CUSTO.subcategoria);
    expect(subs(CATEGORIA_EQUIPE_DO_SHOW.categoria)).toContain(CATEGORIA_EQUIPE_DO_SHOW.subcategoria);
    for (const s of ['Combustível', 'Pedágio', 'Alimentação', 'Hospedagem', 'Manutenção do veículo', 'Estacionamento', 'Transporte por aplicativo']) {
      expect(subs('Logística')).toContain(s);
    }
  });

  it('instalação existente recebe as novas uma única vez, só nos caixas que já têm categorias', async () => {
    const { db, dono, fechar } = await montarCenario();
    try {
      expect(await atualizarCategoriasPadrao(db, dono)).toBe(true);
      expect(await atualizarCategoriasPadrao(db, dono)).toBe(false);
      const [m] = await db.select().from(configuracao).where(eq(configuracao.chave, 'categorias_padrao_versao'));
      expect(m!.valor).toBe(VERSAO_CATEGORIAS_PADRAO);
    } finally {
      await fechar();
    }
  });
});

describe('juntarCategorias', () => {
  it('move lançamentos (inclusive da lixeira), modelo, orçamento e subcategorias, e arquiva a origem', async () => {
    const origem = await criarCategoria(c.db, c.dono, { nome: 'Origem A', tipo: 'despesa' });
    const destino = await criarCategoria(c.db, c.dono, { nome: 'Destino A', tipo: 'despesa' });
    const subOrigemIgual = await criarSubcategoria(c.db, c.dono, origem, 'Pedágio extra');
    const subDestinoIgual = await criarSubcategoria(c.db, c.dono, destino, 'pedagio EXTRA');
    const subSoOrigem = await criarSubcategoria(c.db, c.dono, origem, 'Só na origem');
    const l1 = (await criarLancamento(c.db, c.financeiro, {
      ...base(), tipo: 'despesa', descricao: 'L1 (exemplo)', categoriaId: origem, subcategoriaId: subOrigemIgual,
      valorCentavos: 1000, vencimento: '2027-05-02',
    })).ids[0]!;
    const l2 = (await criarLancamento(c.db, c.financeiro, {
      ...base(), tipo: 'despesa', descricao: 'L2 (exemplo)', categoriaId: origem, subcategoriaId: subSoOrigem,
      valorCentavos: 2000, vencimento: '2027-05-03',
    })).ids[0]!;
    const { lote } = await apagar(c.db, c.financeiro, 'lancamento', l2);
    const modelo = await criarDespesaRecorrente(c.db, c.financeiro, {
      ...base(), formaPagamento: 'boleto', tipo: 'fixa_mensal', descricao: 'Modelo (exemplo)', categoriaId: origem,
      subcategoriaId: subOrigemIgual, valorCentavos: 5000, diaVencimento: 10, inicio: '2027-05-01',
    });
    await definirOrcamento(c.db, c.dono, origem, 30000);

    const r = await juntarCategorias(c.db, c.financeiro, origem, destino);
    // 2 avulsos (um na lixeira) + os gerados pela despesa recorrente.
    expect(r.lancamentos).toBeGreaterThan(2);
    expect(await c.db.select().from(lancamento).where(eq(lancamento.categoriaId, origem))).toHaveLength(0);
    expect(await c.db.select().from(lancamento).where(eq(lancamento.categoriaId, destino))).toHaveLength(r.lancamentos);

    const [a] = await c.db.select().from(lancamento).where(eq(lancamento.id, l1));
    expect(a!.categoriaId).toBe(destino);
    expect(a!.subcategoriaId).toBe(subDestinoIgual);
    const [b] = await c.db.select().from(lancamento).where(eq(lancamento.id, l2));
    expect(b!.categoriaId).toBe(destino);
    expect(b!.apagadoEm).not.toBeNull();
    const [m] = await c.db.select().from(despesaModelo).where(eq(despesaModelo.id, modelo));
    expect(m!.categoriaId).toBe(destino);
    expect(m!.subcategoriaId).toBe(subDestinoIgual);
    const [orc] = await c.db.select().from(orcamento).where(eq(orcamento.categoriaId, destino));
    expect(orc!.limiteMensalCentavos).toBe(30000);
    expect(await c.db.select().from(orcamento).where(eq(orcamento.categoriaId, origem))).toHaveLength(0);

    const subsDestino = await c.db.select().from(subcategoria).where(eq(subcategoria.categoriaId, destino));
    expect(subsDestino.map((s) => s.nome).sort()).toEqual(['Só na origem', 'pedagio EXTRA'].sort());
    expect(subsDestino.every((s) => s.ativo)).toBe(true);
    // A repetida fica desativada na categoria arquivada (nada é apagado).
    const subsOrigem = await c.db.select().from(subcategoria).where(eq(subcategoria.categoriaId, origem));
    expect(subsOrigem.map((s) => [s.nome, s.ativo])).toEqual([['Pedágio extra', false]]);

    const [o] = await c.db.select().from(categoria).where(eq(categoria.id, origem));
    expect(o!.ativo).toBe(false);

    // Restaurar da lixeira continua coerente: volta já na categoria de destino.
    await restaurar(c.db, c.financeiro, lote);
    const [b2] = await c.db.select().from(lancamento).where(eq(lancamento.id, l2));
    expect(b2!.apagadoEm).toBeNull();
    expect(b2!.categoriaId).toBe(destino);
  });

  it('soma os orçamentos quando as duas categorias têm limite', async () => {
    const o = await criarCategoria(c.db, c.dono, { nome: 'Origem B', tipo: 'despesa' });
    const d = await criarCategoria(c.db, c.dono, { nome: 'Destino B', tipo: 'despesa' });
    await definirOrcamento(c.db, c.dono, o, 10000);
    await definirOrcamento(c.db, c.dono, d, 20000);
    await juntarCategorias(c.db, c.dono, o, d);
    const [orc] = await c.db.select().from(orcamento).where(eq(orcamento.categoriaId, d));
    expect(orc!.limiteMensalCentavos).toBe(30000);
  });

  it('recusa receita com despesa, escopos diferentes, mesma categoria e categoria arquivada', async () => {
    const rec = await criarCategoria(c.db, c.dono, { nome: 'Rec C', tipo: 'receita' });
    const desp = await criarCategoria(c.db, c.dono, { nome: 'Desp C', tipo: 'despesa' });
    const desp2 = await criarCategoria(c.db, c.dono, { nome: 'Desp C2', tipo: 'despesa' });
    const pf = await criarCategoria(c.db, c.dono, { nome: 'Desp C PF', tipo: 'despesa', escopo: 'pf' });
    expect(await mensagemDeErro(juntarCategorias(c.db, c.dono, rec, desp))).toBe('Só dá para juntar categorias do mesmo tipo (receita com receita, despesa com despesa).');
    expect(await mensagemDeErro(juntarCategorias(c.db, c.dono, desp, pf))).toBe('Só dá para juntar categorias do mesmo caixa (PJ com PJ, PF com PF).');
    expect(await mensagemDeErro(juntarCategorias(c.db, c.dono, desp, desp))).toBe('Escolha duas categorias diferentes.');
    await removerCategoria(c.db, c.dono, desp2);
    expect(await mensagemDeErro(juntarCategorias(c.db, c.dono, desp2, desp))).toBe('As duas categorias precisam estar ativas.');
    expect(await mensagemDeErro(juntarCategorias(c.db, c.dono, desp, desp2))).toBe('As duas categorias precisam estar ativas.');
    expect(await mensagemDeErro(juntarCategorias(c.db, c.dono, desp, '00000000-0000-0000-0000-000000000000'))).toBe('Categoria não encontrada.');
    const [intacta] = await c.db.select().from(categoria).where(eq(categoria.id, desp));
    expect(intacta!.ativo).toBe(true);
  });

  it('recusa quem não pode editar o financeiro', async () => {
    const a = await criarCategoria(c.db, c.dono, { nome: 'Origem D', tipo: 'despesa' });
    const b = await criarCategoria(c.db, c.dono, { nome: 'Destino D', tipo: 'despesa' });
    expect(await mensagemDeErro(juntarCategorias(c.db, c.leitor, a, b))).toMatch(/permiss/i);
    expect(await mensagemDeErro(juntarCategorias(c.db, c.vendedor, a, b))).toMatch(/permiss/i);
    const [o] = await c.db.select().from(categoria).where(eq(categoria.id, a));
    expect(o!.ativo).toBe(true);
  });

  it('recusa juntar categorias do sistema como origem, mas aceita como destino', async () => {
    const shows = c.cat('Shows');
    const comissao = c.cat('Comissão do escritório');
    const outra = await criarCategoria(c.db, c.dono, { nome: 'Outra receita E', tipo: 'receita' });
    const outraDesp = await criarCategoria(c.db, c.dono, { nome: 'Outra despesa E', tipo: 'despesa' });
    const msg = 'Esta categoria é usada pelos shows e pelo sistema e não pode ser juntada a outra. Junte as outras nela.';
    expect(await mensagemDeErro(juntarCategorias(c.db, c.dono, shows, outra))).toBe(msg);
    expect(await mensagemDeErro(juntarCategorias(c.db, c.dono, comissao, outraDesp))).toBe(msg);
    expect(categoriaDoSistema('Shows')).toBe(true);
    await juntarCategorias(c.db, c.dono, outra, shows);
    const [s] = await c.db.select().from(categoria).where(eq(categoria.id, shows));
    expect(s!.ativo).toBe(true);
  });

  it('acharCategoriaPadrao ignora categoria ou subcategoria arquivada', async () => {
    const { db, dono, fechar } = await montarCenario();
    try {
      expect(await acharCategoriaPadrao(db, CATEGORIA_AJUDA_DE_CUSTO)).not.toBeNull();
      await db.update(subcategoria).set({ ativo: false }).where(eq(subcategoria.nome, 'Ajuda de custo'));
      expect(await acharCategoriaPadrao(db, CATEGORIA_AJUDA_DE_CUSTO)).toBeNull();
      await db.update(subcategoria).set({ ativo: true }).where(eq(subcategoria.nome, 'Ajuda de custo'));
      await removerCategoria(db, dono, (await listarCategorias(db, dono, 'pj')).find((x) => x.nome === 'Equipe')!.id);
      expect(await acharCategoriaPadrao(db, CATEGORIA_EQUIPE_DO_SHOW)).toBeNull();
    } finally {
      await fechar();
    }
  });
});
