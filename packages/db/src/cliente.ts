import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

/** Banco usado por todos os pacotes. Funciona com PGlite (testes) e postgres-js (servidor). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
