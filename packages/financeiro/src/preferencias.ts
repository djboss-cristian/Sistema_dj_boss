/** Preferências de tela de cada usuário (ordem das abas, mostrar metas concluídas no painel...). */
import { and, eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { preferencia } from '@djboss/db/schema';
import { executarComo } from '@djboss/core';

export async function lerPreferencia<T>(db: Db, usuarioId: string, chave: string, padrao: T): Promise<T> {
  const [p] = await db
    .select({ valor: preferencia.valor })
    .from(preferencia)
    .where(and(eq(preferencia.usuarioId, usuarioId), eq(preferencia.chave, chave)));
  return p ? (p.valor as T) : padrao;
}

export async function salvarPreferencia(db: Db, usuarioId: string, chave: string, valor: unknown): Promise<void> {
  await executarComo(db, usuarioId, (tx) =>
    tx
      .insert(preferencia)
      .values({ usuarioId, chave, valor })
      .onConflictDoUpdate({ target: [preferencia.usuarioId, preferencia.chave], set: { valor, atualizadoEm: new Date() } }),
  );
}

/**
 * Aplica uma ordem salva a uma lista de chaves: as salvas vêm primeiro (na ordem salva),
 * as novas que não estavam salvas vão para o fim, as que não existem mais são ignoradas.
 */
export function aplicarOrdem<T extends string>(padrao: readonly T[], salva: readonly string[] | null | undefined): T[] {
  const validas = (salva ?? []).filter((k): k is T => (padrao as readonly string[]).includes(k));
  const unicas = [...new Set(validas)];
  return [...unicas, ...padrao.filter((k) => !unicas.includes(k))];
}

/** Move uma chave uma posição para cima ou para baixo. */
export function moverNaOrdem<T>(lista: readonly T[], item: T, direcao: 'subir' | 'descer'): T[] {
  const r = [...lista];
  const i = r.indexOf(item);
  const j = direcao === 'subir' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= r.length) return r;
  [r[i], r[j]] = [r[j]!, r[i]!];
  return r;
}
