import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from './schema';
import type { Db } from './cliente';

const pastaMigracoes = fileURLToPath(new URL('../migrations', import.meta.url));

/** Espera que a operação falhe e devolve a mensagem real do banco (o Drizzle a guarda em `cause`). */
export async function mensagemDeErro(operacao: PromiseLike<unknown>): Promise<string> {
  try {
    await operacao;
  } catch (e) {
    const erro = e as { message?: string; cause?: { message?: string } };
    return erro.cause?.message ?? erro.message ?? String(e);
  }
  throw new Error('A operação deveria ter falhado, mas foi concluída.');
}

/** Cria um banco PostgreSQL em memória, já com todas as migrações aplicadas. Só para testes. */
export async function criarBancoDeTeste(): Promise<{ db: Db; pg: PGlite; fechar: () => Promise<void> }> {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  await migrate(db, { migrationsFolder: pastaMigracoes });
  return { db: db as unknown as Db, pg, fechar: () => pg.close() };
}
