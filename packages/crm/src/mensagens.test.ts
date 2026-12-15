import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { AcessoNegado, carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import { adicionarContato, criarCliente } from './clientes';
import { listarModelosMensagem, preencherMensagem, linkWhatsAppComTexto, registrarMensagem } from './mensagens';
import { linhaDoTempo } from './linha-do-tempo';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let bruno: Acesso;
let fin: Acesso;
let prod: Acesso;
let casa: string;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
  bruno = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Bruno Vendas', email: 'bruno@exemplo.test', papel: 'vendedor' }));
  const idFin = await criarUsuario(db, dono, { nome: 'Fin Exemplo', email: 'fin@exemplo.test', papel: 'financeiro' });
  await definirPermissao(db, dono, idFin, 'crm', 'ver');
  fin = await carregarAcesso(db, idFin);
  prod = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Prod Exemplo', email: 'prod@exemplo.test', papel: 'producao' }));
  casa = await criarCliente(db, ana, { nome: 'Casa Exemplo', cidade: 'Curitiba', uf: 'PR' });
  await adicionarContato(db, ana, casa, { responsavel: 'Ana da casa', whatsapp: '(41) 99999-8888' });
});
afterAll(() => fechar());

describe('preencher mensagem e link do WhatsApp', () => {
  it('preenche contratante, data, cidade e valor (R$)', () => {
    expect(
      preencherMensagem('Oi {contratante}, show {data} em {cidade} por {valor}', {
        contratante: 'Ana',
        data: '2026-12-12',
        cidade: 'Curitiba',
        valorCentavos: 1500000,
      }),
    ).toBe('Oi Ana, show 12/12/2026 em Curitiba por R$ 15.000,00');
  });

  it('campo sem dado sai vazio — nunca deixa {valor} no texto', () => {
    const txt = preencherMensagem('Oi {contratante}, show {data} em {cidade} por {valor}', { contratante: 'Ana', data: '2026-12-12' });
    expect(txt).toBe('Oi Ana, show 12/12/2026 em  por ');
    expect(txt).not.toContain('{valor}');
    expect(preencherMensagem('Oi {contratante}', {})).toBe('Oi ');
  });

  it('link do WhatsApp leva o texto pronto', () => {
    expect(linkWhatsAppComTexto('5541999998888', 'a b')).toBe('https://wa.me/5541999998888?text=a%20b');
  });
});

describe('modelos de mensagem', () => {
  it('na primeira vez cria os 5 exemplos; depois só lista', async () => {
    const criados = await listarModelosMensagem(db, ana);
    expect(criados).toHaveLength(5);
    expect(criados.map((m) => m.nome)).toContain('Proposta');
    const deNovo = await listarModelosMensagem(db, ana);
    expect(deNovo.map((m) => m.id)).toEqual(criados.map((m) => m.id));
  });

  it('produção não gerencia modelos', async () => {
    await expect(listarModelosMensagem(db, prod)).rejects.toThrow(AcessoNegado);
  });
});

describe('registrar mensagem e linha do tempo', () => {
  it('registra o envio e devolve o link wa.me', async () => {
    const modelos = await listarModelosMensagem(db, ana);
    const link = await registrarMensagem(db, ana, {
      clienteId: casa,
      modeloId: modelos[0]!.id,
      texto: 'Oi Ana da casa!',
      telefone: '5541999998888',
    });
    expect(link).toBe('https://wa.me/5541999998888?text=Oi%20Ana%20da%20casa!');
  });

  it('telefone inválido é recusado', async () => {
    expect(await mensagemDeErro(registrarMensagem(db, ana, { clienteId: casa, texto: 'oi', telefone: '123' }))).toMatch(/telefone/i);
  });

  it('vendedor de outra carteira não registra; quem não edita CRM também não', async () => {
    await expect(registrarMensagem(db, bruno, { clienteId: casa, texto: 'oi', telefone: '5541999998888' })).rejects.toThrow(AcessoNegado);
    await expect(registrarMensagem(db, fin, { clienteId: casa, texto: 'oi', telefone: '5541999998888' })).rejects.toThrow(AcessoNegado);
  });

  it('a mensagem aparece na linha do tempo do cliente', async () => {
    const itens = await linhaDoTempo(db, ana, casa);
    expect(itens.some((i) => i.tipo === 'mensagem' && i.detalhe === 'Oi Ana da casa!')).toBe(true);
  });

  it('vendedor de outra carteira não vê a linha do tempo', async () => {
    await expect(linhaDoTempo(db, bruno, casa)).rejects.toThrow(AcessoNegado);
  });
});
