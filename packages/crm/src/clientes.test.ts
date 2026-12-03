import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { cliente, clienteContato, evento, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { AcessoNegado, carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import {
  adicionarContato,
  contratanteDoShow,
  criarCliente,
  criarEtiqueta,
  definirEtiquetas,
  editarCliente,
  importarClientes,
  listarClientes,
  listarEtiquetas,
  obterFicha,
  opcoesDeCliente,
  previaImportacao,
  removerContato,
  transferirCarteira,
} from './clientes';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let bruno: Acesso;
let fin: Acesso;
let prod: Acesso;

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
});
afterAll(() => fechar());

describe('cadastro do cliente', () => {
  it('só o nome é obrigatório; entra na carteira de quem cadastrou', async () => {
    const id = await criarCliente(db, ana, { nome: 'Casa Exemplo Curitiba' });
    const f = await obterFicha(db, ana, id);
    expect(f.cliente).toMatchObject({ nome: 'Casa Exemplo Curitiba', carteiraVendedorId: ana.usuarioId });
    expect(f.completude.percentual).toBe(10);
    expect(await mensagemDeErro(criarCliente(db, ana, { nome: '  ' }))).toMatch(/nome/i);
  });

  it('cadastro completo com CNPJ, local, dias e contato com WhatsApp normalizado', async () => {
    const id = await criarCliente(db, ana, {
      nome: 'Rodeio Exemplo Londrina',
      tipoPessoa: 'pj',
      cnpj: '11.222.333/0001-81',
      endereco: 'Rua Exemplo, 100',
      cidade: 'Londrina',
      uf: 'pr',
      capacidade: '1.500',
      diasFuncionamento: ['sex', 'sab'],
      contato: { responsavel: 'Fulano Exemplo', cargo: 'Promoter', whatsapp: '(43) 99999-0001', email: 'fulano@exemplo.test' },
    });
    const f = await obterFicha(db, ana, id);
    expect(f.cliente).toMatchObject({ cnpj: '11222333000181', uf: 'PR', capacidade: 1500, diasFuncionamento: ['sex', 'sab'] });
    expect(f.contatos).toEqual([expect.objectContaining({ responsavel: 'Fulano Exemplo', whatsapp: '5543999990001' })]);
    expect(f.completude.percentual).toBe(90); // falta só a etiqueta de tipo de evento
  });

  it('recusa CNPJ, telefone, UF e dia inválidos', async () => {
    expect(await mensagemDeErro(criarCliente(db, ana, { nome: 'X', cnpj: '11.222.333/0001-82' }))).toMatch(/CNPJ inválido/);
    expect(await mensagemDeErro(criarCliente(db, ana, { nome: 'X', contato: { whatsapp: '123' } }))).toMatch(/Telefone inválido/);
    expect(await mensagemDeErro(criarCliente(db, ana, { nome: 'X', uf: 'XX' }))).toMatch(/UF/);
    expect(await mensagemDeErro(criarCliente(db, ana, { nome: 'X', diasFuncionamento: ['feriado'] }))).toMatch(/dia/i);
  });

  it('editar: só quem é da carteira (ou o administrador); vendedor de outra carteira recebe acesso negado', async () => {
    const [c] = await listarClientes(db, ana, { termo: 'Curitiba' });
    await editarCliente(db, ana, c!.id, { cidade: 'Curitiba', uf: 'PR', observacoes: 'Abre às 23h.' });
    expect((await obterFicha(db, ana, c!.id)).cliente).toMatchObject({ cidade: 'Curitiba', observacoes: 'Abre às 23h.', atualizadoPor: ana.usuarioId });
    await expect(editarCliente(db, bruno, c!.id, { cidade: 'Outra' })).rejects.toThrow(AcessoNegado);
    await expect(obterFicha(db, bruno, c!.id)).rejects.toThrow(AcessoNegado);
    await editarCliente(db, dono, c!.id, { capacidade: '400' });
  });
});

