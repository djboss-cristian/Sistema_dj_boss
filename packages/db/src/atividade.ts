import postgres from 'postgres';

/** Diagnóstico: consultas ativas no banco (sem dados sensíveis). Uso: tsx src/atividade.ts */
const url = new URL(process.env.DATABASE_URL!);
console.log(`Porta: ${url.port} (6543 = pooler de transação, 5432 = sessão/direto)`);
const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
const linhas = await sql`
  select pid, state, wait_event_type, wait_event, now() - query_start as duracao, left(query, 120) as consulta
  from pg_stat_activity
  where datname = current_database() and pid <> pg_backend_pid() and state <> 'idle'
  order by query_start`;
console.table(linhas.map((l) => ({ ...l, duracao: String(l.duracao) })));
await sql.end();
