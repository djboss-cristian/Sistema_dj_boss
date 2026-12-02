import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from './teste';
import { auditoria, caixa, usuario } from './schema';
import type { Db } from './cliente';

let db: Db;
let fechar: () => Promise<void>;
let donoId: string;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [dono] = await db
    .insert(usuario)
    .values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' })
    .returning();
  donoId = dono!.id;
});
afterAll(() => fechar());

/** Executa como um usuário: o banco grava esse id na auditoria. */
async function comoUsuario<T>(id: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.usuario_id', ${id}, true)`);
    return fn(tx as unknown as Db);
  });
}

describe('auditoria', () => {
  it('registra quem criou, quando e o quê', async () => {
    const criado = await comoUsuario(donoId, async (tx) => {
      const [c] = await tx.insert(caixa).values({ nome: 'Operacional PJ', tipo: 'operacional_pj' }).returning();
      return c!;
    });

    const registros = await db.select().from(auditoria).where(eq(auditoria.registroId, criado.id));
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({ tabela: 'caixa', acao: 'INSERT', usuarioId: donoId });
    expect(registros[0]!.depois).toMatchObject({ nome: 'Operacional PJ' });
  });

  it('registra o valor antes e depois de uma alteração', async () => {
    const id = await comoUsuario(donoId, async (tx) => {
      const [c] = await tx.insert(caixa).values({ nome: 'Pessoal', tipo: 'pessoal_pf' }).returning();
      await tx.update(caixa).set({ nome: 'Pessoal PF' }).where(eq(caixa.id, c!.id));
      return c!.id;
    });

    const [alteracao] = await db
      .select()
      .from(auditoria)
      .where(sql`${auditoria.registroId} = ${id} and ${auditoria.acao} = 'UPDATE'`);
    expect(alteracao!.antes).toMatchObject({ nome: 'Pessoal' });
    expect(alteracao!.depois).toMatchObject({ nome: 'Pessoal PF' });
  });

  it('não permite alterar um registro de auditoria', async () => {
    expect(await mensagemDeErro(db.execute(sql`update auditoria set acao = 'X'`))).toMatch(/imutável/);
  });

  it('não permite apagar um registro de auditoria', async () => {
    expect(await mensagemDeErro(db.execute(sql`delete from auditoria`))).toMatch(/imutável/);
  });

  it('não permite esvaziar a auditoria', async () => {
    expect(await mensagemDeErro(db.execute(sql`truncate auditoria`))).toMatch(/imutável/);
  });
});

describe('financeiro sem exclusão física', () => {
  it('não permite apagar um caixa', async () => {
    const [c] = await db.insert(caixa).values({ nome: 'Reserva', tipo: 'reserva' }).returning();
    expect(await mensagemDeErro(db.delete(caixa).where(eq(caixa.id, c!.id)))).toMatch(/não pode ser excluído/);
  });
});
