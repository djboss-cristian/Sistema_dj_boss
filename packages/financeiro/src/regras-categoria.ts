/**
 * Regras automáticas de categoria ("Sempre usar esta categoria").
 * Se a descrição contém o texto da regra (sem diferença de maiúsculas, acentos e espaços a mais), a categoria
 * é a da regra. Se mais de uma serve, vence a de texto mais longo. Cada caixa (PJ/PF) tem as suas.
 */
import { and, eq, isNull } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { categoria, lancamento, regraCategoria, subcategoria, transacaoBancaria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';
import { PedidoInvalido } from './lote';
import { normalizarDescricao } from './sugestao';

const MSG_REPETIDA = 'Já existe uma regra para esse texto.';

/** Minúsculas, sem acento e com espaços simples. */
export function normalizarTexto(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Palavras de extrato que não dizem onde foi a compra. */
const PALAVRAS_VAZIAS = new Set(['pag', 'pix', 'ted', 'doc', 'pgto', 'compra', 'pagamento', 'debito', 'credito', 'cartao', 'transferencia', 'recebido', 'enviado']);

/** Primeira palavra significativa da descrição (a que o botão "Sempre usar esta categoria" propõe). Vazio se não houver. */
export function termoSugerido(descricao: string): string {
  const palavras = normalizarDescricao(descricao);
  return palavras.find((p) => !PALAVRAS_VAZIAS.has(p)) ?? palavras[0] ?? '';
}

/** A regra que serve para a descrição (a de texto mais longo; empate: a mais antiga), ou nenhuma. Sem checagem de acesso: quem chama já a fez. */
export async function regraQueServe(
  db: Db,
  escopo: Escopo,
  descricao: string,
): Promise<{ categoriaId: string; subcategoriaId: string | null; regraId: string } | null> {
  const alvo = normalizarTexto(descricao);
  if (!alvo) return null;
  const regras = await db
    .select()
    .from(regraCategoria)
    .where(and(eq(regraCategoria.escopo, escopo), isNull(regraCategoria.apagadoEm)));
  let melhor: { r: (typeof regras)[number]; texto: string } | null = null;
  for (const r of regras) {
    const texto = normalizarTexto(r.texto);
    if (!texto || !alvo.includes(texto)) continue;
    if (!melhor || texto.length > melhor.texto.length || (texto.length === melhor.texto.length && r.criadoEm < melhor.r.criadoEm)) {
      melhor = { r, texto };
    }
  }
  return melhor ? { categoriaId: melhor.r.categoriaId, subcategoriaId: melhor.r.subcategoriaId, regraId: melhor.r.id } : null;
}

function eViolacaoDeUnico(e: unknown): boolean {
  for (let x: unknown = e; x && typeof x === 'object'; x = (x as { cause?: unknown }).cause) {
    if ((x as { code?: unknown }).code === '23505') return true;
  }
  return false;
}

export async function criarRegra(
  db: Db,
  a: Acesso,
  d: { escopo: Escopo; texto: string; categoriaId: string; subcategoriaId?: string | null },
): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  const texto = d.texto.trim().replace(/\s+/g, ' ');
  const normal = normalizarTexto(texto);
  if (!normal) throw new PedidoInvalido('Informe o texto da regra.');
  if (texto.length > 100) throw new PedidoInvalido('O texto da regra pode ter até 100 caracteres.');
  const subId = d.subcategoriaId || null;

  const [cat] = await db.select().from(categoria).where(eq(categoria.id, d.categoriaId));
  if (!cat || !cat.ativo || cat.escopo !== d.escopo) throw new PedidoInvalido('Escolha uma categoria deste caixa.');
  if (subId) {
    const [sub] = await db.select().from(subcategoria).where(eq(subcategoria.id, subId));
    if (!sub || !sub.ativo || sub.categoriaId !== cat.id) throw new PedidoInvalido('A subcategoria não é desta categoria.');
  }

  const existentes = await db
    .select({ texto: regraCategoria.texto })
    .from(regraCategoria)
    .where(and(eq(regraCategoria.escopo, d.escopo), isNull(regraCategoria.apagadoEm)));
  if (existentes.some((e) => normalizarTexto(e.texto) === normal)) throw new PedidoInvalido(MSG_REPETIDA);

  try {
    return await executarComo(db, a.usuarioId, async (tx) => {
      const [r] = await tx
        .insert(regraCategoria)
        .values({ escopo: d.escopo, texto, categoriaId: d.categoriaId, subcategoriaId: subId, criadoPor: a.usuarioId })
        .returning({ id: regraCategoria.id });
      return r!.id;
    });
  } catch (e) {
    if (eViolacaoDeUnico(e)) throw new PedidoInvalido(MSG_REPETIDA);
    throw e;
  }
}

export async function listarRegras(
  db: Db,
  a: Acesso,
  escopo: Escopo,
): Promise<{ id: string; texto: string; categoria: string; subcategoria: string | null }[]> {
  exigir(a, 'financeiro', 'ver');
  const linhas = await db
    .select({ id: regraCategoria.id, texto: regraCategoria.texto, categoria: categoria.nome, subcategoria: subcategoria.nome })
    .from(regraCategoria)
    .innerJoin(categoria, eq(categoria.id, regraCategoria.categoriaId))
    .leftJoin(subcategoria, eq(subcategoria.id, regraCategoria.subcategoriaId))
    .where(and(eq(regraCategoria.escopo, escopo), isNull(regraCategoria.apagadoEm)))
    .orderBy(regraCategoria.texto);
  return linhas;
}

export async function removerRegra(db: Db, a: Acesso, id: string): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .update(regraCategoria)
      .set({ apagadoEm: new Date() })
      .where(and(eq(regraCategoria.id, id), isNull(regraCategoria.apagadoEm))),
  );
}

/**
 * "Sempre usar esta categoria": cria a regra com a categoria do lançamento que saiu deste movimento.
 * O texto é o que a pessoa digitou ou, sem ele, a primeira palavra significativa da descrição.
 */
export async function criarRegraDoMovimento(db: Db, a: Acesso, transacaoId: string, texto?: string): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  const [t] = await db.select().from(transacaoBancaria).where(eq(transacaoBancaria.id, transacaoId));
  if (!t) throw new PedidoInvalido('Movimento não encontrado.');
  if (!t.lancamentoId) throw new PedidoInvalido('Lance o movimento antes de criar a regra.');
  const [l] = await db
    .select({ categoriaId: lancamento.categoriaId, subcategoriaId: lancamento.subcategoriaId })
    .from(lancamento)
    .where(and(eq(lancamento.id, t.lancamentoId), vivo(lancamento)));
  if (!l?.categoriaId) throw new PedidoInvalido('O lançamento não tem categoria.');
  const final = texto?.trim() || termoSugerido(t.descricao);
  return criarRegra(db, a, { escopo: t.escopo, texto: final, categoriaId: l.categoriaId, subcategoriaId: l.subcategoriaId });
}
