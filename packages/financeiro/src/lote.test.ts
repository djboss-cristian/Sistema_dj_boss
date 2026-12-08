import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { conta as contaTabela, cupom, lancamento, pessoa, transacaoBancaria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import {
  criarCentroCusto,
  criarLancamento,
  duplicarLancamento,
  editarEmLote,
  marcarComoPago,
  faturasDoCartao,
  obterLancamento,
  PedidoInvalido,
  rateioDoLancamento,
} from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const despesa = (extra: Record<string, unknown> = {}) => ({
  tipo: 'despesa' as const,
  descricao: 'Internet (exemplo)',
  categoriaId: c.cat('Administrativo'),
  valorCentavos: 15000 as number | null,
  vencimento: '2026-12-10',
  caixaId: c.caixas.pj,
  formaPagamento: 'pix' as const,
  ...extra,
});
const novo = async (extra: Record<string, unknown> = {}) => (await criarLancamento(c.db, c.financeiro, despesa(extra))).ids[0]!;

describe('duplicar lançamento', () => {
  it('copia uma despesa paga como prevista, sem pagamento nem cupom', async () => {
    const id = await novo({ descricao: 'Aluguel do estúdio (exemplo)', contaId: c.contaPj, etiquetas: ['fixo'] });
    await marcarComoPago(c.db, c.financeiro, id, { dataPagamento: '2026-12-10' });
    const [cp] = await c.db
      .insert(cupom)
      .values({ caminho: 'cupons/exemplo-lote.jpg', hash: 'hash-lote-1', enviadoPor: c.financeiro.usuarioId } as never)
      .returning();
    await c.db.update(lancamento).set({ cupomId: cp!.id }).where(eq(lancamento.id, id));

    const copia = await duplicarLancamento(c.db, c.financeiro, id, '2026-12-20');
    expect(copia).not.toBe(id);
    const o = await obterLancamento(c.db, c.financeiro, id);
    const l = await obterLancamento(c.db, c.financeiro, copia);
    expect(l).toMatchObject({
      status: 'previsto',
      valorCentavos: o.valorCentavos,
      categoriaId: o.categoriaId,
      descricao: o.descricao,
      vencimento: '2026-12-20',
      dataPagamento: null,
      cupomId: null,
      pagoPorPessoaId: null,
      adiantamentoId: null,
      faturaPagaId: null,
    });
    expect(l.anexos).toHaveLength(0);
    expect(l.etiquetas).toEqual(['fixo']);
  });

  it('copia o rateio entre centros de custo', async () => {
    const a = await criarCentroCusto(c.db, c.financeiro, 'Centro A (lote)');
    const b = await criarCentroCusto(c.db, c.financeiro, 'Centro B (lote)');
    const id = await novo({
      valorCentavos: 10000,
      rateio: { modo: 'igual', destinos: [{ centroCustoId: a }, { centroCustoId: b }] },
    });
    const copia = await duplicarLancamento(c.db, c.financeiro, id);
    expect(copia).not.toBe(id);
    const partes = (await rateioDoLancamento(c.db, c.financeiro, copia)).destinos;
    expect(partes.map((d) => d.centroCustoId).sort()).toEqual([a, b].sort());
    expect(partes.reduce((t, d) => t + d.valorCentavos, 0)).toBe(10000);
  });

  it('duplica compra no cartão: nova compra com data de hoje, na fatura certa', async () => {
    const id = await novo({ descricao: 'Compra cartão (lote)', cartaoId: c.cartaoPj, formaPagamento: 'cartao_credito', valorCentavos: 4200 });
    const copia = await duplicarLancamento(c.db, c.financeiro, id, '2026-12-20');
    const l = await obterLancamento(c.db, c.financeiro, copia);
    expect(l).toMatchObject({ cartaoId: c.cartaoPj, dataCompra: '2026-12-20', valorCentavos: 4200, status: 'previsto' });
    const f = (await faturasDoCartao(c.db, c.financeiro, c.cartaoPj)).find((x) => x.id === l.faturaId);
    expect(f).toBeTruthy();
  });

  it('vendedor não duplica', async () => {
    const id = await novo();
    await expect(duplicarLancamento(c.db, c.vendedor, id)).rejects.toThrow(AcessoNegado);
  });
});

describe('editar vários lançamentos', () => {
  it('troca a categoria e pula o conciliado com o banco, dizendo o motivo', async () => {
    const [a, b, d] = [await novo(), await novo(), await novo()];
    const [ct] = await c.db.select({ id: contaTabela.id }).from(contaTabela).limit(1);
    await c.db.insert(transacaoBancaria).values({
      contaId: ct!.id,
      data: '2026-12-10',
      valorCentavos: -15000,
      descricao: 'Extrato fictício',
      lancamentoId: b,
      provedor: 'ofx',
      idExterno: 'fitid-lote-1',
      escopo: 'pj',
      importadoPor: c.financeiro.usuarioId,
    });
    const nova = c.cat('Equipamento');
    const r = await editarEmLote(c.db, c.financeiro, [a, b, d], { campo: 'categoria', categoriaId: nova, subcategoriaId: null });
    expect(r.alterados).toBe(2);
    expect(r.pulados).toHaveLength(1);
    expect(r.pulados[0]!.id).toBe(b);
    expect(r.pulados[0]!.motivo).not.toBe('');
    expect((await obterLancamento(c.db, c.financeiro, a)).categoriaId).toBe(nova);
    expect((await obterLancamento(c.db, c.financeiro, b)).categoriaId).toBe(c.cat('Administrativo'));
  });

  it('marcar como pago usa a conta de cada lançamento; sem conta é pulado', async () => {
    const comConta = await novo({ contaId: c.contaPj });
    const semConta = await novo();
    const r = await editarEmLote(c.db, c.financeiro, [comConta, semConta], { campo: 'status', status: 'pago', dataPagamento: '2026-12-11' });
    expect(r.alterados).toBe(1);
    expect(r.pulados.map((p) => p.id)).toEqual([semConta]);
    const l = await obterLancamento(c.db, c.financeiro, comConta);
    expect(l).toMatchObject({ status: 'pago', dataPagamento: '2026-12-11', contaId: c.contaPj });
    expect((await obterLancamento(c.db, c.financeiro, semConta)).status).toBe('previsto');
  });

  it('volta o pago para previsto, mas não o conciliado', async () => {
    const livre = await novo({ contaId: c.contaPj });
    const preso = await novo({ contaId: c.contaPj });
    await marcarComoPago(c.db, c.financeiro, livre, { dataPagamento: '2026-12-10' });
    await marcarComoPago(c.db, c.financeiro, preso, { dataPagamento: '2026-12-10' });
    await c.db.insert(transacaoBancaria).values({
      contaId: c.contaPj,
      data: '2026-12-10',
      valorCentavos: -15000,
      descricao: 'Extrato fictício 2',
      lancamentoId: preso,
      provedor: 'ofx',
      idExterno: 'fitid-lote-2',
      escopo: 'pj',
      importadoPor: c.financeiro.usuarioId,
    });
    const r = await editarEmLote(c.db, c.financeiro, [livre, preso], { campo: 'status', status: 'previsto' });
    expect(r.alterados).toBe(1);
    expect(r.pulados.map((p) => p.id)).toEqual([preso]);
    expect(await obterLancamento(c.db, c.financeiro, livre)).toMatchObject({ status: 'previsto', dataPagamento: null });
  });

  it('não volta para previsto o que já foi reembolsado a uma pessoa', async () => {
    const [p] = await c.db.insert(pessoa).values({ nomeCompleto: 'Pessoa Lote Exemplo', criadoPor: c.dono.usuarioId }).returning();
    const id = await novo({ contaId: c.contaPj });
    await marcarComoPago(c.db, c.financeiro, id, { dataPagamento: '2026-12-10' });
    await c.db.update(lancamento).set({ pagoPorPessoaId: p!.id }).where(eq(lancamento.id, id));
    const r = await editarEmLote(c.db, c.financeiro, [id], { campo: 'status', status: 'previsto' });
    expect(r.alterados).toBe(0);
    expect(r.pulados[0]!.motivo).toMatch(/reembolso/i);
    expect((await obterLancamento(c.db, c.financeiro, id)).status).toBe('pago');
  });

  it('id que não é uuid é pedido inválido, sem texto de banco', async () => {
    await expect(editarEmLote(c.db, c.financeiro, ['abc'], { campo: 'status', status: 'previsto' })).rejects.toThrow(PedidoInvalido);
  });

  it('erro de banco num item não vaza para o motivo', async () => {
    const r = await editarEmLote(c.db, c.financeiro, ['00000000-0000-4000-8000-000000000001'], { campo: 'status', status: 'previsto' });
    expect(r.pulados[0]!.motivo).not.toMatch(/failed query/i);
    expect(r.pulados[0]!.descricao).toBeTruthy();
  });

  it('troca o centro de custo e pula o que está dividido em rateio', async () => {
    const a = await criarCentroCusto(c.db, c.financeiro, 'Carro (lote)');
    const b = await criarCentroCusto(c.db, c.financeiro, 'Estúdio (lote)');
    const simples = await novo({ valorCentavos: 8000 });
    const dividido = await novo({ valorCentavos: 10000, rateio: { modo: 'igual', destinos: [{ centroCustoId: a }, { centroCustoId: b }] } });
    const r = await editarEmLote(c.db, c.financeiro, [simples, dividido], { campo: 'centroCusto', centroCustoId: a });
    expect(r.alterados).toBe(1);
    expect(r.pulados.map((p) => p.id)).toEqual([dividido]);
    expect((await obterLancamento(c.db, c.financeiro, simples)).centroCustoId).toBe(a);
    const tirar = await editarEmLote(c.db, c.financeiro, [simples], { campo: 'centroCusto', centroCustoId: null });
    expect(tirar.alterados).toBe(1);
    expect((await obterLancamento(c.db, c.financeiro, simples)).centroCustoId).toBeNull();
  });

  it('vendedor recebe AcessoNegado', async () => {
    const id = await novo();
    await expect(editarEmLote(c.db, c.vendedor, [id], { campo: 'status', status: 'previsto' })).rejects.toThrow(AcessoNegado);
  });

  it('mais de 200 ids, ou nenhum, é pedido inválido', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    await expect(editarEmLote(c.db, c.financeiro, ids, { campo: 'status', status: 'previsto' })).rejects.toThrow(PedidoInvalido);
    await expect(editarEmLote(c.db, c.financeiro, [], { campo: 'status', status: 'previsto' })).rejects.toThrow(PedidoInvalido);
  });
});
