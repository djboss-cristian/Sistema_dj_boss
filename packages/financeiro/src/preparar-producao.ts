import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { schema, type Db } from '@djboss/db';
import { prepararProducao } from './preparar';

/**
 * Prepara o banco de PRODUÇÃO (dono, caixas, categorias). Sem dados de exemplo.
 * Uso: npm run db:preparar:producao (lê apps/web/.env.producao.local: DATABASE_URL, DONO_NOME, DONO_EMAIL)
 */
const url = process.env.DATABASE_URL;
const nome = process.env.DONO_NOME ?? '';
const email = process.env.DONO_EMAIL ?? '';
if (!url) {
  console.error('Defina DATABASE_URL em apps/web/.env.producao.local.');
  process.exit(1);
}

console.log(`Banco: ${new URL(url).hostname} (usuário ${decodeURIComponent(new URL(url).username)})`);
const cliente = postgres(url, { max: 1, prepare: false });
try {
  await prepararProducao(drizzle(cliente, { schema }) as unknown as Db, { nome, email });
  console.log(`Pronto: dono ${email.trim().toLowerCase()}, caixas e categorias criados.`);
  console.log('Falta criar o login desse e-mail no Supabase (Authentication > Users > Add user > Send invitation).');
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await cliente.end();
}