describe('duplicados: o cliente fica com quem cadastrou primeiro', () => {
  it('mesmo CNPJ em outra carteira: o outro vendedor vê só o nome', async () => {
    const msg = await mensagemDeErro(criarCliente(db, bruno, { nome: 'Outro Nome', cnpj: '11222333000181' }));
    expect(msg).toMatch(/Rodeio Exemplo Londrina/);
    expect(msg).toMatch(/outro vendedor/);
    expect(msg).not.toMatch(/Ana/);
  });

  it('mesmo WhatsApp de um contato: também é duplicado', async () => {
    expect(await mensagemDeErro(criarCliente(db, bruno, { nome: 'Y', contato: { whatsapp: '43999990001' } }))).toMatch(/Rodeio Exemplo Londrina/);
    const [c] = await listarClientes(db, ana, { termo: 'Curitiba' });
    expect(await mensagemDeErro(adicionarContato(db, ana, c!.id, { whatsapp: '+55 43 99999-0001' }))).toMatch(/Rodeio Exemplo Londrina/);
  });

  it('contato removido libera o número e continua guardado', async () => {
    const [c] = await listarClientes(db, ana, { termo: 'Curitiba' });
    const id = await adicionarContato(db, ana, c!.id, { responsavel: 'Beltrano Exemplo', whatsapp: '41999990009' });
    await removerContato(db, ana, id);
    expect((await obterFicha(db, ana, c!.id)).contatos.map((x) => x.id)).not.toContain(id);
    const [gravado] = await db.select().from(clienteContato).where(eq(clienteContato.id, id));
    expect(gravado!.removido).toBe(true);
    await criarCliente(db, bruno, { nome: 'Clube Exemplo Joinville', contato: { whatsapp: '41999990009' } });
  });
});

describe('carteira isolada', () => {
  it('lista e busca só a própria carteira; administrador vê todas', async () => {
    expect((await listarClientes(db, ana)).map((c) => c.nome).sort()).toEqual(['Casa Exemplo Curitiba', 'Rodeio Exemplo Londrina']);
    expect((await listarClientes(db, bruno)).map((c) => c.nome)).toEqual(['Clube Exemplo Joinville']);
    expect(await listarClientes(db, bruno, { termo: 'Curitiba' })).toEqual([]);
    expect(await listarClientes(db, dono)).toHaveLength(3);
  });

  it('filtro por cidade, UF e etiqueta', async () => {
    expect((await listarClientes(db, dono, { uf: 'PR' })).map((c) => c.nome).sort()).toEqual(['Casa Exemplo Curitiba', 'Rodeio Exemplo Londrina']);
    expect((await listarClientes(db, dono, { cidade: 'londrina' })).map((c) => c.nome)).toEqual(['Rodeio Exemplo Londrina']);
  });

  it('quem não tem CRM não vê; quem só vê não cadastra', async () => {
    await expect(listarClientes(db, prod)).rejects.toThrow(AcessoNegado);
    await expect(criarCliente(db, fin, { nome: 'Z' })).rejects.toThrow(AcessoNegado);
  });

  it('transferência só pelo administrador, com motivo e registro na ficha', async () => {
    const [c] = await listarClientes(db, ana, { termo: 'Curitiba' });
    await expect(transferirCarteira(db, ana, c!.id, bruno.usuarioId, 'teste')).rejects.toThrow(AcessoNegado);
    await transferirCarteira(db, dono, c!.id, bruno.usuarioId, 'Bruno atende Curitiba');
    expect((await obterFicha(db, bruno, c!.id)).cliente.carteiraVendedorId).toBe(bruno.usuarioId);
    expect((await obterFicha(db, dono, c!.id)).transferencias).toEqual([
      expect.objectContaining({ de: 'Ana Vendas', para: 'Bruno Vendas', motivo: 'Bruno atende Curitiba' }),
    ]);
    await expect(obterFicha(db, ana, c!.id)).rejects.toThrow(AcessoNegado);
  });
});

describe('etiquetas', () => {
  it('vêm as da especificação, agrupadas; o usuário cria outras com cor', async () => {
    const grupos = await listarEtiquetas(db, ana);
    expect(grupos.find((g) => g.grupo === 'temperatura')!.etiquetas.map((e) => e.nome)).toEqual(['Frio', 'Morno', 'Quente']);
    const id = await criarEtiqueta(db, ana, { nome: 'Litoral PR', grupo: 'regiao', cor: '#2b6a8f' });
    expect((await listarEtiquetas(db, ana)).find((g) => g.grupo === 'regiao')!.etiquetas).toEqual([expect.objectContaining({ id, nome: 'Litoral PR', cor: '#2b6a8f' })]);
    expect(await mensagemDeErro(criarEtiqueta(db, ana, { nome: 'Litoral PR', grupo: 'regiao', cor: '#000000' }))).toMatch(/já existe/i);
    expect(await mensagemDeErro(criarEtiqueta(db, ana, { nome: 'Cor ruim', grupo: 'livre', cor: 'verde' }))).toMatch(/cor/i);
  });

  it('marcar etiquetas no cliente conta na completude e filtra a lista', async () => {
    const [c] = await listarClientes(db, ana, { termo: 'Londrina' });
    const rodeio = (await listarEtiquetas(db, ana)).flatMap((g) => g.etiquetas).find((e) => e.nome === 'Rodeio')!;
    await definirEtiquetas(db, ana, c!.id, [rodeio.id]);
    const f = await obterFicha(db, ana, c!.id);
    expect(f.etiquetas.map((e) => e.nome)).toEqual(['Rodeio']);
    expect(f.completude.percentual).toBe(100);
    expect((await listarClientes(db, dono, { etiquetaId: rodeio.id })).map((x) => x.nome)).toEqual(['Rodeio Exemplo Londrina']);
    await definirEtiquetas(db, ana, c!.id, []);
    expect((await obterFicha(db, ana, c!.id)).etiquetas).toEqual([]);
  });
});

