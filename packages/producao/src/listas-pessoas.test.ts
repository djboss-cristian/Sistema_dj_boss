import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { pessoa } from '@djboss/db/schema';
import { criarPessoa } from '@djboss/core';
import { adicionarEquipe, criarEvento } from '@djboss/eventos';
import { montarCenario, SHOW_VERDE } from '../../eventos/src/teste-apoio';
import { gerarDocx, gerarPdfGrupo } from './documentos';
import { abrirFicha, dadosDasPessoas, opcoesDePessoas, paraGrupo, salvarSecao } from './ficha';

let c: Awaited<ReturnType<typeof montarCenario>>;
let show: string;
let pessoaId: string;
let apagadaId: string;
let equipeId: string;

// CPFs fictícios, mas com os dígitos verificadores corretos.
const CPF = '52998224725';
const CPF_APAGADA = '11144477735';

beforeAll(async () => {
  c = await montarCenario();
  show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, vendedorId: c.vendedor.usuarioId });
  await adicionarEquipe(c.db, c.dono, show, { usuarioId: c.producao.usuarioId, funcao: 'Produção' });
  pessoaId = await criarPessoa(c.db, c.dono, { nomeCompleto: 'Artista Exemplo da Silva', nomeArtistico: 'Artista Exemplo', cpf: CPF, nascimento: '1990-04-15' });
  apagadaId = await criarPessoa(c.db, c.dono, { nomeCompleto: 'Roadie Apagado Exemplo', cpf: CPF_APAGADA, nascimento: '1985-01-02' });
  equipeId = await criarPessoa(c.db, c.dono, { nomeCompleto: 'Filmmaker Exemplo' });
  await adicionarEquipe(c.db, c.dono, show, { pessoaId: equipeId, funcao: 'Filmmaker' });
  await adicionarEquipe(c.db, c.dono, show, { nome: 'Motorista Avulso', funcao: 'Motorista' });
});
afterAll(() => c.fechar());

/** Arquivo de dentro de um .docx (zip), pelo diretório central. */
function arquivoDoDocx(zip: Uint8Array, nome: string): string {
  const b = Buffer.from(zip);
  const fim = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = b.readUInt32LE(fim + 16);
  const total = b.readUInt16LE(fim + 10);
  for (let i = 0; i < total; i++) {
    const metodo = b.readUInt16LE(p + 10);
    const tamanho = b.readUInt32LE(p + 20);
    const n = b.readUInt16LE(p + 28);
    const extra = b.readUInt16LE(p + 30);
    const comentario = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    if (b.toString('utf8', p + 46, p + 46 + n) === nome) {
      const inicio = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
      const dados = b.subarray(inicio, inicio + tamanho);
      return (metodo === 8 ? inflateRawSync(dados) : dados).toString('utf8');
    }
    p += 46 + n + extra + comentario;
  }
  throw new Error(`${nome} não encontrado no .docx`);
}

const xmlDoDocx = async (acesso = c.producao) => {
  const f = await abrirFicha(c.db, acesso, show);
  return arquivoDoDocx(await gerarDocx(f, await dadosDasPessoas(c.db, acesso, f)), 'word/document.xml');
};

