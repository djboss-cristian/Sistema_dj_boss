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
