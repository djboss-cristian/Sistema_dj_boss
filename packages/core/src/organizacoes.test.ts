import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { membroOrganizacao, organizacao } from '@djboss/db/schema';
import { criarBancoDeTeste } from '@djboss/db/teste';
import type { Db } from '@djboss/db';
import { carregarAcesso } from './acesso';
import { associarMembro, criarOrganizacao, desligarMembro, listarOrganizacoes, organizacoesDaPessoa } from './organizacoes';
import { and, eq } from 'drizzle-orm';

let db: Db;
let fechar: () => Promise<void>;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
});
afterAll(() => fechar());

describe('organizações e participações', () => {
  it('a migração cria a organização DJ BOSS', async () => {
    const orgs = await db.select().from(organizacao);
    expect(orgs.map((o) => o.nome)).toEqual(['DJ BOSS']);
  });

  it('só o administrador cria organização e associa membros; a participação pode ser desligada', async () => {
    const { usuario } = await import('@djboss/db/schema');
    const [d] = await db.insert(usuario).values({ nome: 'Dono', email: 'dono-org@exemplo.test', papel: 'dono' }).returning();
    const dono = await carregarAcesso(db, d!.id);
    const orgId = await criarOrganizacao(db, dono, 'DJ BOSS');
    const org2 = await criarOrganizacao(db, dono, 'Artista Exemplo');
    const nomes = (await listarOrganizacoes(db, dono)).map((o) => o.nome);
    expect(nomes).toEqual(expect.arrayContaining(['Artista Exemplo', 'DJ BOSS']));

    const [v] = await db.insert(usuario).values({ nome: 'Vendedora', email: 'vend-org@exemplo.test', papel: 'vendedor' }).returning();
    await associarMembro(db, dono, { organizacaoId: orgId, usuarioId: v!.id, papel: 'vendedor' });
    await associarMembro(db, dono, { organizacaoId: org2, usuarioId: v!.id, papel: 'producao' });
    // A mesma pessoa tem papéis diferentes em organizações diferentes.
    const participacoes = await organizacoesDaPessoa(db, v!.id);
    expect(participacoes).toHaveLength(2);
    expect(participacoes.find((p) => p.organizacaoId === org2)?.papel).toBe('producao');

    await desligarMembro(db, dono, org2, v!.id);
    expect(await organizacoesDaPessoa(db, v!.id)).toHaveLength(1);
    // Histórico preservado: a linha continua no banco, só inativa.
    const [linha] = await db
      .select()
      .from(membroOrganizacao)
      .where(and(eq(membroOrganizacao.organizacaoId, org2), eq(membroOrganizacao.usuarioId, v!.id)));
    expect(linha?.ativo).toBe(false);
    expect(linha?.saiuEm).not.toBeNull();
  });

  it('não administrador não cria organização', async () => {
    const { usuario } = await import('@djboss/db/schema');
    const [f] = await db.insert(usuario).values({ nome: 'Fin', email: 'fin-org@exemplo.test', papel: 'financeiro' }).returning();
    const fin = await carregarAcesso(db, f!.id);
    await expect(criarOrganizacao(db, fin, 'Outra')).rejects.toThrow();
  });

  it('reassociar quem saiu religa a participação sem duplicar', async () => {
    const { usuario } = await import('@djboss/db/schema');
    const [d] = await db.insert(usuario).values({ nome: 'Dono 2', email: 'dono2-org@exemplo.test', papel: 'dono' }).returning();
    const dono = await carregarAcesso(db, d!.id);
    const orgId = await criarOrganizacao(db, dono, 'Org Religa');
    const [p] = await db.insert(usuario).values({ nome: 'P', email: 'p-org@exemplo.test', papel: 'producao' }).returning();
    await associarMembro(db, dono, { organizacaoId: orgId, usuarioId: p!.id, papel: 'producao' });
    await desligarMembro(db, dono, orgId, p!.id);
    await associarMembro(db, dono, { organizacaoId: orgId, usuarioId: p!.id, papel: 'financeiro' });
    const r = await organizacoesDaPessoa(db, p!.id);
    expect(r).toHaveLength(1);
    expect(r[0]!.papel).toBe('financeiro');
  });
});
