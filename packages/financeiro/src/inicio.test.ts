import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, ne } from 'drizzle-orm';
import { mensagemDeErro } from '@djboss/db/teste';
import { lancamento } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import {
  criarConta,
  criarLancamento,
  definirInicio,
  definirSaldoAbertura,
  faturasDoCartao,
  fluxoDeCaixa,
  ITENS_CONFIGURACAO,
  lerConfiguracao,
  lerInicio,
  registrarFaturaAnterior,
  saldosDeAbertura,
  saldosPorCaixa,
} from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const saldoPj = async () => (await saldosPorCaixa(c.db, c.dono, 'pj')).find((s) => s.caixaId === c.caixas.pj)!.saldoCentavos;

describe('sem exemplos', () => {
  it('o seed de produção não contém "(exemplo)" nem textos de exemplo', () => {
    const texto = JSON.stringify(ITENS_CONFIGURACAO);
    expect(texto).not.toMatch(/\(exemplo\)/i);
    expect(texto).not.toMatch(/EXEMPLO:/);
    expect(texto).not.toContain('Christian');
  });

  it('riders, room list e nome para documentos começam vazios ("a preencher")', async () => {
    expect(await lerConfiguracao(c.db, 'rider_camarim')).toBe('');
    expect(await lerConfiguracao(c.db, 'room_list')).toEqual([]);
    expect(await lerConfiguracao(c.db, 'nome_documentos')).toBe('');
  });
});

describe('data de início e saldo de abertura', () => {
  it('a data de início usa a Configuração (vazio = desde sempre); só o administrador define', async () => {
    expect(await lerInicio(c.db, 'pj')).toBeNull();
    await expect(definirInicio(c.db, c.financeiro, 'pj', '2027-01-01')).rejects.toThrow(AcessoNegado);
    await definirInicio(c.db, c.dono, 'pj', '2027-01-01');
    expect(await lerInicio(c.db, 'pj')).toBe('2027-01-01');
    expect(await lerConfiguracao(c.db, 'data_inicio_pj')).toBe('2027-01-01');
    expect(await lerInicio(c.db, 'pf')).toBeNull();
  });

  it('o saldo com abertura de 1.000,00 e um pago de 200,00 dá 1.200,00', async () => {
    await definirSaldoAbertura(c.db, c.dono, c.contaPj, 100000);
    expect(await saldoPj()).toBe(100000);
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'receita',
      descricao: 'Receita fictícia',
      categoriaId: c.cat('Outras receitas'),
      valorCentavos: 20000,
      vencimento: '2027-01-10',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
      pago: true,
      dataPagamento: '2027-01-10',
    });
    expect(await saldoPj()).toBe(120000);
  });

  it('gravar de novo troca o valor (um saldo por conta); pode ser negativo', async () => {
    await definirSaldoAbertura(c.db, c.dono, c.contaPj, -5000);
    expect(await saldoPj()).toBe(15000);
    await definirSaldoAbertura(c.db, c.dono, c.contaPj, 100000);
    const lista = await saldosDeAbertura(c.db, c.dono);
    expect(lista.filter((s) => s.contaId === c.contaPj)).toEqual([
      expect.objectContaining({ valorCentavos: 100000, data: '2027-01-01', escopo: 'pj' }),
    ]);
  });

  it('o fluxo de caixa começa com o saldo de abertura, na data dele', async () => {
    const antes = await fluxoDeCaixa(c.db, c.dono, { caixaId: c.caixas.pj, de: '2027-02-01', ate: '2027-02-01', hoje: '2027-01-15' });
    expect(antes.saldoInicialCentavos).toBe(120000);
    const f = await fluxoDeCaixa(c.db, c.dono, { caixaId: c.caixas.pj, de: '2026-12-01', ate: '2027-01-01', hoje: '2027-01-15' });
    expect(f.saldoInicialCentavos).toBe(0);
    expect(f.meses.map((m) => [m.mes, m.aberturaCentavos, m.entradasRealizadas, m.saldoFinal])).toEqual([
      ['2026-12-01', 0, 0, 0],
      ['2027-01-01', 100000, 20000, 120000],
    ]);
  });

  it('sem data de início não há saldo de abertura; só o administrador grava', async () => {
    const contaPf = await criarConta(c.db, c.dono, { caixaId: c.caixas.pf, banco: 'Banco Fictício', apelido: 'Conta PF', ultimosDigitos: '0002' });
    expect(await mensagemDeErro(definirSaldoAbertura(c.db, c.dono, contaPf, 1000))).toMatch(/data de início/i);
    await expect(definirSaldoAbertura(c.db, c.financeiro, c.contaPj, 1000)).rejects.toThrow(AcessoNegado);
  });

  it('mudar a data de início leva junto a data dos saldos de abertura, sem mudar o saldo', async () => {
    await definirInicio(c.db, c.dono, 'pj', '2027-01-05');
    expect((await saldosDeAbertura(c.db, c.dono)).find((s) => s.contaId === c.contaPj)!.data).toBe('2027-01-05');
    expect(await saldoPj()).toBe(120000);
  });
});

describe('fatura anterior ao controle', () => {
  it('vira um lançamento único na fatura do cartão; gravar de novo atualiza o valor', async () => {
    await expect(registrarFaturaAnterior(c.db, c.financeiro, c.cartaoPj, 50000, '2027-01-10')).rejects.toThrow(AcessoNegado);
    const id = await registrarFaturaAnterior(c.db, c.dono, c.cartaoPj, 50000, '2027-01-10');
    const id2 = await registrarFaturaAnterior(c.db, c.dono, c.cartaoPj, 65000, '2027-01-10');
    expect(id2).toBe(id);
    const ls = await c.db
      .select()
      .from(lancamento)
      .where(and(eq(lancamento.cartaoId, c.cartaoPj), eq(lancamento.descricao, 'Fatura anterior ao controle'), ne(lancamento.status, 'cancelado')));
    expect(ls).toHaveLength(1);
    expect(ls[0]).toMatchObject({ valorCentavos: 65000, vencimento: '2027-01-10', antesDoControle: true });
    const [f] = (await faturasDoCartao(c.db, c.dono, c.cartaoPj)).filter((x) => x.vencimento === '2027-01-10');
    expect(f!.totalCentavos).toBe(65000);
    // A fatura aberta sai do caixa no vencimento; o saldo realizado não muda.
    expect(await saldoPj()).toBe(120000);
    const fl = await fluxoDeCaixa(c.db, c.dono, { caixaId: c.caixas.pj, de: '2027-01-01', ate: '2027-01-01', hoje: '2027-01-02' });
    expect(fl.meses[0]!.saidasPrevistas).toBe(65000);
  });

  it('a compra fica antes do início do controle, mesmo quando a fatura fecha depois dele', async () => {
    // Início PJ em 05/01/2027; a fatura que vence em 10/02 fecha em 03/02. A data da compra é a
    // menor entre o fechamento − 1 (02/02) e o início − 1 (04/01): não cai no 1º mês controlado.
    const id = await registrarFaturaAnterior(c.db, c.dono, c.cartaoPj, 70000, '2027-02-10');
    const [l] = await c.db.select().from(lancamento).where(eq(lancamento.id, id));
    expect(l).toMatchObject({ dataCompra: '2027-01-04', vencimento: '2027-02-10', valorCentavos: 70000 });
    expect(l!.competencia.startsWith('2027-01')).toBe(true);
    // Volta para a fatura de janeiro (o resto do arquivo conta com ela).
    await registrarFaturaAnterior(c.db, c.dono, c.cartaoPj, 65000, '2027-01-10');
  });
});
