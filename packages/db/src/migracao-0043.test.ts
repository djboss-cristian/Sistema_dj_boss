import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from './teste';
import { acertoShow, categoria, evento, linkDatasLivres, regraCategoria, usuario } from './schema';
import type { Db } from './cliente';

let db: Db;
let fechar: () => Promise<void>;
let donoId: string;
let categoriaId: string;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  donoId = u!.id;
  const [c] = await db.insert(categoria).values({ nome: 'Combustível', tipo: 'despesa' }).returning();
  categoriaId = c!.id;
});
afterAll(() => fechar());

describe('migração 0043 (Bloco C)', () => {
  it('cria as 8 tabelas novas', async () => {
    const nomes = ['regra_categoria', 'modelo_relatorio', 'acerto_show', 'roteiro_link', 'agenda_link', 'modelo_mensagem', 'mensagem_enviada', 'link_datas_livres'];
    const r = await db.execute(sql`select tablename from pg_tables where schemaname = 'public' and tablename in (${sql.join(nomes.map((n) => sql`${n}`), sql`, `)})`);
    const linhas = (r as unknown as { rows: { tablename: string }[] }).rows;
    expect(linhas.map((x) => x.tablename).sort()).toEqual([...nomes].sort());
  });

  it('negociacao ganha as colunas da próxima atividade', async () => {
    const r = await db.execute(sql`select column_name from information_schema.columns where table_name = 'negociacao' and column_name in ('proxima_atividade', 'proxima_atividade_em')`);
    expect((r as unknown as { rows: unknown[] }).rows).toHaveLength(2);
  });

  it('regra_categoria não aceita o mesmo texto com outra caixa no mesmo escopo', async () => {
    await db.insert(regraCategoria).values({ escopo: 'pj', texto: 'ipiranga', categoriaId, criadoPor: donoId });
    const msg = await mensagemDeErro(db.insert(regraCategoria).values({ escopo: 'pj', texto: 'IPIRANGA', categoriaId, criadoPor: donoId }));
    expect(msg).toMatch(/regra_categoria/);
    await db.insert(regraCategoria).values({ escopo: 'pf', texto: 'IPIRANGA', categoriaId, criadoPor: donoId });
  });

  it('acerto_show recusa valor negativo', async () => {
    const [e] = await db.insert(evento).values({ nome: 'Show exemplo', data: '2027-01-10', cidade: 'Cidade exemplo', status: 'verde', cacheCentavos: 100000, criadoPor: donoId }).returning();
    const msg = await mensagemDeErro(db.insert(acertoShow).values({ eventoId: e!.id, extrasCentavos: -1, registradoPor: donoId }));
    expect(msg).toMatch(/acerto_show/);
  });

  it('link_datas_livres recusa lista de meses vazia', async () => {
    const msg = await mensagemDeErro(
      db.insert(linkDatasLivres).values({ token: 'a'.repeat(64), meses: [], expiraEm: new Date(), criadoPor: donoId }),
    );
    expect(msg).toMatch(/link_datas_livres/);
  });
});
