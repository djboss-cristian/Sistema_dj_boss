import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado } from '@djboss/core';
import { and, eq } from 'drizzle-orm';
import { lancamento } from '@djboss/db/schema';
import {
  criarRegra,
  importarTransacoes,
  lancarTransacao,
  listarCategorias,
  listarTransacoes,
  normalizarTexto,
  PedidoInvalido,
  regraQueServe,
  removerRegra,
  listarRegras,
  sugerirCategoria,
  termoSugerido,
  criarRegraDoMovimento,
  escolherRegra,
  removerCategoria,
  criarCategoria,
  MSG_REGRA_REPETIDA,
} from './index';
import { montarCenario } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let logistica: string;
let combustivel: string;
let hospedagem: string;
beforeAll(async () => {
  c = await montarCenario();
  const cats = await listarCategorias(c.db, c.financeiro, 'pj');
  const log = cats.find((x) => x.nome === 'Logística')!;
  logistica = log.id;
  combustivel = log.subcategorias.find((s) => s.nome === 'Combustível')!.id;
  hospedagem = log.subcategorias.find((s) => s.nome === 'Hospedagem')!.id;
});
afterAll(() => c.fechar());

describe('normalizarTexto', () => {
  it('minúsculas, sem acento e espaços simples', () => {
    expect(normalizarTexto('  Ipiranga   AÇAÍ ')).toBe('ipiranga acai');
  });
});

describe('regras de categoria', () => {
  it('a regra "ipiranga" pega "POSTO IPIRANGA 123" e "Ipiranga Açaí"', async () => {
    await criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'ipiranga', categoriaId: logistica, subcategoriaId: combustivel });
    const a = await regraQueServe(c.db, 'pj', 'POSTO IPIRANGA 123');
    const b = await regraQueServe(c.db, 'pj', 'Ipiranga Açaí');
    expect(a).toMatchObject({ categoriaId: logistica, subcategoriaId: combustivel });
    expect(b?.regraId).toBe(a?.regraId);
    expect(await regraQueServe(c.db, 'pj', 'Padaria Exemplo')).toBeNull();
  });

  it('entre "posto" e "posto ipiranga", vence a de texto mais longo', async () => {
    await criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'posto', categoriaId: logistica, subcategoriaId: hospedagem });
    await criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'Posto Ipiranga', categoriaId: logistica, subcategoriaId: combustivel });
    const r = await regraQueServe(c.db, 'pj', 'PAG*POSTO IPIRANGA 123');
    expect(r?.subcategoriaId).toBe(combustivel);
    const so = await regraQueServe(c.db, 'pj', 'Posto da Serra');
    expect(so?.subcategoriaId).toBe(hospedagem);
  });

  it('uma regra PF não vale em PJ', async () => {
    const catPf = c.catPf('Lazer');
    await criarRegra(c.db, c.financeiro, { escopo: 'pf', texto: 'mercadinho', categoriaId: catPf });
    expect(await regraQueServe(c.db, 'pf', 'Mercadinho Exemplo')).not.toBeNull();
    expect(await regraQueServe(c.db, 'pj', 'Mercadinho Exemplo')).toBeNull();
  });

  it('uma regra removida não vale', async () => {
    const id = await criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'oficina do ze', categoriaId: logistica });
    expect(await regraQueServe(c.db, 'pj', 'Oficina do Zé')).not.toBeNull();
    await removerRegra(c.db, c.financeiro, id);
    expect(await regraQueServe(c.db, 'pj', 'Oficina do Zé')).toBeNull();
    expect((await listarRegras(c.db, c.financeiro, 'pj')).some((r) => r.id === id)).toBe(false);
  });

  it('regra repetida ("IPIRANGA" depois de "ipiranga", com acento ou espaço a mais) dá PedidoInvalido', async () => {
    await expect(criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'IPIRANGA', categoriaId: logistica })).rejects.toThrow(
      new PedidoInvalido('Já existe uma regra para esse texto.'),
    );
    await criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'Açaí  Bar', categoriaId: logistica });
    await expect(criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'acai bar', categoriaId: logistica })).rejects.toBeInstanceOf(PedidoInvalido);
  });

  it('lista com nomes e exige acesso', async () => {
    const l = await listarRegras(c.db, c.financeiro, 'pj');
    expect(l.find((r) => r.texto === 'ipiranga')).toMatchObject({ categoria: 'Logística', subcategoria: 'Combustível' });
    await expect(criarRegra(c.db, c.leitor, { escopo: 'pj', texto: 'xis', categoriaId: logistica })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(removerRegra(c.db, c.leitor, '00000000-0000-0000-0000-000000000000')).rejects.toBeInstanceOf(AcessoNegado);
    await expect(listarRegras(c.db, c.vendedor, 'pj')).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('texto vazio e categoria de outro caixa são recusados', async () => {
    await expect(criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: '   ', categoriaId: logistica })).rejects.toBeInstanceOf(PedidoInvalido);
    await expect(
      criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'qualquer coisa', categoriaId: c.catPf('Lazer') }),
    ).rejects.toBeInstanceOf(PedidoInvalido);
  });

  it('a sugestão do lançamento manual consulta a regra antes do histórico e do dicionário', async () => {
    const s = await sugerirCategoria(c.db, c.financeiro, 'Ipiranga Açaí', 'despesa', 'pj', { hoje: '2026-12-15' });
    expect(s).toMatchObject({ categoriaId: logistica, subcategoriaId: combustivel, motivo: 'regra' });
  });

  it('a importação de um extrato com "POSTO IPIRANGA" lança com a categoria da regra', async () => {
    await importarTransacoes(c.db, c.financeiro, {
      provedor: 'csv',
      escopo: 'pj',
      contaId: c.contaPj,
      transacoes: [{ idExterno: 'regra-1', data: '2026-12-05', descricao: 'POSTO IPIRANGA 123', valorCentavos: -25000 }],
    });
    const lista = await listarTransacoes(c.db, c.financeiro, { escopo: 'pj', classe: 'pendente' });
    const t = lista.find((x) => x.descricao === 'POSTO IPIRANGA 123')!;
    expect(t.regra).toMatchObject({ categoriaId: logistica, subcategoriaId: combustivel });
    const id = await lancarTransacao(c.db, c.financeiro, t.id, {});
    const [l] = await c.db.select().from(lancamento).where(and(eq(lancamento.id, id)));
    expect(l).toMatchObject({ categoriaId: logistica, subcategoriaId: combustivel });
  });

  it('o botão "Sempre usar esta categoria" cria a regra a partir do movimento já lançado', async () => {
    await importarTransacoes(c.db, c.financeiro, {
      provedor: 'csv',
      escopo: 'pj',
      contaId: c.contaPj,
      transacoes: [{ idExterno: 'regra-2', data: '2026-12-06', descricao: 'PAG*LAVA JATO BRILHO 77', valorCentavos: -4000 }],
    });
    const t = (await listarTransacoes(c.db, c.financeiro, { escopo: 'pj', classe: 'pendente' })).find((x) => x.descricao.includes('LAVA JATO'))!;
    expect(t.regra).toBeNull();
    await lancarTransacao(c.db, c.financeiro, t.id, { categoriaId: logistica });
    const regraId = await criarRegraDoMovimento(c.db, c.financeiro, t.id, 'Lava Jato');
    expect(regraId).toBeTruthy();
    expect(await regraQueServe(c.db, 'pj', 'lava jato brilho')).toMatchObject({ categoriaId: logistica, regraId });
  });
});

