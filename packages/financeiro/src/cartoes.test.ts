import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado } from '@djboss/core';
import { mensagemDeErro } from '@djboss/db/teste';
import { evento } from '@djboss/db/schema';
import { montarCenario } from './teste-apoio';
import {
  avisosDoDia,
  criarCartao,
  editarCartao,
  faturasDoCartao,
  lancarCompraParcelada,
  lancarDebito,
  listarCartoes,
  obterLancamento,
  resumoFaturaAberta,
  saldosPorCaixa,
  criarLancamento,
} from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const novoCartao = (extra: Record<string, unknown> = {}) =>
  criarCartao(c.db, c.dono, {
    caixaId: c.caixas.pj,
    apelido: 'Cartão limite (exemplo)',
    bandeira: 'Exemplo',
    ultimosDigitos: '2222',
    diaFechamento: 10,
    diaVencimento: 20,
    ...extra,
  } as Parameters<typeof criarCartao>[2]);

const compra = (cartaoId: string, valorCentavos: number, extra: Record<string, unknown> = {}) => ({
  tipo: 'despesa' as const,
  descricao: 'Compra (exemplo)',
  categoriaId: c.cat('Administrativo'),
  valorCentavos,
  vencimento: '2027-01-15',
  dataCompra: '2027-01-15',
  caixaId: c.caixas.pj,
  cartaoId,
  formaPagamento: 'cartao_credito' as const,
  ...extra,
});

const saldo = async (caixaId: string) => (await saldosPorCaixa(c.db, c.dono)).find((s) => s.caixaId === caixaId)!.saldoCentavos;

describe('compra parcelada no cartão', () => {
  it('300,00 em 3x, comprada em 15/01 com fechamento dia 10: fevereiro, março e abril com 100,00', async () => {
    const id = await novoCartao({ ultimosDigitos: '3001' });
    const { ids } = await lancarCompraParcelada(c.db, c.financeiro, { ...compra(id, 30000), parcelas: 3 });
    expect(ids).toHaveLength(3);
    const faturas = (await faturasDoCartao(c.db, c.dono, id)).sort((a, b) => a.mesReferencia.localeCompare(b.mesReferencia));
    expect(faturas.map((f) => [f.mesReferencia, f.totalCentavos])).toEqual([
      ['2027-02-01', 10000],
      ['2027-03-01', 10000],
      ['2027-04-01', 10000],
    ]);
    const parcelas = await Promise.all(ids.map((i) => obterLancamento(c.db, c.dono, i)));
    expect(parcelas.map((p) => [p.parcelaNumero, p.parcelaTotal])).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it('exige o cartão e o vendedor não lança', async () => {
    await expect(
      lancarCompraParcelada(c.db, c.financeiro, { ...compra(undefined as unknown as string, 30000), cartaoId: null, parcelas: 3 }),
    ).rejects.toThrow(/cartão/i);
    await expect(lancarCompraParcelada(c.db, c.vendedor, { ...compra(c.cartaoPj, 30000), parcelas: 3 })).rejects.toThrow(AcessoNegado);
  });
});

describe('fatura aberta ao vivo e limite', () => {
  it('limite de 1.000,00 com 850,00 usados: 85% e alerta', async () => {
    const id = await novoCartao({ ultimosDigitos: '4001', limiteCentavos: 100000 });
    await criarLancamento(c.db, c.financeiro, compra(id, 85000, { dataCompra: '2027-03-05', vencimento: '2027-03-05' }));
    const r = await resumoFaturaAberta(c.db, c.dono, id, '2027-03-06');
    expect(r).toMatchObject({ totalCentavos: 85000, deShowsCentavos: 0, geralCentavos: 85000, usadoPct: 85, alerta: true });
    expect(r.faturaId).toBeTruthy();
  });

  it('abaixo do aviso não alerta; sem limite o percentual é nulo', async () => {
    const id = await novoCartao({ ultimosDigitos: '4002', limiteCentavos: 100000, alertaLimitePct: 90 });
    await criarLancamento(c.db, c.financeiro, compra(id, 85000, { dataCompra: '2027-03-05', vencimento: '2027-03-05' }));
    expect(await resumoFaturaAberta(c.db, c.dono, id, '2027-03-06')).toMatchObject({ usadoPct: 85, alerta: false });

    const semLimite = await novoCartao({ ultimosDigitos: '4003' });
    expect(await resumoFaturaAberta(c.db, c.dono, semLimite, '2027-03-06')).toMatchObject({
      faturaId: null,
      totalCentavos: 0,
      usadoPct: null,
      alerta: false,
    });
  });

  it('separa o que é de show do gasto geral, também no rateio', async () => {
    const id = await novoCartao({ ultimosDigitos: '4004', limiteCentavos: 500000 });
    const novoShow = async (nome: string, data: string) =>
      (
        await c.db
          .insert(evento)
          .values({ nome, data, cidade: 'Cidade Exemplo', status: 'verde', cacheCentavos: 500000, criadoPor: c.dono.usuarioId })
          .returning({ id: evento.id })
      )[0]!.id;
    const s1 = await novoShow('Show A (exemplo)', '2027-05-20');
    const s2 = await novoShow('Show B (exemplo)', '2027-05-21');
    const dia = { dataCompra: '2027-05-02', vencimento: '2027-05-02' };
    await criarLancamento(c.db, c.financeiro, compra(id, 20000, { ...dia, eventoId: s1 }));
    await criarLancamento(c.db, c.financeiro, compra(id, 5000, dia));
    await criarLancamento(
      c.db,
      c.financeiro,
      compra(id, 10000, { ...dia, rateio: { modo: 'igual', destinos: [{ eventoId: s1 }, { eventoId: s2 }] } }),
    );
    const r = await resumoFaturaAberta(c.db, c.dono, id, '2027-05-04');
    expect(r).toMatchObject({ totalCentavos: 35000, deShowsCentavos: 30000, geralCentavos: 5000 });
  });

  it('o limite usado conta as parcelas das faturas seguintes', async () => {
    const id = await novoCartao({ ultimosDigitos: '4005', limiteCentavos: 100000 });
    await lancarCompraParcelada(c.db, c.financeiro, { ...compra(id, 60000, { dataCompra: '2027-06-01', vencimento: '2027-06-01' }), parcelas: 3 });
    const r = await resumoFaturaAberta(c.db, c.dono, id, '2027-06-02');
    expect(r).toMatchObject({ totalCentavos: 20000, usadoPct: 60 });
  });

  it('o vendedor não vê o resumo', async () => {
    await expect(resumoFaturaAberta(c.db, c.vendedor, c.cartaoPj, '2027-03-06')).rejects.toThrow(AcessoNegado);
  });

  it('editar o cartão define limite, aviso e conta do débito; recusa conta de outro caixa', async () => {
    const id = await novoCartao({ ultimosDigitos: '4006' });
    await editarCartao(c.db, c.financeiro, id, { limiteCentavos: 250000, alertaLimitePct: 70, contaDebitoId: c.contaPj });
    const k = (await listarCartoes(c.db, c.dono)).find((x) => x.id === id)!;
    expect(k).toMatchObject({ limiteCentavos: 250000, alertaLimitePct: 70, contaDebitoId: c.contaPj });
    await expect(editarCartao(c.db, c.financeiro, id, { limiteCentavos: 0 })).rejects.toThrow(/limite/i);
    await expect(editarCartao(c.db, c.financeiro, id, { alertaLimitePct: 150 })).rejects.toThrow(/aviso/i);
    await expect(editarCartao(c.db, c.vendedor, id, { limiteCentavos: 1000 })).rejects.toThrow(AcessoNegado);
  });
});

describe('aviso de limite do cartão', () => {
  it('avisa uma vez por cartão e dia, com link para os cartões', async () => {
    const id = await novoCartao({ ultimosDigitos: '5001', limiteCentavos: 100000, apelido: 'Cartão aviso (exemplo)' });
    await criarLancamento(c.db, c.financeiro, compra(id, 90000, { dataCompra: '2027-07-02', vencimento: '2027-07-02' }));
    const avisos = (await avisosDoDia(c.db, c.dono, '2027-07-03')).filter((a) => a.chave.endsWith(`limite_cartao:${id}`));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ chave: `2027-07-03:limite_cartao:${id}`, url: '/financeiro/cartoes' });
    expect(avisos[0]!.titulo).toContain('Cartão aviso (exemplo)');
    expect(avisos[0]!.corpo).toContain('90%');
  });
});

