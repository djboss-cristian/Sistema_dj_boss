import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { dispositivo, usuario } from '@djboss/db/schema';

/**
 * Liga a conta de login (Supabase Auth) ao cadastro da pessoa.
 * No primeiro acesso a ligação é feita pelo e-mail; depois, pela conta de login.
 * Devolve o id do cadastro, ou null se a pessoa não pode entrar.
 */
export async function vincularContaDeLogin(db: Db, authId: string, email: string): Promise<string | null> {
  const [vinculado] = await db.select().from(usuario).where(eq(usuario.authId, authId));
  if (vinculado) return vinculado.ativo ? vinculado.id : null;

  const [porEmail] = await db
    .select()
    .from(usuario)
    .where(and(eq(usuario.email, email.trim().toLowerCase()), isNull(usuario.authId), eq(usuario.ativo, true)));
  if (!porEmail) return null;

  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.usuario_id', ${porEmail.id}, true)`);
    await tx.update(usuario).set({ authId }).where(eq(usuario.id, porEmail.id));
  });
  return porEmail.id;
}

/**
 * Registra o aparelho usado no login.
 * `alertar` é verdadeiro quando o aparelho é novo e a pessoa já tinha outro.
 */
export async function registrarAparelho(
  db: Db,
  usuarioId: string,
  identificador: string,
  descricao: string,
): Promise<{ novo: boolean; alertar: boolean }> {
  const anteriores = await db.select({ id: dispositivo.id, identificador: dispositivo.identificador })
    .from(dispositivo)
    .where(eq(dispositivo.usuarioId, usuarioId));

  if (anteriores.some((a) => a.identificador === identificador)) {
    await db
      .update(dispositivo)
      .set({ ultimoAcesso: sql`now()` })
      .where(and(eq(dispositivo.usuarioId, usuarioId), eq(dispositivo.identificador, identificador)));
    return { novo: false, alertar: false };
  }

  await db.insert(dispositivo).values({ usuarioId, identificador, descricao: descricao.slice(0, 120) });
  return { novo: true, alertar: anteriores.length > 0 };
}

/** Aparelhos novos dos últimos 7 dias, exceto o atual. Usado no aviso do painel. */
export async function aparelhosRecentes(db: Db, usuarioId: string, identificadorAtual: string) {
  return db
    .select({ descricao: dispositivo.descricao, primeiroAcesso: dispositivo.primeiroAcesso })
    .from(dispositivo)
    .where(
      and(
        eq(dispositivo.usuarioId, usuarioId),
        ne(dispositivo.identificador, identificadorAtual),
        gt(dispositivo.primeiroAcesso, sql`now() - interval '7 days'`),
      ),
    )
    .orderBy(desc(dispositivo.primeiroAcesso));
}
