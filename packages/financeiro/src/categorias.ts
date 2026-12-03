import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { categoria, subcategoria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';
import { validar } from './validar';

type Tipo = 'receita' | 'despesa';

/** Categorias iniciais do financeiro.md (editáveis). Cartão não é categoria de custo. */
export const CATEGORIAS_PADRAO: { nome: string; tipo: Tipo; subcategorias: string[]; escopo?: Escopo }[] = [
  { nome: 'Equipe', tipo: 'despesa', subcategorias: ['Ghost producer', 'Filmmaker', 'Integrante da equipe', 'Marketing'] },
  { nome: 'Logística', tipo: 'despesa', subcategorias: ['Combustível', 'Pedágio', 'Alimentação', 'Transporte'] },
  {
    nome: 'Administrativo',
    tipo: 'despesa',
    subcategorias: ['Contador', 'Internet', 'Starlink', 'Operadora', 'Ajuda de aluguel', 'Impostos'],
  },
  { nome: 'Comissão do escritório', tipo: 'despesa', subcategorias: [] },
  { nome: 'Imóvel', tipo: 'despesa', subcategorias: ['Parcela', 'Balão anual'] },
  { nome: 'Pró-labore', tipo: 'despesa', subcategorias: [] },
  { nome: 'Shows', tipo: 'receita', subcategorias: ['Cachê'] },
  { nome: 'Outras receitas', tipo: 'receita', subcategorias: [] },
  // Caixa pessoal (PF): ponto de partida, tudo editável na tela de categorias.
  { nome: 'Moradia', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Mercado e alimentação', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Saúde', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Transporte pessoal', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Lazer', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Outros gastos pessoais', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Pró-labore recebido', tipo: 'receita', subcategorias: [], escopo: 'pf' },
  { nome: 'Outras entradas pessoais', tipo: 'receita', subcategorias: [], escopo: 'pf' },
];

export interface CategoriaComSub {
  id: string;
  nome: string;
  tipo: Tipo;
  escopo: Escopo;
  ordem: number;
  subcategorias: { id: string; nome: string }[];
}

/** Cria as categorias iniciais que ainda não existem. Pode ser chamado várias vezes. */
export async function garantirCategoriasPadrao(db: Db, acesso: Acesso): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    for (const [i, c] of CATEGORIAS_PADRAO.entries()) {
      const escopo = c.escopo ?? 'pj';
      await tx.insert(categoria).values({ nome: c.nome, tipo: c.tipo, escopo, ordem: i + 1 }).onConflictDoNothing();
      const [cat] = await tx
        .select()
        .from(categoria)
        .where(and(eq(categoria.nome, c.nome), eq(categoria.tipo, c.tipo), eq(categoria.escopo, escopo)));
      for (const s of c.subcategorias) {
        await tx.insert(subcategoria).values({ categoriaId: cat!.id, nome: s }).onConflictDoNothing();
      }
    }
  });
}

/**
 * Cria as categorias iniciais de um caixa (PJ ou PF) que ainda não tem nenhuma, nem removida.
 * Assim o caixa nunca começa vazio e o que a pessoa tirou depois não volta. Devolve quantas criou.
 */
export async function garantirCategoriasDoEscopo(db: Db, acesso: Acesso, escopo: Escopo): Promise<number> {
  exigir(acesso, 'financeiro', 'editar');
  const [existe] = await db.select({ id: categoria.id }).from(categoria).where(eq(categoria.escopo, escopo)).limit(1);
  if (existe) return 0;
  const padrao = CATEGORIAS_PADRAO.filter((c) => (c.escopo ?? 'pj') === escopo);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    for (const [i, c] of padrao.entries()) {
      const [cat] = await tx
        .insert(categoria)
        .values({ nome: c.nome, tipo: c.tipo, escopo, ordem: i + 1 })
        .onConflictDoNothing()
        .returning({ id: categoria.id });
      if (!cat) continue;
      for (const s of c.subcategorias) {
        await tx.insert(subcategoria).values({ categoriaId: cat.id, nome: s }).onConflictDoNothing();
      }
    }
  });
  return padrao.length;
}

/** Categorias ativas, na ordem definida. Com escopo, só as do PJ ou só as do PF. */
export async function listarCategorias(db: Db, acesso: Acesso, escopo?: Escopo): Promise<CategoriaComSub[]> {
  exigir(acesso, 'financeiro', 'ver');
  const cats = await db
    .select()
    .from(categoria)
    .where(and(eq(categoria.ativo, true), escopo ? eq(categoria.escopo, escopo) : undefined))
    .orderBy(asc(categoria.ordem), asc(categoria.nome));
  const subs = await db.select().from(subcategoria).where(eq(subcategoria.ativo, true)).orderBy(asc(subcategoria.nome));
  return cats.map((c) => ({
    id: c.id,
    nome: c.nome,
    tipo: c.tipo,
    escopo: c.escopo,
    ordem: c.ordem,
    subcategorias: subs.filter((s) => s.categoriaId === c.id).map((s) => ({ id: s.id, nome: s.nome })),
  }));
}

