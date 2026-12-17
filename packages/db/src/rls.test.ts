import { afterAll, beforeAll, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { PGlite } from '@electric-sql/pglite';
import { criarBancoDeTeste } from './teste';
import type { Db } from './cliente';

let db: Db;
let pg: PGlite;
let fechar: () => Promise<void>;

beforeAll(async () => {
  ({ db, pg, fechar } = await criarBancoDeTeste());
});
afterAll(() => fechar());

/**
 * Roda como o papel "authenticated" do Supabase (o do navegador com chave pública), sem privilégios
 * de dono do banco. O dono das tabelas ignora RLS; este papel não, então aqui o RLS é provado de verdade.
 */
async function comoAuthenticated<T>(fn: () => Promise<T>): Promise<T> {
  await pg.exec(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  END $$`);
  await pg.exec('GRANT USAGE ON SCHEMA public TO authenticated');
  await pg.exec('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated');
  await pg.exec('SET ROLE authenticated');
  try {
    return await fn();
  } finally {
    await pg.exec('RESET ROLE');
  }
}

/**
 * Todo acesso a dados passa pelo servidor da aplicação. A API pública do Supabase
 * não pode ler nem gravar nenhuma tabela: RLS ligado e nenhuma política liberada.
 */
it('toda tabela do sistema tem RLS ligado', async () => {
  const r = await db.execute(sql`
    select c.relname as tabela
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  `);
  const linhas = (r as unknown as { rows: { tabela: string }[] }).rows;
  expect(linhas.map((l) => l.tabela)).toEqual([]);
});

it('sem política, o papel authenticated do Supabase não lê nem grava nenhuma tabela', async () => {
  const { usuario } = await import('./schema');
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  expect(u).toBeTruthy();
  const resultado = await comoAuthenticated(async () => ({
    usuarios: await pg.query('select id from usuario'),
    auditoria: await pg.query('select id from auditoria'),
    gravacao: await pg
      .query("insert into usuario (nome, email, papel) values ('Invasor', 'invasor@exemplo.test', 'dono')")
      .then(() => 'gravou')
      .catch((e: Error) => e.message),
  }));
  expect(resultado.usuarios.rows).toEqual([]);
  expect(resultado.auditoria.rows).toEqual([]);
  expect(resultado.gravacao).not.toBe('gravou');
});

it('tabelas de pessoas têm RLS e auditoria', async () => {
  const { grupoPessoa, funcao, pessoa } = await import('./schema');
  const [g] = await db.insert(grupoPessoa).values({ nome: 'Grupo Exemplo', ordem: 1 }).returning();
  const [f] = await db.insert(funcao).values({ nome: 'Função Exemplo' }).returning();
  const [p] = await db
    .insert(pessoa)
    .values({ nomeCompleto: 'Pessoa Exemplo', grupoId: g!.id, funcaoId: f!.id, cpf: '12345678901', whatsapp: '5511999990000' })
    .returning();
  const r = await db.execute(sql`select tabela from auditoria where registro_id in (${p!.id}, ${g!.id}, ${f!.id})`);
  const tabelas = (r as unknown as { rows: { tabela: string }[] }).rows.map((l) => l.tabela).sort();
  expect(tabelas).toEqual(['funcao', 'grupo_pessoa', 'pessoa']);
  for (const t of ['pessoa', 'grupo_pessoa', 'funcao']) {
    const rls = await db.execute(sql`select relrowsecurity from pg_class where relname = ${t}`);
    expect((rls as unknown as { rows: { relrowsecurity: boolean }[] }).rows[0]!.relrowsecurity).toBe(true);
  }
});
