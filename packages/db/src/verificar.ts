import postgres from 'postgres';

/**
 * Confere o banco de DATABASE_URL: tabelas, RLS, auditoria imutável e contagem do seed.
 * Não mostra dados pessoais. Uso: npm run db:verificar
 */
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Defina DATABASE_URL antes de verificar.');
  process.exit(1);
}
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

const tabelas = await sql<{ tabela: string; rls: boolean }[]>`
  select c.relname as tabela, c.relrowsecurity as rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' order by 1`;
const gatilhos = await sql<{ n: number }[]>`
  select count(*)::int as n from pg_trigger where not tgisinternal and tgname like 'auditar_%'`;
const contagem = await sql<{ usuarios: number; caixas: number; contas: number; cartoes: number; clientes: number; auditoria: number }[]>`
  select (select count(*) from usuario)::int as usuarios, (select count(*) from caixa)::int as caixas,
         (select count(*) from conta)::int as contas, (select count(*) from cartao)::int as cartoes,
         (select count(*) from cliente)::int as clientes, (select count(*) from auditoria)::int as auditoria`;

let imutavel = false;
try {
  await sql.begin(async (tx) => {
    await tx`update auditoria set acao = acao where id = (select min(id) from auditoria)`;
    throw new Error('rollback');
  });
} catch (e) {
  imutavel = /imutável/.test(String((e as Error).message));
}

console.log(`Tabelas: ${tabelas.length}`);
console.log(`Sem RLS: ${tabelas.filter((t) => !t.rls).map((t) => t.tabela).join(', ') || 'nenhuma'}`);
console.log(`Gatilhos de auditoria: ${gatilhos[0]!.n}`);
console.log(`Auditoria imutável: ${imutavel ? 'sim' : 'NÃO'}`);
console.log(`Registros:`, contagem[0]);
await sql.end();
