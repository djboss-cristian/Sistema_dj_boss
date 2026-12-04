import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

/** Aplica as migrações versionadas no banco de DATABASE_URL. Uso: npm run db:migrate */
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Defina DATABASE_URL no arquivo .env antes de migrar.');
  process.exit(1);
}

const cliente = postgres(url, { max: 1, prepare: false });
// O migrador aplica todas as migrações pendentes numa transação só, e o Postgres não deixa usar um valor de enum
// criado na mesma transação. Por isso o valor novo é gravado antes, fora dela (0027 usa IF NOT EXISTS e vira no-op).
// Em banco novo o tipo ainda não existe e tudo roda junto, o que o Postgres permite.
await cliente.unsafe(`DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'modulo') THEN
    ALTER TYPE "public"."modulo" ADD VALUE IF NOT EXISTS 'relatorios_financeiros';
  END IF;
END $$`);
await migrate(drizzle(cliente), { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
await cliente.end();
console.log('Migrações aplicadas.');
