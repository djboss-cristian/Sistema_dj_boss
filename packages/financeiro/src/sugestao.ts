import { and, eq, gte } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { vivo } from '@djboss/db';
import { categoria, lancamento, subcategoria } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';
import { hojeEmSaoPaulo } from './regras';
import { regraQueServe } from './regras-categoria';

type Tipo = 'receita' | 'despesa';

export interface SugestaoCategoria {
  categoriaId: string;
  subcategoriaId: string | null;
  motivo: 'regra' | 'historico' | 'palavra';
}

/** Minúsculas, sem acento, sem números; só palavras com 3 letras ou mais. */
export function normalizarDescricao(s: string): string[] {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]+/g, ' ')
    .split(' ')
    .filter((p) => p.length >= 3);
}

/**
 * Palavra (já normalizada; pode ter mais de uma) → nome da subcategoria ou categoria padrão.
 * O nome é procurado primeiro entre as subcategorias e depois entre as categorias do caixa atual.
 */
export const PALAVRAS_CATEGORIA: Record<string, string> = {
  gasolina: 'Combustível',
  etanol: 'Combustível',
  diesel: 'Combustível',
  posto: 'Combustível',
  ipiranga: 'Combustível',
  shell: 'Combustível',
  combustivel: 'Combustível',
  pedagio: 'Pedágio',
  'sem parar': 'Pedágio',
  conectcar: 'Pedágio',
  hotel: 'Hospedagem',
  pousada: 'Hospedagem',
  airbnb: 'Hospedagem',
  hospedagem: 'Hospedagem',
  estacionamento: 'Estacionamento',
  'zona azul': 'Estacionamento',
  uber: 'Transporte por aplicativo',
  taxi: 'Transporte por aplicativo',
  oficina: 'Manutenção do veículo',
  pneu: 'Manutenção do veículo',
  revisao: 'Manutenção do veículo',
  restaurante: 'Alimentação',
  lanche: 'Alimentação',
  ifood: 'Alimentação',
  almoco: 'Alimentação',
  jantar: 'Alimentação',
  cabo: 'Equipamento',
  fone: 'Equipamento',
  controladora: 'Equipamento',
  contador: 'Contador',
  internet: 'Internet',
  starlink: 'Starlink',
};

/** Quantos meses para trás o histórico olha (pela competência). */
const MESES_DE_HISTORICO = 12;