describe('voos e quartos com pessoas cadastradas', () => {
  it('o voo com pessoa preenche nome, CPF e nascimento no documento interno', async () => {
    await salvarSecao(c.db, c.producao, show, 'transporte', {
      campos: { tipo: { valor: 'aereo' }, voos: { valor: [{ nome: 'Nome antigo', origem: 'GRU', voo: 'LA 3456', pessoaId }] } },
    });
    const xml = await xmlDoDocx();
    expect(xml).toContain('Artista Exemplo da Silva');
    expect(xml).not.toContain('Nome antigo');
    expect(xml).toContain('529.982.247-25');
    expect(xml).toContain('15/04/1990');
  });

  it('quarto com pessoa também leva CPF e nascimento no documento interno', async () => {
    await salvarSecao(c.db, c.producao, show, 'hospedagem', {
      campos: { quartos_lista: { valor: [{ tipo: 'outro', nomeOutro: 'Suíte Exemplo', vagas: 3, hospedes: [{ pessoaId, nome: 'x' }, { nome: 'Convidado livre' }] }] } },
    });
    const xml = await xmlDoDocx();
    expect(xml).toContain('Suíte Exemplo');
    expect(xml).toContain('Convidado livre');
    expect(xml).toContain('529.982.247-25');
  });

  it('só Financeiro: o .docx leva o nome, mas nem CPF nem nascimento', async () => {
    const xml = await xmlDoDocx(c.financeiro);
    expect(xml).toContain('Artista Exemplo da Silva');
    expect(xml).not.toContain('529.982.247-25');
    expect(xml).not.toContain('***.982.247-**');
    expect(xml).not.toContain('15/04/1990');
    const f = await abrirFicha(c.db, c.financeiro, show);
    expect(await dadosDasPessoas(c.db, c.vendedor, f)).toEqual({ [pessoaId]: { nome: 'Artista Exemplo da Silva', cpf: null, nascimento: null } });
  });

  it('Produção só para ver recebe o CPF mascarado; administrador recebe inteiro', async () => {
    const f = await abrirFicha(c.db, c.dono, show);
    expect((await dadosDasPessoas(c.db, c.dono, f))[pessoaId]?.cpf).toBe('529.982.247-25');
    const leitor = { ...c.producao, niveis: { ...c.producao.niveis, producao: 'ver' as const } };
    expect((await dadosDasPessoas(c.db, leitor as typeof c.producao, f))[pessoaId]?.cpf).toBe('***.982.247-**');
  });

  it('pessoa apagada de vez: a seção salva de novo, com o nome guardado e sem pessoaId', async () => {
    const id = await criarPessoa(c.db, c.dono, { nomeCompleto: 'Pessoa Purgada Exemplo' });
    await salvarSecao(c.db, c.producao, show, 'transporte', { campos: { voos: { valor: [{ nome: 'Pessoa Purgada Exemplo', origem: 'GRU', pessoaId: id }] } } });
    await c.db.delete(pessoa).where(eq(pessoa.id, id));
    await salvarSecao(c.db, c.producao, show, 'transporte', {
      campos: { voos: { valor: [{ nome: 'Pessoa Purgada Exemplo', origem: 'GRU', pessoaId: id }] } },
    });
    await salvarSecao(c.db, c.producao, show, 'hospedagem', {
      campos: { quartos_lista: { valor: [{ tipo: 'duplo', hospedes: [{ nome: 'Pessoa Purgada Exemplo', pessoaId: id }] }] } },
    });
    const f = await abrirFicha(c.db, c.producao, show);
    const voos = f.secoes.find((s) => s.tipo === 'transporte')!.campos.find((x) => x.chave === 'voos')!.valor!;
    expect(JSON.parse(voos)).toEqual([{ nome: 'Pessoa Purgada Exemplo', origem: 'GRU', voo: '', codigo: '', cartao: '' }]);
    const quartos = f.secoes.find((s) => s.tipo === 'hospedagem')!.campos.find((x) => x.chave === 'quartos_lista')!.valor!;
    expect(JSON.parse(quartos)).toEqual([{ tipo: 'duplo', vagas: 2, hospedes: [{ nome: 'Pessoa Purgada Exemplo' }] }]);
  });

  it('o PDF do grupo usa o nome da pessoa, mas nunca o CPF nem o nascimento', async () => {
    const f = await abrirFicha(c.db, c.producao, show);
    const pdf = Buffer.from(await gerarPdfGrupo(paraGrupo(f), await dadosDasPessoas(c.db, c.producao, f))).toString('latin1');
    expect(pdf).not.toContain('529.982.247-25');
    expect(pdf).not.toContain('52998224725');
    expect(pdf).not.toContain('15/04/1990');
  });

  it('pessoa na lixeira: volta ao nome guardado e o CPF some', async () => {
    await salvarSecao(c.db, c.producao, show, 'transporte', {
      campos: { voos: { valor: [{ nome: 'Roadie Guardado', origem: 'CGH', pessoaId: apagadaId }] } },
    });
    expect(await xmlDoDocx()).toContain('111.444.777-35');
    await c.db.update(pessoa).set({ apagadoEm: new Date() }).where(eq(pessoa.id, apagadaId));
    const xml = await xmlDoDocx();
    expect(xml).toContain('Roadie Guardado');
    expect(xml).not.toContain('Roadie Apagado Exemplo');
    expect(xml).not.toContain('111.444.777-35');
    expect(xml).not.toContain('***.444.777-**');
  });

  it('o seletor oferece a equipe do show primeiro, depois as outras pessoas, sem CPF', async () => {
    const o = await opcoesDePessoas(c.db, c.producao, show);
    const nomes = o.map((x) => x.nome);
    expect(o.slice(0, 3).every((x) => x.grupo === 'equipe')).toBe(true);
    expect(nomes.slice(0, 3)).toEqual(expect.arrayContaining(['Prod Exemplo', 'Filmmaker Exemplo', 'Motorista Avulso']));
    const avulso = o.find((x) => x.nome === 'Motorista Avulso')!;
    expect(avulso.pessoaId).toBeNull();
    expect(o.find((x) => x.nome === 'Prod Exemplo')!.pessoaId).toBeNull();
    expect(o.find((x) => x.nome === 'Artista Exemplo da Silva')).toMatchObject({ grupo: 'outras', pessoaId });
    expect(nomes).not.toContain('Roadie Apagado Exemplo');
    expect(JSON.stringify(o)).not.toMatch(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/);
  });
});
