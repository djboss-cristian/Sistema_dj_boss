import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { PDFDocument } from 'pdf-lib';
import { evento } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { adicionarEquipe, criarEvento } from '@djboss/eventos';
import { montarCenario, SHOW_VERDE } from '../../eventos/src/teste-apoio';
import { adicionarContato, salvarSecao } from './ficha';
import { gerarLinkRoteiro, linkAtivoRoteiro, montarRoteiro, pdfRoteiro, revogarLinkRoteiro, roteiroPorToken } from './roteiro';

// Dados fictícios.
let c: Awaited<ReturnType<typeof montarCenario>>;
let show: string;

beforeAll(async () => {
  c = await montarCenario();
  show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, local: 'Arena Exemplo', vendedorId: c.vendedor.usuarioId });
  await adicionarEquipe(c.db, c.dono, show, { usuarioId: c.producao.usuarioId, funcao: 'Produção' });
  await adicionarEquipe(c.db, c.dono, show, { nome: 'Roadie Exemplo', funcao: 'Roadie' });
  await salvarSecao(c.db, c.producao, show, 'apresentacao', {
    campos: { endereco: { valor: 'Rua Exemplo, 10, Cidade Exemplo' }, passagem_som: { valor: '17:00, no palco principal' } },
  });
  await salvarSecao(c.db, c.producao, show, 'hospedagem', {
    campos: { hotel: { valor: 'Hotel Exemplo' }, endereco: { valor: 'Av. Exemplo, 20' }, telefone: { valor: '11999990000' } },
  });
  await salvarSecao(c.db, c.producao, show, 'transporte', {
    campos: {
      tipo: { valor: 'aereo' },
      voos: { valor: [{ nome: 'Fulano Exemplo', origem: 'GRU', voo: 'AZ 1234 07:30', codigo: 'ABC123', cartao: '' }] },
    },
  });
  await adicionarContato(c.db, c.producao, show, 'contatos', { funcao: 'Promoter', nome: 'Promoter Exemplo', telefone: '11988887777' });
});
afterAll(() => c.fechar());

describe('roteiro do dia', () => {
  it('monta o roteiro sem nenhum valor', async () => {
    const r = await montarRoteiro(c.db, show);
    expect(r.show).toMatchObject({ nome: 'Rodeio Exemplo', data: '2027-03-06', local: 'Arena Exemplo', endereco: 'Rua Exemplo, 10, Cidade Exemplo', cidade: 'Cidade Exemplo' });
    expect(r.passagemSom).toBe('17:00, no palco principal');
    expect(r.hotel).toMatchObject({ nome: 'Hotel Exemplo', endereco: 'Av. Exemplo, 20' });
    expect(r.voos).toEqual([{ nome: 'Fulano Exemplo', voo: 'AZ 1234 07:30', codigo: 'ABC123' }]);
    expect(r.contatoContratante).toMatchObject({ nome: 'Promoter Exemplo' });
    expect(r.equipe.map((e) => e.nome)).toContain('Roadie Exemplo');
    const json = JSON.stringify(r).toLowerCase();
    for (const proibido of ['1.000.000', '10.000', 'cachê', 'cache', '1000000']) expect(json).not.toContain(proibido);
  });

  it('sem ficha e sem cliente, não há contato, hotel nem voos', async () => {
    const outro = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Sem ficha', data: '2027-04-10' });
    const r = await montarRoteiro(c.db, outro);
    expect(r.contatoContratante).toBeNull();
    expect(r.hotel).toBeNull();
    expect(r.voos).toEqual([]);
  });

  it('o PDF tem 1 página, mesmo com muita coisa', async () => {
    const r = await montarRoteiro(c.db, show);
    const um = await PDFDocument.load(await pdfRoteiro(r));
    expect(um.getPageCount()).toBe(1);
    const enorme = {
      ...r,
      equipe: Array.from({ length: 200 }, (_, i) => ({ nome: `Pessoa ${i}`, funcao: 'Roadie' })),
      voos: Array.from({ length: 200 }, (_, i) => ({ nome: `Voo ${i}`, voo: 'AZ 1', codigo: null })),
    };
    expect((await PDFDocument.load(await pdfRoteiro(enorme))).getPageCount()).toBe(1);
  });

  it('gerar e revogar exigem a permissão de editar a ficha', async () => {
    await expect(gerarLinkRoteiro(c.db, c.vendedor, show)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(revogarLinkRoteiro(c.db, c.vendedor, show)).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('link válido entrega o roteiro; token inválido, revogado, vencido ou substituído dá null', async () => {
    expect(await roteiroPorToken(c.db, 'abc')).toBeNull();
    const a = await gerarLinkRoteiro(c.db, c.producao, show);
    expect(a.token).toMatch(/^[0-9a-f]{64}$/);
    expect((await roteiroPorToken(c.db, a.token))?.show.nome).toBe('Rodeio Exemplo');
    // Vencido: 8 dias depois do show.
    expect(await roteiroPorToken(c.db, a.token, new Date('2027-03-14T12:00:00Z'))).toBeNull();
    // Substituído.
    const b = await gerarLinkRoteiro(c.db, c.producao, show);
    expect(b.token).not.toBe(a.token);
    expect(await roteiroPorToken(c.db, a.token)).toBeNull();
    expect(await roteiroPorToken(c.db, b.token)).not.toBeNull();
    expect((await linkAtivoRoteiro(c.db, c.producao, show))?.token).toBe(b.token);
    // Revogado.
    await revogarLinkRoteiro(c.db, c.producao, show);
    expect(await roteiroPorToken(c.db, b.token)).toBeNull();
    expect(await linkAtivoRoteiro(c.db, c.producao, show)).toBeNull();
  });

  it('show apagado derruba o link', async () => {
    const x = await gerarLinkRoteiro(c.db, c.producao, show);
    expect(await roteiroPorToken(c.db, x.token)).not.toBeNull();
    await c.db.update(evento).set({ apagadoEm: new Date() }).where(eq(evento.id, show));
    expect(await roteiroPorToken(c.db, x.token)).toBeNull();
  });
});
