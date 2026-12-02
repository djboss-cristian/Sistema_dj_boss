import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { categoria, subcategoria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { validar } from './validar';

/** Categorias iniciais do financeiro.md (editáveis). Cartão não é categoria de custo. */
export const CATEGORIAS_PADRAO: { nome: string; tipo: 'receita' | 'despesa'; subcategorias: string[] }[] = [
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
];

export interface CategoriaComSub {
  id: string;
  nome: string;
  tipo: 'receita' | 'despesa';
  subcategorias: { id: string; nome: string }[];
}

/** Cria as categorias iniciais que ainda não existem. Pode ser chamado várias vezes. */
export async function garantirCategoriasPadrao(db: Db, acesso: Acesso): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    for (const c of CATEGORIAS_PADRAO) {
      await tx.insert(categoria).values({ nome: c.nome, tipo: c.tipo }).onConflictDoNothing();
      const [cat] = await tx.select().from(categoria).where(and(eq(categoria.nome, c.nome), eq(categoria.tipo, c.tipo)));
      for (const s of c.subcategorias) {
        await tx.insert(subcategoria).values({ categoriaId: cat!.id, nome: s }).onConflictDoNothing();
      }
    }
  });
}

export async function listarCategorias(db: Db, acesso: Acesso): Promise<CategoriaComSub[]> {
  exigir(acesso, 'financeiro', 'ver');
  const cats = await db.select().from(categoria).where(eq(categoria.ativo, true)).orderBy(asc(categoria.nome));
  const subs = await db.select().from(subcategoria).where(eq(subcategoria.ativo, true)).orderBy(asc(subcategoria.nome));
  return cats.map((c) => ({
    id: c.id,
    nome: c.nome,
    tipo: c.tipo,
    subcategorias: subs.filter((s) => s.categoriaId === c.id).map((s) => ({ id: s.id, nome: s.nome })),
  }));
}

const esquemaCategoria = z.object({
  nome: z.string().trim().min(1, 'Dê um nome para a categoria.'),
  tipo: z.enum(['receita', 'despesa'], 'Escolha se é receita ou despesa.'),
});

export async function criarCategoria(db: Db, acesso: Acesso, dados: z.input<typeof esquemaCategoria>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaCategoria, dados);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [c] = await tx.insert(categoria).values(d).returning({ id: categoria.id });
    return c!.id;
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
