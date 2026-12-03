import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { carregarAcesso, criarUsuario, type Acesso } from '@djboss/core';
import { criarCliente, editarCliente, obterFicha } from './clientes';
import { aplicarConsultaCnpj, consultarCnpj, type Buscar } from './cnpj';

/** Resposta no formato da BrasilAPI, com dados fictícios. */
const RESPOSTA = {
  cnpj: '11222333000181',
  razao_social: 'EVENTOS EXEMPLO LTDA',
  nome_fantasia: 'CASA EXEMPLO',
  descricao_situacao_cadastral: 'ATIVA',
  cnae_fiscal_descricao: 'Discotecas, danceterias, salões de dança e similares',
  data_inicio_atividade: '2015-03-10',
  descricao_tipo_de_logradouro: 'RUA',
  logradouro: 'EXEMPLO',
  numero: '100',
  complemento: 'SALA 2',
  bairro: 'CENTRO',
  municipio: 'CURITIBA',
  uf: 'PR',
  cep: '80000000',
};

const resposta = (status: number, corpo: unknown): Buscar => {
  const chamadas: string[] = [];
  const f = (async (url: string) => {
    chamadas.push(url);
    return new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
  }) as Buscar & { chamadas: string[] };
  f.chamadas = chamadas;
  return f;
};

describe('consulta de CNPJ (BrasilAPI)', () => {
  it('chama só com o CNPJ e traduz os dados públicos', async () => {
    const buscar = resposta(200, RESPOSTA) as Buscar & { chamadas: string[] };
    const d = await consultarCnpj('11.222.333/0001-81', buscar);
    expect(buscar.chamadas).toEqual(['https://brasilapi.com.br/api/cnpj/v1/11222333000181']);
    expect(d).toEqual({
      razaoSocial: 'EVENTOS EXEMPLO LTDA',
      fantasia: 'CASA EXEMPLO',
      situacaoCadastral: 'ATIVA',
      atividadePrincipal: 'Discotecas, danceterias, salões de dança e similares',
      dataAbertura: '2015-03-10',
      endereco: 'Rua Exemplo, 100, Sala 2 - Centro, CEP 80000-000',
      cidade: 'Curitiba',
      uf: 'PR',
    });
  });

  it('identifica o sistema com um nome genérico (a BrasilAPI recusa chamada sem identificação)', async () => {
    let cabecalhos: Headers | undefined;
    const buscar: Buscar = async (_url, init) => {
      cabecalhos = new Headers(init?.headers);
      return new Response(JSON.stringify(RESPOSTA), { status: 200 });
    };
    await consultarCnpj('11.222.333/0001-81', buscar);
    expect(cabecalhos?.get('user-agent')).toBe('DJBossSistema/1.0');
  });

  it('CNPJ inválido nem consulta; não encontrado e falha viram mensagem clara', async () => {
    expect(await mensagemDeErro(consultarCnpj('123', resposta(200, RESPOSTA)))).toMatch(/CNPJ inválido/);
    expect(await mensagemDeErro(consultarCnpj('11222333000181', resposta(404, { message: 'x' })))).toMatch(/não encontrado/i);
    expect(await mensagemDeErro(consultarCnpj('11222333000181', resposta(500, {})))).toMatch(/à mão/);
    const quebrado: Buscar = async () => {
      throw new Error('timeout');
    };
    expect(await mensagemDeErro(consultarCnpj('11222333000181', quebrado))).toMatch(/à mão/);
  });
});

describe('preencher a ficha com a consulta', () => {
  let db: Db;
  let fechar: () => Promise<void>;
  let ana: Acesso;
  let bruno: Acesso;

  beforeAll(async () => {
    ({ db, fechar } = await criarBancoDeTeste());
    const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
    const dono = await carregarAcesso(db, u!.id);
    ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
    bruno = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Bruno Vendas', email: 'bruno@exemplo.test', papel: 'vendedor' }));
  });
  afterAll(() => fechar());

  it('preenche os dados da Receita e só completa endereço, cidade e fantasia se estiverem vazios', async () => {
    const id = await criarCliente(db, ana, { nome: 'Casa Exemplo', cnpj: '11222333000181', cidade: 'São José dos Pinhais' });
    await aplicarConsultaCnpj(db, ana, id, resposta(200, RESPOSTA));
    const c = (await obterFicha(db, ana, id)).cliente;
    expect(c).toMatchObject({
      nome: 'Casa Exemplo',
      tipoPessoa: 'pj',
      razaoSocial: 'EVENTOS EXEMPLO LTDA',
      fantasia: 'CASA EXEMPLO',
      situacaoCadastral: 'ATIVA',
      dataAbertura: '2015-03-10',
      endereco: 'Rua Exemplo, 100, Sala 2 - Centro, CEP 80000-000',
      cidade: 'São José dos Pinhais',
      uf: 'PR',
    });
    expect(c.consultaCnpjEm).toBeInstanceOf(Date);
  });

  it('sem CNPJ no cadastro, avisa; cliente de outra carteira, acesso negado', async () => {
    const id = await criarCliente(db, ana, { nome: 'Sem CNPJ Exemplo' });
    expect(await mensagemDeErro(aplicarConsultaCnpj(db, ana, id, resposta(200, RESPOSTA)))).toMatch(/Informe o CNPJ/);
    expect(await mensagemDeErro(aplicarConsultaCnpj(db, bruno, id, resposta(200, RESPOSTA)))).toMatch(/carteira/);
    await editarCliente(db, ana, id, { nome: 'Sem CNPJ Exemplo' });
  });
});
