import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { membroOrganizacao, organizacao, usuario } from '@djboss/db/schema';
import { eq, and } from 'drizzle-orm';
import { criarBancoDeTeste } from '@djboss/db/teste';
import type { Db } from '@djboss/db';
import { carregarAcesso } from './acesso';
import { associarMembro, desligarMembro } from './organizacoes';

let db: Db;
let fechar: () => Promise<void>;
beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
});
afterAll(() => fechar());

describe('acesso por organização', () => {
  it('o papel da participação vale para a organização; sem ela, cai no papel do usuário', async () => {
    const [d] = await db.insert(usuario).values({ nome: 'Dono', email: 'd-org-acesso@exemplo.test', papel: 'dono' }).returning();
    const dono = await carregarAcesso(db, d!.id);
    const [org] = await db.insert(organizacao).values({ nome: 'Org A' }).returning();
    const [orgB] = await db.insert(organizacao).values({ nome: 'Org B' }).returning();

    // Vendedor por padrão no usuário...
    const [v] = await db.insert(usuario).values({ nome: 'Pessoa', email: 'p-org-acesso@exemplo.test', papel: 'vendedor' }).returning();
    // ...mas dono da Org A (participação).
    await associarMembro(db, dono, { organizacaoId: org!.id, usuarioId: v!.id, papel: 'dono' });

    const naOrgA = await carregarAcesso(db, v!.id, org!.id);
    expect(naOrgA.papel).toBe('dono');
    expect(naOrgA.niveis.financeiro).toBe('editar');
    // Na Org B (sem participação) e sem organização, vale o papel do usuário.
    expect((await carregarAcesso(db, v!.id, orgB!.id)).papel).toBe('vendedor');
    expect((await carregarAcesso(db, v!.id)).papel).toBe('vendedor');
  });

  it('participação desligada deixa de valer', async () => {
    const [d] = await db.insert(usuario).values({ nome: 'Dono 2', email: 'd2-org-acesso@exemplo.test', papel: 'dono' }).returning();
    const dono = await carregarAcesso(db, d!.id);
    const [org] = await db.insert(organizacao).values({ nome: 'Org C' }).returning();
    const [p] = await db.insert(usuario).values({ nome: 'Prod', email: 'prod-org-acesso@exemplo.test', papel: 'producao' }).returning();
    await associarMembro(db, dono, { organizacaoId: org!.id, usuarioId: p!.id, papel: 'dono' });
    expect((await carregarAcesso(db, p!.id, org!.id)).papel).toBe('dono');
    await desligarMembro(db, dono, org!.id, p!.id);
    expect((await carregarAcesso(db, p!.id, org!.id)).papel).toBe('producao');
    const [linha] = await db.select().from(membroOrganizacao).where(and(eq(membroOrganizacao.organizacaoId, org!.id), eq(membroOrganizacao.usuarioId, p!.id)));
    expect(linha?.ativo).toBe(false);
  });

  it('usuário inativo continua sem acesso, mesmo com participação', async () => {
    const [d] = await db.insert(usuario).values({ nome: 'Dono 3', email: 'd3-org-acesso@exemplo.test', papel: 'dono' }).returning();
    const dono = await carregarAcesso(db, d!.id);
    const [org] = await db.insert(organizacao).values({ nome: 'Org D' }).returning();
    const [x] = await db.insert(usuario).values({ nome: 'X', email: 'x-org-acesso@exemplo.test', papel: 'financeiro', ativo: false }).returning();
    await associarMembro(db, dono, { organizacaoId: org!.id, usuarioId: x!.id, papel: 'dono' });
    const a = await carregarAcesso(db, x!.id, org!.id);
    expect(a.ativo).toBe(false);
    expect(Object.values(a.niveis).every((n) => n === 'nenhum')).toBe(true);
  });
});