function primeiroDiaHaMeses(hoje: string, meses: number): string {
  const [a, m] = hoje.split('-').map(Number) as [number, number];
  const total = a * 12 + (m - 1) - meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/** Nome da categoria/subcategoria padrão → ids dentro do tipo e do caixa (PJ/PF), só ativos. */
async function resolverNome(db: Db, nome: string, tipo: Tipo, escopo: Escopo): Promise<Omit<SugestaoCategoria, 'motivo'> | null> {
  const [sub] = await db
    .select({ categoriaId: categoria.id, subcategoriaId: subcategoria.id })
    .from(subcategoria)
    .innerJoin(categoria, eq(categoria.id, subcategoria.categoriaId))
    .where(
      and(eq(subcategoria.nome, nome), eq(subcategoria.ativo, true), eq(categoria.ativo, true), eq(categoria.tipo, tipo), eq(categoria.escopo, escopo)),
    );
  if (sub) return sub;
  const [cat] = await db
    .select({ categoriaId: categoria.id })
    .from(categoria)
    .where(and(eq(categoria.nome, nome), eq(categoria.ativo, true), eq(categoria.tipo, tipo), eq(categoria.escopo, escopo)));
  return cat ? { categoriaId: cat.categoriaId, subcategoriaId: null } : null;
}

/** A categoria da regra ainda existe, está ativa e é do tipo pedido (receita/despesa). */
async function resolverIds(db: Db, categoriaId: string, tipo: Tipo): Promise<boolean> {
  const [c] = await db.select({ id: categoria.id }).from(categoria).where(and(eq(categoria.id, categoriaId), eq(categoria.ativo, true), eq(categoria.tipo, tipo)));
  return !!c;
}

/** Palavras da descrição (e pares seguidos, para "sem parar") que estão no dicionário, na ordem em que aparecem. */
function nomesDoDicionario(palavras: string[]): string[] {
  const achados: string[] = [];
  for (const [i, p] of palavras.entries()) {
    const par = palavras[i + 1] ? `${p} ${palavras[i + 1]}` : '';
    const nome = (par && PALAVRAS_CATEGORIA[par]) || PALAVRAS_CATEGORIA[p];
    if (nome) achados.push(nome);
  }
  return achados;
}

/**
 * Sugere categoria (e subcategoria) pela descrição.
 * 0) Regras do usuário ("Sempre usar esta categoria"): a de texto mais longo que a descrição contém.
 * 1) Histórico: lançamentos vivos e não cancelados do mesmo tipo e caixa (PJ/PF), com a mesma primeira palavra
 *    relevante, com competência nos últimos 12 meses. Vence a categoria mais usada (e dentro dela a subcategoria
 *    mais usada); empate: a do lançamento mais recente. Só categorias ativas.
 * 2) Palavras do dicionário. Nome que não existe neste caixa (ex.: Logística no PF) não sugere nada.
 */
export async function sugerirCategoria(
  db: Db,
  acesso: Acesso,
  descricao: string,
  tipo: Tipo,
  escopo: Escopo,
  opcoes: { hoje?: string } = {},
): Promise<SugestaoCategoria | null> {
  exigir(acesso, 'financeiro', 'ver');
  // Uma regra criada pela própria pessoa ("Sempre usar esta categoria") vale mais que o histórico e o dicionário.
  const regra = await regraQueServe(db, escopo, descricao);
  if (regra) {
    const ok = await resolverIds(db, regra.categoriaId, tipo);
    if (ok) return { categoriaId: regra.categoriaId, subcategoriaId: regra.subcategoriaId, motivo: 'regra' };
  }
  const palavras = normalizarDescricao(descricao);
  const primeira = palavras[0];
  if (!primeira) return null;

  const desde = primeiroDiaHaMeses(opcoes.hoje ?? hojeEmSaoPaulo(), MESES_DE_HISTORICO);
  const linhas = await db
    .select({
      descricao: lancamento.descricao,
      categoriaId: lancamento.categoriaId,
      subcategoriaId: lancamento.subcategoriaId,
      competencia: lancamento.competencia,
      criadoEm: lancamento.criadoEm,
      status: lancamento.status,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(
      and(
        vivo(lancamento),
        eq(lancamento.tipo, tipo),
        gte(lancamento.competencia, desde),
        eq(categoria.escopo, escopo),
        eq(categoria.tipo, tipo),
        eq(categoria.ativo, true),
      ),
    );
  type Grupo = { n: number; recente: string; subs: Map<string, { n: number; recente: string }> };
  const grupos = new Map<string, Grupo>();
  for (const l of linhas) {
    if (l.status === 'cancelado' || !l.categoriaId) continue;
    if (normalizarDescricao(l.descricao)[0] !== primeira) continue;
    const marca = `${l.competencia}|${l.criadoEm.toISOString()}`;
    const g = grupos.get(l.categoriaId) ?? { n: 0, recente: '', subs: new Map() };
    g.n++;
    if (marca > g.recente) g.recente = marca;
    if (l.subcategoriaId) {
      const s = g.subs.get(l.subcategoriaId) ?? { n: 0, recente: '' };
      s.n++;
      if (marca > s.recente) s.recente = marca;
      g.subs.set(l.subcategoriaId, s);
    }
    grupos.set(l.categoriaId, g);
  }
  const melhor = <T extends { n: number; recente: string }>(m: Map<string, T>) =>
    [...m.entries()].sort((x, y) => y[1].n - x[1].n || (y[1].recente > x[1].recente ? 1 : -1))[0];
  const vencedora = melhor(grupos);
  if (vencedora) {
    const sub = melhor(vencedora[1].subs);
    return { categoriaId: vencedora[0], subcategoriaId: sub?.[0] ?? null, motivo: 'historico' };
  }

  for (const nome of nomesDoDicionario(palavras)) {
    const r = await resolverNome(db, nome, tipo, escopo);
    if (r) return { ...r, motivo: 'palavra' };
  }
  return null;
}
