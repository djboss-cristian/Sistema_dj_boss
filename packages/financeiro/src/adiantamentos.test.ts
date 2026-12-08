import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { pessoa, transacaoBancaria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import { conciliacao } from './conciliacao';
import { importarTransacoes } from './importacao';
import { criarConta } from './cadastros';
import {
  acertarAdiantamento,
  criarAdiantamento,
  custoMensal,
  gastosDoAdiantamento,
  lancarGastoDoAdiantamento,
  listarAdiantamentos,
  saldosPorCaixa,
  situacaoDoAdiantamento,
} from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
let ana: string;
beforeAll(async () => {
  c = await montarCenario();
  const [p] = await c.db.insert(pessoa).values({ nomeCompleto: 'Ana Exemplo', criadoPor: c.dono.usuarioId }).returning();
  ana = p!.id;
});
afterAll(() => c.fechar());

const saldoPj = async () => (await saldosPorCaixa(c.db, c.dono, 'pj')).find((s) => s.caixaId === c.caixas.pj)!.saldoCentavos;
const novo = (extra: Record<string, unknown> = {}) =>
  criarAdiantamento(c.db, c.financeiro, {
    pessoaId: ana,
    caixaId: c.caixas.pj,
    contaId: c.contaPj,
    valorCentavos: 180000,
    data: '2026-12-01',
    descricao: 'Viagem de exemplo',
    ...extra,
  });
const gasto = (id: string, valorCentavos: number, extra: Record<string, unknown> = {}) =>
  lancarGastoDoAdiantamento(c.db, c.financeiro, id, {
    descricao: 'Hotel (exemplo)',
    categoriaId: c.cat('Administrativo'),
    valorCentavos,
    data: '2026-12-03',
    ...extra,
  });

describe('adiantamento de viagem', () => {
  it('gastos abatem e sobra a devolver', async () => {
    const id = await novo();
    await gasto(id, 100000);
    await gasto(id, 31000);
    const s = await situacaoDoAdiantamento(c.db, c.financeiro, id);
    expect(s).toMatchObject({ id, pessoaNome: 'Ana Exemplo', valorCentavos: 180000, gastoCentavos: 131000, saldoCentavos: 49000, situacao: 'a_devolver', acertado: false });
    const gastos = await gastosDoAdiantamento(c.db, c.financeiro, id);
    expect(gastos.map((g) => g.valorCentavos).sort((x, y) => x - y)).toEqual([31000, 100000]);
    const lista = await listarAdiantamentos(c.db, c.financeiro, 'pj');
    expect(lista.find((x) => x.id === id)?.situacao).toBe('a_devolver');
    expect(await listarAdiantamentos(c.db, c.financeiro, 'pf')).toEqual([]);
  });

  it('gastos passam e falta completar', async () => {
    const id = await novo({ valorCentavos: 100000 });
    await gasto(id, 120000);
    const s = await situacaoDoAdiantamento(c.db, c.financeiro, id);
    expect(s).toMatchObject({ saldoCentavos: -20000, situacao: 'a_completar' });
  });

  it('o adiantamento não é despesa', async () => {
    const antes = (await custoMensal(c.db, c.dono, '2026-12', 'pj')).totalCentavos;
    const id = await novo({ valorCentavos: 50000 });
    expect((await custoMensal(c.db, c.dono, '2026-12', 'pj')).totalCentavos).toBe(antes);
    await gasto(id, 12345);
    expect((await custoMensal(c.db, c.dono, '2026-12', 'pj')).totalCentavos).toBe(antes + 12345);
  });

  it('o gasto é despesa paga em dinheiro, sem conta, com o caixa e o centro do adiantamento', async () => {
    const id = await novo({ valorCentavos: 10000 });
    await gasto(id, 2500);
    const [g] = await gastosDoAdiantamento(c.db, c.financeiro, id);
    expect(g).toMatchObject({ valorCentavos: 2500, data: '2026-12-03', descricao: 'Hotel (exemplo)' });
  });

  it('acertado não aceita gasto', async () => {
    const id = await novo({ valorCentavos: 30000 });
    await gasto(id, 10000);
    await acertarAdiantamento(c.db, c.financeiro, id, { data: '2026-12-05', contaId: c.contaPj });
    await expect(gasto(id, 1000)).rejects.toThrow('Esse adiantamento já foi acertado.');
    await expect(acertarAdiantamento(c.db, c.financeiro, id, { data: '2026-12-06', contaId: c.contaPj })).rejects.toThrow('Esse adiantamento já foi acertado.');
    const s = await situacaoDoAdiantamento(c.db, c.financeiro, id);
    expect(s).toMatchObject({ acertado: true, gastoCentavos: 10000, saldoCentavos: 20000 });
  });

  it('o saldo da conta cai na entrega e volta com a devolução; gastos não mexem nele', async () => {
    const base = await saldoPj();
    const id = await novo({ valorCentavos: 180000 });
    expect(await saldoPj()).toBe(base - 180000);
    await gasto(id, 131000);
    expect(await saldoPj()).toBe(base - 180000);
    await acertarAdiantamento(c.db, c.financeiro, id, { data: '2026-12-08', contaId: c.contaPj });
    expect(await saldoPj()).toBe(base - 131000);
  });

  it('o complemento tira da conta; saldo zero só marca acertado', async () => {
    const base = await saldoPj();
    const id = await novo({ valorCentavos: 100000 });
    await gasto(id, 120000);
    await acertarAdiantamento(c.db, c.financeiro, id, { data: '2026-12-08', contaId: c.contaPj });
    expect(await saldoPj()).toBe(base - 120000);

    const base2 = await saldoPj();
    const id2 = await novo({ valorCentavos: 40000 });
    await gasto(id2, 40000);
    await acertarAdiantamento(c.db, c.financeiro, id2, { data: '2026-12-08', contaId: c.contaPj });
    expect(await saldoPj()).toBe(base2 - 40000);
    expect(await situacaoDoAdiantamento(c.db, c.financeiro, id2)).toMatchObject({ acertado: true, situacao: 'zerado', saldoCentavos: 0 });
  });

  it('recusa conta de outro caixa e pede permissão de editar', async () => {
    const contaPf = await criarConta(c.db, c.dono, { caixaId: c.caixas.pf, banco: 'Banco Exemplo', apelido: 'Conta PF', ultimosDigitos: '0002' });
    await expect(novo({ contaId: contaPf })).rejects.toThrow('A conta escolhida é de outro caixa.');
    const id = await novo({ valorCentavos: 1000 });
    await expect(acertarAdiantamento(c.db, c.financeiro, id, { data: '2026-12-08', contaId: contaPf })).rejects.toThrow('A conta escolhida é de outro caixa.');
    expect((await situacaoDoAdiantamento(c.db, c.financeiro, id)).acertado).toBe(false);
    await expect(situacaoDoAdiantamento(c.db, c.vendedor, id)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(gasto(id, 100)).resolves.toBeTruthy();
    await expect(lancarGastoDoAdiantamento(c.db, c.leitor, id, { descricao: 'x', categoriaId: c.cat('Administrativo'), valorCentavos: 100, data: '2026-12-03' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(criarAdiantamento(c.db, c.leitor, { pessoaId: ana, caixaId: c.caixas.pj, contaId: c.contaPj, valorCentavos: 100, data: '2026-12-03', descricao: 'x' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(gasto(id, 0)).rejects.toThrow();
  });
});

describe('adiantamento e banco', () => {
  const importar = (idExterno: string, data: string, valorCentavos: number) =>
    importarTransacoes(c.db, c.financeiro, {
      provedor: 'ofx',
      escopo: 'pj',
      contaId: c.contaPj,
      transacoes: [{ idExterno, data, descricao: 'Movimento exemplo', valorCentavos }],
    });
  const doBanco = async (idExterno: string) => {
    const [t] = await c.db.select().from(transacaoBancaria).where(eq(transacaoBancaria.idExterno, idExterno));
    return t!;
  };

  it('débito do banco concilia com o adiantamento', async () => {
    const id = await novo({ valorCentavos: 77700, data: '2026-11-10' });
    await importar('adi-1', '2026-11-12', -77700);
    const t = await doBanco('adi-1');
    expect(t).toMatchObject({ adiantamentoId: id, classe: 'conciliada', lancamentoId: null });
    const conc = await conciliacao(c.db, c.financeiro, { escopo: 'pj', de: '2026-11-01', ate: '2026-11-30' });
    expect(conc.movimentosSemLancamento.find((m) => m.id === t.id)).toBeUndefined();
  });

  it('não liga com valor diferente, data longe ou dois adiantamentos iguais', async () => {
    await novo({ valorCentavos: 55500, data: '2026-10-10' });
    await importar('adi-2', '2026-10-10', -55501);
    await importar('adi-3', '2026-10-20', -55500);
    expect((await doBanco('adi-2')).adiantamentoId).toBeNull();
    expect((await doBanco('adi-3')).adiantamentoId).toBeNull();
    await novo({ valorCentavos: 33300, data: '2026-09-10' });
    await novo({ valorCentavos: 33300, data: '2026-09-11' });
    await importar('adi-4', '2026-09-10', -33300);
    expect((await doBanco('adi-4')).adiantamentoId).toBeNull();
  });

  it('devolução (crédito) e complemento (débito) do acerto também conciliam', async () => {
    const id = await novo({ valorCentavos: 90000, data: '2026-08-01' });
    await gasto(id, 60000);
    await acertarAdiantamento(c.db, c.financeiro, id, { data: '2026-08-10', contaId: c.contaPj });
    await importar('adi-5', '2026-08-11', 30000);
    expect((await doBanco('adi-5')).adiantamentoId).toBe(id);

    const id2 = await novo({ valorCentavos: 10000, data: '2026-07-01' });
    await gasto(id2, 25000);
    await acertarAdiantamento(c.db, c.financeiro, id2, { data: '2026-07-10', contaId: c.contaPj });
    await importar('adi-6', '2026-07-09', -15000);
    expect((await doBanco('adi-6')).adiantamentoId).toBe(id2);
    // O mesmo débito do complemento não liga duas vezes.
    await importar('adi-7', '2026-07-10', -15000);
    expect((await doBanco('adi-7')).adiantamentoId).toBeNull();
  });

  it('movimento que já estava no banco liga quando o adiantamento é criado depois', async () => {
    await importar('adi-8', '2026-06-05', -44400);
    expect((await doBanco('adi-8')).adiantamentoId).toBeNull();
    const id = await novo({ valorCentavos: 44400, data: '2026-06-04' });
    expect((await doBanco('adi-8')).adiantamentoId).toBe(id);
  });
});
