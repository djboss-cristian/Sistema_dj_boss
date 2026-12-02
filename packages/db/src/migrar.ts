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
await migrate(drizzle(cliente), { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
await cliente.end();
console.log('Migrações aplicadas.');