const nomeCategoria = z.string().trim().min(1, 'Dê um nome para a categoria.').max(60, 'Nome: no máximo 60 caracteres.');
const esquemaCategoria = z.object({
  nome: nomeCategoria,
  tipo: z.enum(['receita', 'despesa'], 'Escolha se é receita ou despesa.'),
  escopo: z.enum(['pj', 'pf']).default('pj'),
});

async function nomeLivre(db: Db, nome: string, tipo: Tipo, escopo: Escopo, ignorar?: string) {
  const [existe] = await db
    .select({ id: categoria.id, ativo: categoria.ativo })
    .from(categoria)
    .where(and(sql`lower(${categoria.nome}) = lower(${nome})`, eq(categoria.tipo, tipo), eq(categoria.escopo, escopo)));
  if (existe && existe.id !== ignorar) {
    throw new Error(existe.ativo ? 'Já existe uma categoria com esse nome.' : 'Já existe uma categoria removida com esse nome. Use outro nome.');
  }
}

export async function criarCategoria(db: Db, acesso: Acesso, dados: z.input<typeof esquemaCategoria>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaCategoria, dados);
  await nomeLivre(db, d.nome, d.tipo, d.escopo);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx
      .select({ max: sql<number>`coalesce(max(${categoria.ordem}), 0)::int` })
      .from(categoria)
      .where(and(eq(categoria.tipo, d.tipo), eq(categoria.escopo, d.escopo)));
    const [c] = await tx
      .insert(categoria)
      .values({ ...d, ordem: (m?.max ?? 0) + 1 })
      .returning({ id: categoria.id });
    return c!.id;
  });
}

async function obter(db: Db, id: string) {
  const [c] = await db.select().from(categoria).where(eq(categoria.id, id));
  if (!c) throw new Error('Categoria não encontrada.');
  return c;
}

/** Renomear não mexe nos lançamentos: eles passam a mostrar o nome novo. */
export async function renomearCategoria(db: Db, acesso: Acesso, id: string, nome: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const n = validar(nomeCategoria, nome);
  const c = await obter(db, id);
  await nomeLivre(db, n, c.tipo, c.escopo, id);
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(categoria).set({ nome: n }).where(eq(categoria.id, id)));
}

/**
 * Remover tira a categoria das listas e dos formulários. Os lançamentos antigos continuam
 * com ela (nada é apagado), e ela pode voltar com "Restaurar".
 */
export async function removerCategoria(db: Db, acesso: Acesso, id: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const c = await obter(db, id);
  const [restantes] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(categoria)
    .where(and(eq(categoria.tipo, c.tipo), eq(categoria.escopo, c.escopo), eq(categoria.ativo, true)));
  if (c.ativo && (restantes?.n ?? 0) <= 1) throw new Error('Deixe pelo menos uma categoria deste tipo.');
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(categoria).set({ ativo: false }).where(eq(categoria.id, id)));
}

export async function restaurarCategoria(db: Db, acesso: Acesso, id: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await obter(db, id);
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(categoria).set({ ativo: true }).where(eq(categoria.id, id)));
}

export async function listarCategoriasRemovidas(db: Db, acesso: Acesso, escopo: Escopo) {
  exigir(acesso, 'financeiro', 'ver');
  return db
    .select({ id: categoria.id, nome: categoria.nome, tipo: categoria.tipo })
    .from(categoria)
    .where(and(eq(categoria.ativo, false), eq(categoria.escopo, escopo)))
    .orderBy(asc(categoria.nome));
}

/** Sobe ou desce uma posição entre as categorias do mesmo tipo e caixa. */
export async function moverCategoria(db: Db, acesso: Acesso, id: string, direcao: 'subir' | 'descer'): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const c = await obter(db, id);
  const irmas = await db
    .select({ id: categoria.id })
    .from(categoria)
    .where(and(eq(categoria.tipo, c.tipo), eq(categoria.escopo, c.escopo), eq(categoria.ativo, true)))
    .orderBy(asc(categoria.ordem), asc(categoria.nome));
  const ids = irmas.map((x) => x.id);
  const i = ids.indexOf(id);
  const j = direcao === 'subir' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  await executarComo(db, acesso.usuarioId, async (tx) => {
    for (const [n, cid] of ids.entries()) await tx.update(categoria).set({ ordem: n + 1 }).where(eq(categoria.id, cid));
  });
}

export async function criarSubcategoria(db: Db, acesso: Acesso, categoriaId: string, nome: string): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const n = validar(z.string().trim().min(1, 'Dê um nome para a subcategoria.'), nome);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [s] = await tx.insert(subcategoria).values({ categoriaId, nome: n }).returning({ id: subcategoria.id });
    return s!.id;
  });
}
