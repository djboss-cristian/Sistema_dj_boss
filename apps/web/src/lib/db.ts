import 'server-only';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { schema, type Db } from '@djboss/db';

const global = globalThis as unknown as { djbDb?: Db };

/** Conexão com o PostgreSQL do Supabase (São Paulo). Só existe no servidor. */
export function db(): Db {
  if (!global.djbDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL não configurada.');
    // prepare: false é exigido pelo pooler de transações do Supabase.
    // max_pipeline: 1 manda uma consulta por vez em cada conexão. Com o padrão (várias juntas na mesma
    // conexão, quando há mais consultas que conexões), o pooler trava e o Painel do dia não abre.
    const cliente = postgres(url, { prepare: false, max: 5, max_pipeline: 1 });
    global.djbDb = drizzle(cliente, { schema }) as unknown as Db;
  }
  return global.djbDb;
}
