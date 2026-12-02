import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import {
  aparelhosRecentes,
  carregarAcesso,
  criarUsuario,
  desligarUsuario,
  registrarAparelho,
  vincularContaDeLogin,
  type Acesso,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db
    .insert(usuario)
    .values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' })
    .returning();
  dono = await carregarAcesso(db, u!.id);
});
afterAll(() => fechar());

const AUTH_A = '11111111-1111-4111-8111-111111111111';
const AUTH_B = '22222222-2222-4222-8222-222222222222';

describe('vínculo do login com a pessoa cadastrada', () => {
  it('liga a conta de login ao cadastro pelo e-mail no primeiro acesso', async () => {
    const id = await criarUsuario(db, dono, { nome: 'Ana', email: 'ana@exemplo.test', papel: 'vendedor' });
    expect(await vincularContaDeLogin(db, AUTH_A, 'Ana@Exemplo.test')).toBe(id);
    const [u] = await db.select().from(usuario).where(eq(usuario.id, id));
    expect(u!.authId).toBe(AUTH_A);
  });

  it('nos acessos seguintes encontra pela conta de login', async () => {
    const id = await vincularContaDeLogin(db, AUTH_A, 'ana@exemplo.test');
    expect(await vincularContaDeLogin(db, AUTH_A, 'outro-email@exemplo.test')).toBe(id);
  });

  it('não liga uma segunda conta de login a um cadastro já vinculado', async () => {
    expect(await vincularContaDeLogin(db, AUTH_B, 'ana@exemplo.test')).toBeNull();
  });

  it('e-mail sem cadastro não entra', async () => {
    expect(await vincularContaDeLogin(db, AUTH_B, 'desconhecido@exemplo.test')).toBeNull();
  });

  it('pessoa desligada não entra', async () => {
    const id = await criarUsuario(db, dono, { nome: 'Saiu', email: 'saiu@exemplo.test', papel: 'producao' });
    await desligarUsuario(db, dono, id);
    expect(await vincularContaDeLogin(db, AUTH_B, 'saiu@exemplo.test')).toBeNull();
  });
});

describe('aparelhos', () => {
  it('o primeiro aparelho não gera alerta', async () => {
    const r = await registrarAparelho(db, dono.usuarioId, 'aparelho-1', 'Chrome no Windows');
    expect(r).toEqual({ novo: true, alertar: false });
  });

  it('o mesmo aparelho de novo não gera alerta', async () => {
    const r = await registrarAparelho(db, dono.usuarioId, 'aparelho-1', 'Chrome no Windows');
    expect(r).toEqual({ novo: false, alertar: false });
  });

  it('um aparelho novo gera alerta e aparece nos acessos recentes', async () => {
    const r = await registrarAparelho(db, dono.usuarioId, 'aparelho-2', 'Safari no iPhone');
    expect(r).toEqual({ novo: true, alertar: true });
    const recentes = await aparelhosRecentes(db, dono.usuarioId, 'aparelho-1');
    expect(recentes.map((a) => a.descricao)).toEqual(['Safari no iPhone']);
  });

  it('aparelho antigo não aparece como recente', async () => {
    await db.execute(
      sql`update dispositivo set primeiro_acesso = now() - interval '30 days' where identificador = 'aparelho-2'`,
    );
    expect(await aparelhosRecentes(db, dono.usuarioId, 'aparelho-1')).toEqual([]);
  });
});