describe('compra no débito', () => {
  it('sai do saldo da conta no dia e não passa por fatura', async () => {
    const id = await novoCartao({ ultimosDigitos: '6001', contaDebitoId: c.contaPj });
    const antes = await saldo(c.caixas.pj);
    const { ids } = await lancarDebito(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Cabo (exemplo)',
      categoriaId: c.cat('Administrativo'),
      valorCentavos: 7000,
      vencimento: '2027-08-09',
      cartaoId: id,
    });
    const l = await obterLancamento(c.db, c.dono, ids[0]!);
    expect(l).toMatchObject({
      formaPagamento: 'cartao_debito',
      status: 'pago',
      dataPagamento: '2027-08-09',
      contaId: c.contaPj,
      cartaoId: null,
      faturaId: null,
    });
    expect(await saldo(c.caixas.pj)).toBe(antes - 7000);
  });

  it('cartão sem débito cadastrado dá erro claro', async () => {
    const id = await novoCartao({ ultimosDigitos: '6002' });
    const erro = await mensagemDeErro(
      lancarDebito(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: 'Cabo (exemplo)',
        categoriaId: c.cat('Administrativo'),
        valorCentavos: 7000,
        vencimento: '2027-08-09',
        cartaoId: id,
      }),
    );
    expect(erro).toBe('Esse cartão não tem débito cadastrado');
  });

  it('o vendedor não lança', async () => {
    await expect(
      lancarDebito(c.db, c.vendedor, {
        tipo: 'despesa',
        descricao: 'x',
        categoriaId: c.cat('Administrativo'),
        valorCentavos: 100,
        vencimento: '2027-08-09',
        cartaoId: c.cartaoPj,
      }),
    ).rejects.toThrow(AcessoNegado);
  });
});
