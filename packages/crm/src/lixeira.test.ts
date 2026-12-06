import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado, apagar, restaurar } from '@djboss/core';
import { criarEvento } from '@djboss/eventos';
import { montarCenario } from '../../eventos/src/teste-apoio';
import { clienteDaCarteira, criarCliente, listarClientes, opcoesDeCliente } from './clientes';
import { minhasVendas } from './comissoes';
import { criarMetaVendedor, minhasMetas } from './metas-vendedor';
import { criarNegociacao, listarFunil, negociacoesDoCliente } from './funil';

// CRM: o que está na lixeira não aparece nem soma nas vendas e metas do vendedor.
let c: Awaited<ReturnType<typeof montarCenario>>;
const HOJE = '2027-03-20';
let casa: string;
let semShow: string;
let show: string;
let negociacao: string;
beforeAll(async () => {
  c = await montarCenario();
  casa = await criarCliente(c.db, c.vendedor, { nome: 'Casa Exemplo', cidade: 'Curitiba', uf: 'PR' });
  semShow = await criarCliente(c.db, c.vendedor, { nome: 'Bar Exemplo', cidade: 'Curitiba', uf: 'PR' });
  show = await criarEvento(c.db, c.dono, { nome: 'Baile Exemplo', data: '2027-03-06', cidade: 'Curitiba', clienteId: casa, cacheCentavos: 1_000_000, status: 'verde' });
  await criarEvento(c.db, c.dono, { nome: 'Festa Exemplo', data: '2027-03-13', cidade: 'Curitiba', clienteId: casa, cacheCentavos: 500_000, status: 'verde' });
  negociacao = await criarNegociacao(c.db, c.vendedor, { clienteId: semShow, titulo: 'Proposta exemplo', valorCentavos: 300_000 });
  await criarMetaVendedor(c.db, c.dono, { vendedorId: c.vendedor.usuarioId, tipo: 'shows', alvo: 5, periodo: 'anual', referencia: '2027' });
});
afterAll(() => c.fechar());

describe('apagado não soma (CRM)', () => {
  it('show apagado sai de minhasVendas (vendasDaCarteira) e do progresso das metas', async () => {
    const vendas = await minhasVendas(c.db, c.vendedor, { periodo: 'tudo', hoje: HOJE });
    expect(vendas.totaisAno).toMatchObject({ shows: 2, vendidoCentavos: 1_500_000 });
    expect((await minhasMetas(c.db, c.vendedor, HOJE)).ativas[0]!.progresso).toBe(2);

    const { lote } = await apagar(c.db, c.dono, 'evento', show);
    const depois = await minhasVendas(c.db, c.vendedor, { periodo: 'tudo', hoje: HOJE });
    expect(depois.totaisAno).toMatchObject({ shows: 1, vendidoCentavos: 500_000 });
    expect(depois.vendas.some((v) => v.eventoId === show)).toBe(false);
    expect((await minhasMetas(c.db, c.vendedor, HOJE)).ativas[0]!.progresso).toBe(1);

    await restaurar(c.db, c.dono, lote);
    expect((await minhasVendas(c.db, c.vendedor, { periodo: 'tudo', hoje: HOJE })).totaisAno.shows).toBe(2);
  });

  it('negociação apagada sai do funil e da ficha do cliente', async () => {
    const noFunil = async () => (await listarFunil(c.db, c.vendedor)).flatMap((e) => e.negociacoes).some((n) => n.id === negociacao);
    expect(await noFunil()).toBe(true);
    const { lote } = await apagar(c.db, c.vendedor, 'negociacao', negociacao);
    expect(await noFunil()).toBe(false);
    expect((await negociacoesDoCliente(c.db, c.vendedor, semShow)).some((n) => n.id === negociacao)).toBe(false);
    await restaurar(c.db, c.vendedor, lote);
    expect(await noFunil()).toBe(true);
  });

  it('cliente apagado (com as negociações) sai da lista e das opções; com show na agenda não apaga', async () => {
    await expect(apagar(c.db, c.vendedor, 'cliente', casa)).rejects.toThrow('Este cliente tem shows na agenda');
    const { lote } = await apagar(c.db, c.vendedor, 'cliente', semShow);
    expect((await listarClientes(c.db, c.vendedor)).some((x) => x.id === semShow)).toBe(false);
    expect((await opcoesDeCliente(c.db, c.vendedor)).some((x) => x.id === semShow)).toBe(false);
    await expect(clienteDaCarteira(c.db, c.vendedor, semShow)).rejects.toThrow('Este cliente está na lixeira.');
    expect((await listarFunil(c.db, c.vendedor)).flatMap((e) => e.negociacoes).some((n) => n.id === negociacao)).toBe(false);

    await restaurar(c.db, c.vendedor, lote);
    expect((await listarClientes(c.db, c.vendedor)).some((x) => x.id === semShow)).toBe(true);
    expect((await listarFunil(c.db, c.vendedor)).flatMap((e) => e.negociacoes).some((n) => n.id === negociacao)).toBe(true);
  });

  it('vendedor não apaga lançamento (sem Financeiro)', async () => {
    await expect(apagar(c.db, c.vendedor, 'lancamento', show)).rejects.toBeInstanceOf(AcessoNegado);
  });
});
