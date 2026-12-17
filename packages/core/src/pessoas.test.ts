import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { funcao, grupoPessoa, perfilAcesso, pessoa, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import {
  AcessoNegado,
  CAMPOS_FICHA_COMPLETA,
  camposFaltando,
  carregarAcesso,
  cpfValido,
  criarPerfil,
  criarPessoa,
  criarUsuario,
  darAcesso,
  editarPessoa,
  esquemaPessoa,
  listarArtistas,
  listarPessoas,
  mascararCpf,
  moverPessoa,
  nomesDoUsuario,
  obterPessoa,
  type Acesso,
} from './index';

/** CPF fictício válido: 9 dígitos-base + 2 verificadores calculados aqui. */
function gerarCpf(base: string): string {
  const dv = (s: string) => {
    let soma = 0;
    for (let i = 0; i < s.length; i++) soma += Number(s[i]) * (s.length + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = dv(base);
  const d2 = dv(base + d1);
  return `${base}${d1}${d2}`;
}
const CPF = gerarCpf('123456789');

describe('formatos de pessoa', () => {
  it('nomesDoUsuario', () => {
    expect(nomesDoUsuario('Christian Ricardo André')).toEqual({
      curto: 'Christian',
      menu: 'Christian R. André',
      completo: 'Christian Ricardo André',
    });
    expect(nomesDoUsuario('Maria')).toEqual({ curto: 'Maria', menu: 'Maria', completo: 'Maria' });
    expect(nomesDoUsuario('Ana Souza')).toEqual({ curto: 'Ana', menu: 'Ana Souza', completo: 'Ana Souza' });
  });

  it('cpfValido', () => {
    expect(CPF).toHaveLength(11);
    expect(cpfValido(CPF)).toBe(true);
    expect(cpfValido(CPF)).toBe(true);
    const errado = CPF.slice(0, 10) + String((Number(CPF[10]) + 1) % 10);
    expect(cpfValido(errado)).toBe(false);
    expect(cpfValido('00000000000')).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
    expect(cpfValido('123')).toBe(false);
  });

  it('mascararCpf', () => {
    expect(mascararCpf('12345678909')).toBe('***.456.789-**');
  });

  it('camposFaltando', () => {
    expect(CAMPOS_FICHA_COMPLETA).toHaveLength(6);
    const so = { nomeCompleto: 'Fulano', cpf: null, nascimento: null, email: null, whatsapp: null, endereco: null };
    expect(camposFaltando(so)).toHaveLength(5);
    expect(camposFaltando(so)).toContain('CPF');
    expect(camposFaltando({ ...so, cpf: CPF, nascimento: '2000-01-01', email: 'a@b.test', whatsapp: '5511987654321', endereco: 'Rua A, 1' })).toEqual([]);
  });

  it('esquemaPessoa valida CPF, e-mail e normaliza WhatsApp', () => {
    const ok = esquemaPessoa.parse({ nomeCompleto: 'Fulano Teste', cpf: CPF, email: 'a@b.test', whatsapp: '(11) 98765-4321' });
    expect(ok.whatsapp).toBe('5511987654321');
    expect(esquemaPessoa.safeParse({ nomeCompleto: 'X', cpf: '11111111111' }).success).toBe(false);
    expect(esquemaPessoa.safeParse({ nomeCompleto: 'X', email: 'nao-e-email' }).success).toBe(false);
    expect(esquemaPessoa.safeParse({ nomeCompleto: '' }).success).toBe(false);
  });
});

describe('cadastro de pessoas', () => {
  let db: Db;
  let fechar: () => Promise<void>;
  let admin: Acesso;
  let prodEditar: Acesso;
  let prodVer: Acesso;
  let vendedor: Acesso;
  let grupoA: string;
  let grupoB: string;
  let funcaoId: string;

  beforeAll(async () => {
    ({ db, fechar } = await criarBancoDeTeste());
    const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
    admin = await carregarAcesso(db, u!.id);
    const mk = async (papel: 'producao' | 'vendedor', email: string) =>
      carregarAcesso(db, await criarUsuario(db, admin, { nome: `P ${email}`, email, papel }));
    prodEditar = await mk('producao', 'edita@exemplo.test');
    vendedor = await mk('vendedor', 'vende@exemplo.test');
    const ver = await mk('producao', 've@exemplo.test');
    prodVer = { ...ver, niveis: { ...ver.niveis, producao: 'ver' } };
    const grupos = await db.insert(grupoPessoa).values([{ nome: 'Banda' }, { nome: 'Técnica' }]).returning({ id: grupoPessoa.id });
    grupoA = grupos[0]!.id;
    grupoB = grupos[1]!.id;
    const [f] = await db.insert(funcao).values({ nome: 'Baterista' }).returning({ id: funcao.id });
    funcaoId = f!.id;
  });
  afterAll(() => fechar());

  it('cria e obtém pessoa; admin vê CPF completo', async () => {
    const id = await criarPessoa(db, admin, {
      nomeCompleto: 'Beltrano Exemplo',
      cpf: CPF,
      rg: '12.345.678-9',
      email: 'beltrano@exemplo.test',
      whatsapp: '11987654321',
      grupoId: grupoA,
      funcaoId,
    });
    const p = await obterPessoa(db, admin, id);
    expect(p.cpf).toBe(CPF);
    expect(p.rg).toBe('12.345.678-9');
    expect(p.whatsapp).toBe('5511987654321');
    const mascarada = await obterPessoa(db, prodVer, id);
    expect(mascarada.cpf).toBe(mascararCpf(CPF));
    expect(mascarada.rg).toBeNull();
  });

  it('rejeita CPF inválido', async () => {
    await expect(criarPessoa(db, admin, { nomeCompleto: 'Ruim', cpf: '11111111111' })).rejects.toThrow();
  });

  it('listarPessoas mascara CPF para Produção ver e mostra completo ao admin', async () => {
    const comoVer = await listarPessoas(db, prodVer, {});
    const b = comoVer.find((p) => p.nomeCompleto === 'Beltrano Exemplo')!;
    expect(b.cpf).toBe('***.456.789-**');
    expect(b.funcao).toBe('Baterista');
    expect(b.grupoId).toBe(grupoA);
    expect(b.temAcesso).toBe(false);
    expect(b.completa).toBe(false);
    const comoAdmin = await listarPessoas(db, admin, {});
    expect(comoAdmin.find((p) => p.nomeCompleto === 'Beltrano Exemplo')!.cpf).toBe(CPF);
    const comoEditor = await listarPessoas(db, prodEditar, {});
    expect(comoEditor.find((p) => p.nomeCompleto === 'Beltrano Exemplo')!.cpf).toBe(CPF);
  });

  it('filtra por grupo e busca; usuário vinculado tem acesso', async () => {
    expect((await listarPessoas(db, admin, { grupoId: grupoA })).map((p) => p.nomeCompleto)).toEqual(['Beltrano Exemplo']);
    expect((await listarPessoas(db, admin, { busca: 'beltr' })).length).toBe(1);
    await db.insert(pessoa).values({ nomeCompleto: 'Dono Exemplo', usuarioId: admin.usuarioId });
    const dono = (await listarPessoas(db, admin, {})).find((p) => p.nomeCompleto === 'Dono Exemplo');
    expect(dono?.temAcesso).toBe(true);
  });

  it('vendedor sem Produção é negado em tudo', async () => {
    await expect(listarPessoas(db, vendedor, {})).rejects.toBeInstanceOf(AcessoNegado);
    await expect(criarPessoa(db, vendedor, { nomeCompleto: 'X' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(obterPessoa(db, vendedor, '00000000-0000-0000-0000-000000000000')).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('Produção ver não edita nem move', async () => {
    const [p] = await db.select().from(pessoa).limit(1);
    await expect(editarPessoa(db, prodVer, p!.id, { nomeCompleto: 'Y' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(moverPessoa(db, prodVer, p!.id, grupoB)).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('edita e move; apagadas não aparecem', async () => {
    const id = await criarPessoa(db, prodEditar, { nomeCompleto: 'Cicrano Exemplo' });
    await editarPessoa(db, prodEditar, id, { nomeCompleto: 'Cicrano Editado', email: 'c@exemplo.test' });
    await moverPessoa(db, prodEditar, id, grupoB);
    const p = await obterPessoa(db, admin, id);
    expect(p.nomeCompleto).toBe('Cicrano Editado');
    expect(p.grupoId).toBe(grupoB);
    await db.update(pessoa).set({ apagadoEm: new Date() }).where(eq(pessoa.id, id));
    expect((await listarPessoas(db, admin, { grupoId: grupoB })).length).toBe(0);
  });
  it('darAcesso: ficha incompleta lista os campos que faltam', async () => {
    const perfilId = await criarPerfil(db, admin, { nome: 'Filmmaker', base: 'producao', niveis: { producao: 'ver' } });
    const id = await criarPessoa(db, admin, {
      nomeCompleto: 'Acesso Incompleto',
      nascimento: '2000-01-01',
      email: 'incompleto@exemplo.test',
      whatsapp: '11987654321',
    });
    await expect(darAcesso(db, admin, id, perfilId)).rejects.toThrow('Complete a ficha antes: CPF, endereço');
    expect((await obterPessoa(db, admin, id)).temAcesso).toBe(false);
  });

  it('darAcesso: ficha completa cria o usuário com o perfil e a segunda chamada falha', async () => {
    const perfilId = (await db.select().from(perfilAcesso)).find((p) => p.nome === 'Filmmaker')!.id;
    const id = await criarPessoa(db, admin, {
      nomeCompleto: 'Acesso Completo',
      cpf: gerarCpf('987654321'),
      nascimento: '1999-05-05',
      email: '  Completo@Exemplo.TEST ',
      whatsapp: '11987654322',
      endereco: 'Rua B, 2',
    });
    const r = await darAcesso(db, admin, id, perfilId);
    expect(r.email).toBe('completo@exemplo.test');
    const [u] = await db.select().from(usuario).where(eq(usuario.id, r.usuarioId));
    expect(u!.nome).toBe('Acesso Completo');
    expect(u!.papel).toBe('producao');
    expect(u!.perfilId).toBe(perfilId);
    const acesso = await carregarAcesso(db, r.usuarioId);
    expect(acesso.niveis.producao).toBe('ver');
    const p = await obterPessoa(db, admin, id);
    expect(p.usuarioId).toBe(r.usuarioId);
    expect(p.temAcesso).toBe(true);
    await expect(darAcesso(db, admin, id, perfilId)).rejects.toThrow('Essa pessoa já tem acesso');
  });

  it('darAcesso: e-mail de outro usuário e não administrador', async () => {
    const perfilId = (await db.select().from(perfilAcesso)).find((p) => p.nome === 'Filmmaker')!.id;
    const id = await criarPessoa(db, admin, {
      nomeCompleto: 'Email Repetido',
      cpf: gerarCpf('111222333'),
      nascimento: '1990-01-01',
      email: 'dono@exemplo.test',
      whatsapp: '11987654323',
      endereco: 'Rua C, 3',
    });
    await expect(darAcesso(db, admin, id, perfilId)).rejects.toThrow('Esse e-mail já é de outro usuário.');
    await expect(darAcesso(db, prodEditar, id, perfilId)).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('ficha de sócio/empresário: tipo, regime, documento e comissão da agência', async () => {
    const id = await criarPessoa(db, admin, {
      nomeCompleto: 'Sócio Exemplo',
      tipoPessoa: 'socio',
      regimeTributario: 'simples_nacional',
      documento: '11222333000181',
      percentualAgenciaBp: 5000,
    });
    const p = await obterPessoa(db, admin, id);
    expect(p).toMatchObject({ tipoPessoa: 'socio', regimeTributario: 'simples_nacional', documento: '11222333000181', percentualAgenciaBp: 5000 });

    await editarPessoa(db, prodEditar, id, { percentualAgenciaBp: 2000, regimeTributario: 'mei' });
    const editada = await obterPessoa(db, admin, id);
    expect(editada).toMatchObject({ tipoPessoa: 'socio', percentualAgenciaBp: 2000, regimeTributario: 'mei' });
  });

  it('ficha de sócio: recusa documento e percentual inválidos', async () => {
    await expect(criarPessoa(db, admin, { nomeCompleto: 'Sócio Ruim', documento: '123' })).rejects.toThrow();
    await expect(criarPessoa(db, admin, { nomeCompleto: 'Sócio Ruim', percentualAgenciaBp: 10001 })).rejects.toThrow();
    await expect(criarPessoa(db, admin, { nomeCompleto: 'Sócio Ruim', tipoPessoa: 'cliente' as never })).rejects.toThrow();
  });

  it('listarArtistas inclui quem é artista pelo tipo ou pela função', async () => {
    const porTipo = await criarPessoa(db, admin, { nomeCompleto: 'Artista Por Tipo', tipoPessoa: 'artista' });
    const [fArtista] = await db.insert(funcao).values({ nome: 'Artista' }).returning({ id: funcao.id });
    const porFuncao = await criarPessoa(db, admin, { nomeCompleto: 'Artista Por Função', funcaoId: fArtista!.id });
    const socios = await criarPessoa(db, admin, { nomeCompleto: 'Sócio Não Artista', tipoPessoa: 'socio' });
    const lista = await listarArtistas(db, admin);
    const ids = lista.map((a) => a.id);
    expect(ids).toContain(porTipo);
    expect(ids).toContain(porFuncao);
    expect(ids).not.toContain(socios);
    expect(lista.find((a) => a.id === porTipo)!.nome).toBe('Artista Por Tipo');
  });
});
