import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { caixa, cartao, categoria, cliente, conta, evento, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { prepararProducao } from './preparar';
import { lerConfiguracao } from './configuracao';

let db: Db;
let fechar: () => Promise<void>;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
});
afterAll(() => fechar());

describe('preparo do banco de produção', () => {
  it('cria o dono, os três caixas e as categorias padrão, sem nenhum dado de exemplo', async () => {
    await prepararProducao(db, { nome: 'Dono Exemplo', email: ' Dono@Exemplo.test ', hoje: '2027-01-10' });

    const usuarios = await db.select().from(usuario);
    expect(usuarios).toHaveLength(1);
    expect(usuarios[0]).toMatchObject({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono', ativo: true });

    const tipos = (await db.select().from(caixa)).map((c) => c.tipo).sort();
    expect(tipos).toEqual(['operacional_pj', 'pessoal_pf', 'reserva']);
    expect((await db.select().from(categoria)).length).toBeGreaterThan(0);

    expect(await db.select().from(conta)).toHaveLength(0);
    expect(await db.select().from(cartao)).toHaveLength(0);
    expect(await db.select().from(cliente)).toHaveLength(0);
    expect(await db.select().from(evento)).toHaveLength(0);
    expect(await lerConfiguracao(db, 'nome_documentos')).toBe('Dono Exemplo');
  });

  it('rodar de novo não duplica nada', async () => {
    const antes = { caixas: (await db.select().from(caixa)).length, categorias: (await db.select().from(categoria)).length };
    await prepararProducao(db, { nome: 'Dono Exemplo', email: 'dono@exemplo.test', hoje: '2027-01-11' });
    expect(await db.select().from(usuario)).toHaveLength(1);
    expect((await db.select().from(caixa)).length).toBe(antes.caixas);
    expect((await db.select().from(categoria)).length).toBe(antes.categorias);
    expect(await lerConfiguracao(db, 'nome_documentos')).toBe('Dono Exemplo');
  });

  it('recusa se o banco já tem outra pessoa cadastrada (não é um banco novo)', async () => {
    expect(await mensagemDeErro(prepararProducao(db, { nome: 'Outro', email: 'outro@exemplo.test' }))).toMatch(/já tem usuários/i);
  });

  it('recusa e-mail inválido e nome vazio', async () => {
    const { db: vazio, fechar: f } = await criarBancoDeTeste();
    expect(await mensagemDeErro(prepararProducao(vazio, { nome: 'Dono', email: 'sem-arroba' }))).toMatch(/e-mail/i);
    expect(await mensagemDeErro(prepararProducao(vazio, { nome: '  ', email: 'dono@exemplo.test' }))).toMatch(/nome/i);
    await f();
  });
});