describe('histórico de shows', () => {
  it('mostra os shows do cliente; o cachê só para quem tem Financeiro', async () => {
    const [c] = await listarClientes(db, ana, { termo: 'Londrina' });
    await db.insert(evento).values({
      nome: 'Rodeio Exemplo 2026',
      data: '2026-06-06',
      cidade: 'Londrina',
      clienteId: c!.id,
      cacheCentavos: 1500000,
      status: 'verde',
      criadoPor: dono.usuarioId,
    });
    expect((await obterFicha(db, ana, c!.id)).shows).toEqual([expect.objectContaining({ nome: 'Rodeio Exemplo 2026', data: '2026-06-06', cacheCentavos: null })]);
    expect((await obterFicha(db, dono, c!.id)).shows[0]!.cacheCentavos).toBe(1500000);
    expect((await obterFicha(db, ana, c!.id)).ultimoShow).toBe('2026-06-06');
  });

  it('no show, o contratante aparece pelo nome; só abre a ficha quem tem o cliente na carteira', async () => {
    const [c] = await listarClientes(db, ana, { termo: 'Londrina' });
    expect(await contratanteDoShow(db, ana, c!.id)).toEqual({ nome: 'Rodeio Exemplo Londrina', podeAbrir: true });
    expect(await contratanteDoShow(db, bruno, c!.id)).toEqual({ nome: 'Rodeio Exemplo Londrina', podeAbrir: false });
    expect(await contratanteDoShow(db, prod, c!.id)).toEqual({ nome: 'Rodeio Exemplo Londrina', podeAbrir: false });
    expect(await contratanteDoShow(db, ana, null)).toBeNull();
    expect((await opcoesDeCliente(db, bruno)).some((o) => o.id === c!.id)).toBe(false);
  });
});

describe('importação de planilha', () => {
  const tabela = [
    ['Nome', 'WhatsApp'],
    ['Casa Importada Exemplo', '(48) 99999-0001'],
    ['Repetida (mesmo número do Rodeio)', '43 99999-0001'],
    ['Telefone ruim', '12'],
  ];

  it('prévia não grava nada e já aponta duplicados no sistema inteiro', async () => {
    const p = await previaImportacao(db, bruno, tabela);
    expect(p.linhas.map((l) => l.situacao)).toEqual(['novo', 'duplicado', 'erro']);
    expect(await listarClientes(db, bruno, { termo: 'Importada' })).toEqual([]);
  });

  it('importa só os novos, como cadastro incompleto, na carteira de quem importou; repetir não duplica', async () => {
    expect(await importarClientes(db, bruno, tabela)).toEqual({ importados: 1, duplicados: 1, erros: 1 });
    const [c] = await listarClientes(db, bruno, { termo: 'Importada' });
    expect(c).toMatchObject({ cadastroIncompleto: true });
    const f = await obterFicha(db, bruno, c!.id);
    expect(f.contatos[0]!.whatsapp).toBe('5548999990001');
    expect(await importarClientes(db, bruno, tabela)).toEqual({ importados: 0, duplicados: 2, erros: 1 });
  });

  it('completar o cadastro tira a marca de incompleto', async () => {
    const [c] = await listarClientes(db, bruno, { termo: 'Importada' });
    await editarCliente(db, bruno, c!.id, { cidade: 'Florianópolis', uf: 'SC' });
    expect((await obterFicha(db, bruno, c!.id)).cliente.cadastroIncompleto).toBe(false);
  });
});

describe('o banco protege o cadastro', () => {
  it('cliente e contato não podem ser apagados', async () => {
    expect(await mensagemDeErro(db.delete(cliente))).toMatch(/não pode ser excluído/);
    expect(await mensagemDeErro(db.delete(clienteContato))).toMatch(/não pode ser excluído/);
  });
});