describe('termoSugerido', () => {
  it('devolve um termo não vazio contido no texto normalizado', () => {
    const termo = termoSugerido('PAG*POSTO IPIRANGA 123');
    expect(termo).not.toBe('');
    expect(normalizarTexto('PAG*POSTO IPIRANGA 123')).toContain(termo);
    expect(termoSugerido('123 456')).toBe('');
  });
});

describe('validade da categoria da regra no uso', () => {
  it('regra de despesa não vale para crédito (receita)', async () => {
    await criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'tipo teste', categoriaId: logistica });
    expect(await regraQueServe(c.db, 'pj', 'Tipo Teste 1', 'despesa')).not.toBeNull();
    expect(await regraQueServe(c.db, 'pj', 'Tipo Teste 1', 'receita')).toBeNull();
    await importarTransacoes(c.db, c.financeiro, {
      provedor: 'csv',
      escopo: 'pj',
      contaId: c.contaPj,
      transacoes: [{ idExterno: 'regra-cred', data: '2026-12-07', descricao: 'TIPO TESTE CREDITO', valorCentavos: 9000 }],
    });
    const t = (await listarTransacoes(c.db, c.financeiro, { escopo: 'pj', classe: 'pendente' })).find((x) => x.descricao === 'TIPO TESTE CREDITO')!;
    expect(t.regra).toBeNull();
    await expect(lancarTransacao(c.db, c.financeiro, t.id, {})).rejects.toBeInstanceOf(PedidoInvalido);
  });

  it('regra para categoria inativa é ignorada', async () => {
    const nova = await criarCategoria(c.db, c.financeiro, { escopo: 'pj', tipo: 'despesa', nome: 'Temporária regra' } as never);
    const id = typeof nova === 'string' ? nova : (nova as { id: string }).id;
    await criarRegra(c.db, c.financeiro, { escopo: 'pj', texto: 'temporaria xyz', categoriaId: id });
    expect(await regraQueServe(c.db, 'pj', 'compra temporaria xyz', 'despesa')).not.toBeNull();
    await removerCategoria(c.db, c.financeiro, id);
    expect(await regraQueServe(c.db, 'pj', 'compra temporaria xyz', 'despesa')).toBeNull();
  });

  it('escolherRegra é pura: vence o texto mais longo', () => {
    const base = { categoriaId: 'c', subcategoriaId: null, tipo: 'despesa' as const, criadoEm: new Date(0) };
    const r = escolherRegra(
      [
        { ...base, id: 'a', texto: 'posto' },
        { ...base, id: 'b', texto: 'posto ipiranga' },
      ],
      'Posto Ipiranga 1',
      'despesa',
    );
    expect(r?.regraId).toBe('b');
    expect(MSG_REGRA_REPETIDA).toBe('Já existe uma regra para esse texto.');
  });
});
