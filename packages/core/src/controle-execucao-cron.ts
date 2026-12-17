/**
 * Controle de execução dos crons agendados: /api/avisos/enviar, /api/bancos/sincronizar,
 * /api/lixeira/limpar.
 *
 * Guarda (segredo + minuto) no banco, em vez de uma Map só em memória. Assim o limite de 1
 * execução por minuto funciona mesmo em serverless com várias instâncias rodando ao mesmo tempo.
 * Retorna true quando a execução é autorizada (o registro foi gravado) e false quando já houve uma
 * execução neste minuto para o mesmo segredo (rate limit). A gravação usa um índice único no banco,
 * então duas chamadas concorrentes nunca entram ambas.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { execucaoCron } from '@djboss/db/schema';

export const INTERVALO_CRON_MS = 60_000;

function minutoAgora(): Date {
  return new Date(Date.now() - (Date.now() % INTERVALO_CRON_MS));
}

/** Confere se ainda não houve execução neste minuto para o segredo. */
export async function podeExecutarCron(db: Db, segredo: string | undefined): Promise<boolean> {
  if (!segredo) return false;
  const minuto = minutoAgora();
  const [já] = await db
    .select({ id: execucaoCron.id })
    .from(execucaoCron)
    .where(and(eq(execucaoCron.segredo, segredo), eq(execucaoCron.minuto, minuto)));
  return !já;
}

/** Tenta gravar a execução. true = foi gravado agora (primeiro); false = já havia um para este minuto. */
export async function registrarExecucaoCron(db: Db, segredo: string): Promise<boolean> {
  if (!segredo) return false;
  const minuto = minutoAgora();
  const [inserido] = await db
    .insert(execucaoCron)
    .values({ segredo, minuto })
    .onConflictDoNothing({ target: [execucaoCron.segredo, execucaoCron.minuto] })
    .returning({ id: execucaoCron.id });
  return !!inserido;
}

/** Confere e grava numa só chamada. true = a execução está autorizada agora. */
export async function executarCronSePuder(db: Db, segredo: string): Promise<boolean> {
  if (!segredo) return false;
  if (!(await podeExecutarCron(db, segredo))) return false;
  return registrarExecucaoCron(db, segredo);
}
