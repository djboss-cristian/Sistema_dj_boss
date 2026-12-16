import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { cliente, linkDatasLivres, negociacao, usuario } from '@djboss/db/schema';
import { criarEvento } from '@djboss/eventos';
import { criarCaixasPadrao } from '@djboss/financeiro';
import type { Db } from '@djboss/db';
import { carregarAcesso, type Acesso } from '@djboss/core';
import { criarLinkDatasLivres, datasLivresPorToken, desativarLinkDatasLivres, PedidoInvalido, pedirData } from './datas-livres';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@datas.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  await criarCaixasPadrao(db, dono);
});
afterAll(() => fechar());

const MES = '2030-07';

describe('link público de datas livres', () => {
  it('cria link para 1 a 12 meses e recusa lista vazia ou formato errado', async () => {
    await expect(criarLinkDatasLivres(db, dono, [], '2030-08-31')).rejects.toThrow(PedidoInvalido);
    await expect(criarLinkDatasLivres(db, dono, ['julho'], '2030-08-31')).rejects.toThrow(PedidoInvalido);
    const token = await criarLinkDatasLivres(db, dono, [MES], '2030-08-31');
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('lista todos os dias do mês como livres e remove os que têm show verde/amarelo', async () => {
    const token = await criarLinkDatasLivres(db, dono, [MES], '2030-08-31');
    const antes = await datasLivresPorToken(db, token, '2030-07-01');
    expect(antes!.datas).toHaveLength(31);

    const show = { cidade: 'Curitiba', contratante: 'Casa Exemplo', cacheCentavos: 500000 };
    await criarEvento(db, dono, { ...show, nome: 'Show Verde', data: '2030-07-10', status: 'verde' });
    await criarEvento(db, dono, { ...show, nome: 'Reserva', data: '2030-07-11', status: 'amarelo', prazoReserva: '2030-07-01' });
    const depois = await datasLivresPorToken(db, token, '2030-07-01');
    expect(depois!.datas).not.toContain('2030-07-10');
    expect(depois!.datas).not.toContain('2030-07-11');
    expect(depois!.datas).toContain('2030-07-12');
  });

  it('token inválido, expirado ou desativado devolve null', async () => {
    expect(await datasLivresPorToken(db, 'a'.repeat(64), '2030-07-01')).toBeNull();
    const vencido = await criarLinkDatasLivres(db, dono, [MES], '2030-07-02');
    expect(await datasLivresPorToken(db, vencido, '2030-07-30')).toBeNull();    const ativo = await criarLinkDatasLivres(db, dono, [MES], '2030-08-31');
    const [linha] = await db.select({ id: linkDatasLivres.id }).from(linkDatasLivres).where(eq(linkDatasLivres.token, ativo));
    await desativarLinkDatasLivres(db, dono, linha!.id);
    expect(await datasLivresPorToken(db, ativo, '2030-07-01')).toBeNull();
  });

  it('pedir data cria lead com a data e recusa data ocupada', async () => {
    const token = await criarLinkDatasLivres(db, dono, [MES], '2030-08-31');
    await expect(
      pedirData(db, token, { nome: 'Casa Exemplo', whatsapp: '5541999990000', cidade: 'Curitiba', dataDesejada: '2030-07-10' }),
    ).rejects.toThrow(PedidoInvalido);

    await pedirData(db, token, { nome: 'Casa Exemplo', whatsapp: '5541999990000', cidade: 'Curitiba', tipoEvento: 'Rodeio', dataDesejada: '2030-07-20' });
    const [n] = await db.select().from(negociacao).where(eq(negociacao.dataDesejada, '2030-07-20'));
    expect(n!.titulo).toBe('Rodeio em Curitiba');
    expect(n!.etapa).toBe('lead');
    const [c] = await db.select().from(cliente).where(eq(cliente.id, n!.clienteId));
    expect(c!.cadastroIncompleto).toBe(true);
    expect(c!.carteiraVendedorId).toBe(dono.usuarioId);
  });
});
