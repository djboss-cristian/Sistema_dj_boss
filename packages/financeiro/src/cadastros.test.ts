import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { cartao, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { AcessoNegado, carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import {
  criarCaixasPadrao,
  criarCartao,
  criarConta,
  desativarCaixa,
  listarCaixas,
  listarCartoes,
  listarContas,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let financeiro: Acesso;
let vendedor: Acesso;
let soLeitura: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db
    .insert(usuario)
    .values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' })
    .returning();
  dono = await carregarAcesso(db, u!.id);
  financeiro = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Fin', email: 'fin@exemplo.test', papel: 'financeiro' }));
  vendedor = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Vend', email: 'vend@exemplo.test', papel: 'vendedor' }));
  // Vendedor nunca pode ter Financeiro; o leitor parte do papel produção sem os módulos dela.
  const idLeitura = await criarUsuario(db, dono, { nome: 'Leitor', email: 'leitor@exemplo.test', papel: 'producao' });
  await definirPermissao(db, dono, idLeitura, 'eventos', 'nenhum');
  await definirPermissao(db, dono, idLeitura, 'producao', 'nenhum');
  await definirPermissao(db, dono, idLeitura, 'financeiro', 'ver');
  soLeitura = await carregarAcesso(db, idLeitura);
  await criarCaixasPadrao(db, dono);
});
afterAll(() => fechar());

describe('caixas', () => {
  it('cria os três caixas padrão uma única vez', async () => {
    await criarCaixasPadrao(db, dono);
    const caixas = await listarCaixas(db, financeiro);
    expect(caixas.map((c) => c.tipo).sort()).toEqual(['operacional_pj', 'pessoal_pf', 'reserva']);
    expect(caixas.map((c) => c.nome).sort()).toEqual(['Operacional PJ', 'Pessoal PF', 'Reserva empresarial']);
  });

  it('financeiro é invisível no servidor para quem não tem permissão', async () => {
    await expect(listarCaixas(db, vendedor)).rejects.toThrow(AcessoNegado);
    await expect(listarContas(db, vendedor)).rejects.toThrow(AcessoNegado);
    await expect(listarCartoes(db, vendedor)).rejects.toThrow(AcessoNegado);
  });

  it('quem só vê o financeiro não cadastra', async () => {
    const [c] = await listarCaixas(db, soLeitura);
    await expect(
      criarConta(db, soLeitura, { caixaId: c!.id, banco: 'Banco Exemplo', apelido: 'Conta PJ', ultimosDigitos: '1234' }),
    ).rejects.toThrow(AcessoNegado);
  });

  it('caixa desativado sai da lista, mas continua no banco', async () => {
    const extra = await criarCaixasPadrao(db, dono).then(() => listarCaixas(db, dono));
    const reserva = extra.find((c) => c.tipo === 'reserva')!;
    await desativarCaixa(db, dono, reserva.id);
    expect((await listarCaixas(db, dono)).map((c) => c.id)).not.toContain(reserva.id);
    expect((await listarCaixas(db, dono, { incluirInativos: true })).map((c) => c.id)).toContain(reserva.id);
  });
});

describe('contas e cartões guardam só os últimos dígitos', () => {
  it('cadastra cartão com os 4 últimos dígitos', async () => {
    const pj = (await listarCaixas(db, financeiro)).find((c) => c.tipo === 'operacional_pj')!;
    await criarCartao(db, financeiro, {
      caixaId: pj.id,
      apelido: 'Cartão PJ',
      bandeira: 'Exemplo',
      ultimosDigitos: '4321',
      diaFechamento: 3,
      diaVencimento: 10,
    });
    const cartoes = await listarCartoes(db, financeiro);
    expect(cartoes).toHaveLength(1);
    expect(cartoes[0]).toMatchObject({ caixaId: pj.id, ultimosDigitos: '4321' });
  });

  it('recusa o número completo do cartão e não grava nada', async () => {
    const pj = (await listarCaixas(db, financeiro)).find((c) => c.tipo === 'operacional_pj')!;
    const antes = await db.select().from(cartao);
    await expect(
      criarCartao(db, financeiro, {
        caixaId: pj.id,
        apelido: 'Errado',
        bandeira: 'Exemplo',
        ultimosDigitos: '4111 1111 1111 1111',
        diaFechamento: 3,
        diaVencimento: 10,
      }),
    ).rejects.toThrow(/4 últimos dígitos/);
    expect(await db.select().from(cartao)).toHaveLength(antes.length);
  });

  it('recusa dia de vencimento inválido', async () => {
    const pf = (await listarCaixas(db, financeiro)).find((c) => c.tipo === 'pessoal_pf')!;
    await expect(
      criarCartao(db, financeiro, {
        caixaId: pf.id,
        apelido: 'Cartão PF',
        bandeira: 'Exemplo',
        ultimosDigitos: '9876',
        diaFechamento: 3,
        diaVencimento: 32,
      }),
    ).rejects.toThrow(/dia/i);
  });

  it('cadastra conta com os 4 últimos dígitos e recusa número completo', async () => {
    const pf = (await listarCaixas(db, financeiro)).find((c) => c.tipo === 'pessoal_pf')!;
    await criarConta(db, financeiro, { caixaId: pf.id, banco: 'Banco Exemplo', apelido: 'Conta PF', ultimosDigitos: '0099' });
    await expect(
      criarConta(db, financeiro, { caixaId: pf.id, banco: 'Banco Exemplo', apelido: 'X', ultimosDigitos: '12345-6' }),
    ).rejects.toThrow(/4 últimos dígitos/);
    expect((await listarContas(db, financeiro)).map((c) => c.ultimosDigitos)).toEqual(['0099']);
  });
});
