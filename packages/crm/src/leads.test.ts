import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { cliente, clienteContato, negociacao, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { carregarAcesso, criarUsuario, type Acesso } from '@djboss/core';
import { adicionarContato, criarCliente } from './clientes';
import { chaveDeEnvio, receberLead } from './leads';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;

const LEAD = { nome: 'Fulana Exemplo', cidade: 'Maringá', uf: 'PR', dataDesejada: '2027-06-12', tipoEvento: 'Formatura', whatsapp: '(44) 99999-0001' };
const agora = new Date('2027-03-01T15:00:00Z');

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
});
afterAll(() => fechar());

describe('formulário público de lead', () => {
  it('cria cliente (cadastro incompleto) na carteira do dono e a negociação como lead de origem "formulário"', async () => {
    await receberLead(db, LEAD, { chave: 'ip-a', agora });
    const [c] = await db.select().from(cliente).where(eq(cliente.nome, 'Fulana Exemplo'));
    expect(c).toMatchObject({ carteiraVendedorId: dono.usuarioId, cadastroIncompleto: true, cidade: 'Maringá', uf: 'PR' });
    const [ct] = await db.select().from(clienteContato).where(eq(clienteContato.clienteId, c!.id));
    expect(ct).toMatchObject({ whatsapp: '5544999990001', responsavel: 'Fulana Exemplo' });
    const [n] = await db.select().from(negociacao).where(eq(negociacao.clienteId, c!.id));
    expect(n).toMatchObject({ etapa: 'lead', origem: 'formulario', dataDesejada: '2027-06-12', tipoEvento: 'Formatura', titulo: 'Formatura em Maringá' });
  });

  it('WhatsApp já cadastrado: a negociação entra no cliente que já existe (na carteira de quem cadastrou)', async () => {
    const id = await criarCliente(db, ana, { nome: 'Casa Exemplo da Ana' });
    await adicionarContato(db, ana, id, { whatsapp: '(41) 99999-0077' });
    await receberLead(db, { ...LEAD, nome: 'Outro nome', whatsapp: '41999990077' }, { chave: 'ip-b', agora });
    expect(await db.select().from(cliente).where(eq(cliente.nome, 'Outro nome'))).toHaveLength(0);
    expect(await db.select().from(negociacao).where(eq(negociacao.clienteId, id))).toHaveLength(1);
  });

  it('campo isca preenchido (robô): responde normal e não grava nada', async () => {
    const antes = (await db.select().from(negociacao)).length;
    await receberLead(db, { ...LEAD, whatsapp: '(44) 99999-0002', site: 'http://spam.example' }, { chave: 'ip-c', agora });
    expect((await db.select().from(negociacao)).length).toBe(antes);
  });

  it('limite por origem: o 6º envio na mesma hora é recusado', async () => {
    for (let i = 0; i < 5; i++) await receberLead(db, { ...LEAD, whatsapp: `(44) 99999-01${10 + i}` }, { chave: 'ip-d', agora });
    expect(await mensagemDeErro(receberLead(db, { ...LEAD, whatsapp: '(44) 99999-0199' }, { chave: 'ip-d', agora }))).toMatch(/muitos envios/i);
    await receberLead(db, { ...LEAD, whatsapp: '(44) 99999-0198' }, { chave: 'ip-d', agora: new Date('2027-03-01T16:30:00Z') });
  });

  it('valida nome, cidade e WhatsApp com mensagem simples', async () => {
    expect(await mensagemDeErro(receberLead(db, { ...LEAD, nome: '' }, { chave: 'ip-e', agora }))).toMatch(/nome/i);
    expect(await mensagemDeErro(receberLead(db, { ...LEAD, whatsapp: '123' }, { chave: 'ip-e', agora }))).toMatch(/telefone inválido/i);
    expect(await mensagemDeErro(receberLead(db, { ...LEAD, dataDesejada: '2020-01-01' }, { chave: 'ip-e', agora }))).toMatch(/data/i);
  });

  it('a chave de envio não guarda o IP: resumo que muda a cada dia', () => {
    const k = chaveDeEnvio('203.0.113.7', '2027-03-01');
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain('203');
    expect(chaveDeEnvio('203.0.113.7', '2027-03-02')).not.toBe(k);
  });
});
