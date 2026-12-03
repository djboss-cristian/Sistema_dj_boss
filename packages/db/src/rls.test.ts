import { afterAll, beforeAll, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { criarBancoDeTeste } from './teste';
import type { Db } from './cliente';

let db: Db;
let fechar: () => Promise<void>;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
});
afterAll(() => fechar());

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
