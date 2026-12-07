import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, ne } from 'drizzle-orm';
import { mensagemDeErro } from '@djboss/db/teste';
import { evento, eventoParcela, lancamento } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { definirInicio, definirSaldoAbertura, fluxoDeCaixa, saldosPorCaixa } from '@djboss/financeiro';
import { criarEvento, definirParcelas, editarEvento, obterEvento } from './eventos';
import { marcarParcelaRecebida, marcarSemFinanceiro, parcelasParaMarcar, showsAntesDoInicio } from './inicio';
import { registrarRepasse } from './repasses';
import { importarSystemOne, sugerirColunas, reduzirTabela } from './system-one';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let show: string;
const HOJE = '2027-03-01';

beforeAll(async () => {
  c = await montarCenario();
  await definirInicio(c.db, c.dono, 'pj', '2027-03-01');
  await definirSaldoAbertura(c.db, c.dono, c.contaPj, 100000);
  // Vendido em janeiro: parcela 1 venceu antes do início, parcela 2 vence depois.
  show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show parcelado', cacheCentavos: 600000 });
  await definirParcelas(c.db, c.dono, show, [
    { vencimento: '2027-02-10', valorCentavos: 300000 },
    { vencimento: '2027-03-06', valorCentavos: 300000 },
  ]);
});
afterAll(() => c.fechar());

const ativos = () =>
  c.db
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.eventoId, show), ne(lancamento.status, 'cancelado')))
    .orderBy(lancamento.origemEvento, lancamento.parcelaNumero);
const parcela = async (numero: number) =>
  (await c.db.select().from(eventoParcela).where(and(eq(eventoParcela.eventoId, show), eq(eventoParcela.ativo, true)))).find(
    (p) => p.numero === numero,
  )!;
const saldoPj = async () => (await saldosPorCaixa(c.db, c.dono, 'pj')).find((s) => s.caixaId === c.caixas.pj)!.saldoCentavos;
const fluxo = () => fluxoDeCaixa(c.db, c.dono, { caixaId: c.caixas.pj, de: '2027-01-01', ate: '2027-04-01', hoje: HOJE });

describe('parcelas recebidas antes do controle', () => {
  it('lista os shows com parcela vencendo antes da data de início; só o administrador', async () => {
    await expect(parcelasParaMarcar(c.db, c.financeiro)).rejects.toThrow(AcessoNegado);
    const lista = await parcelasParaMarcar(c.db, c.dono);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ eventoId: show });
    expect(lista[0]!.parcelas.map((p) => [p.numero, p.total, p.vencimento, p.valorCentavos, p.recebida])).toEqual([
      [1, 2, '2027-02-10', 300000, false],
      [2, 2, '2027-03-06', 300000, false],
    ]);
  });

  it('parcela marcada não altera o saldo nem o fluxo, mas entra no faturamento do show', async () => {
    const saldoAntes = await saldoPj();
    const fluxoAntes = await fluxo();
    const p1 = await parcela(1);
    await expect(marcarParcelaRecebida(c.db, c.financeiro, p1.id, true)).rejects.toThrow(AcessoNegado);
    await marcarParcelaRecebida(c.db, c.dono, p1.id, true);

    const ls = await ativos();
    const marcados = ls.filter((l) => l.parcelaNumero === 1);
    expect(marcados.map((l) => [l.origemEvento, l.status, l.antesDoControle, l.dataPagamento === l.vencimento])).toEqual([
      ['cache', 'pago', true, true],
      ['comissao', 'pago', true, true],
    ]);
    expect(ls.filter((l) => l.parcelaNumero === 2).every((l) => l.status === 'previsto' && !l.antesDoControle)).toBe(true);

    expect(await saldoPj()).toBe(saldoAntes);
    const fluxoDepois = await fluxo();
    expect(fluxoDepois.saldoInicialCentavos).toBe(fluxoAntes.saldoInicialCentavos);
    // Antes: a parcela 1 (atrasada) estava prevista no mês atual; agora ela sai do fluxo inteiro.
    const mar = (f: typeof fluxoAntes) => f.meses.find((m) => m.mes === '2027-03-01')!;
    expect(mar(fluxoDepois).entradasRealizadas).toBe(0);
    expect(mar(fluxoDepois).entradasPrevistas).toBe(mar(fluxoAntes).entradasPrevistas - 300000);
    expect(fluxoDepois.meses.every((m) => m.entradasRealizadas === 0 && m.saidasRealizadas === 0)).toBe(true);

    // Faturamento do show: o cachê inteiro continua no show, com a parcela 1 recebida.
    const e = await obterEvento(c.db, c.dono, show);
    const caches = e.financeiro!.lancamentos.filter((l) => l.origemEvento === 'cache' && l.status !== 'cancelado');
    expect(caches.reduce((s, l) => s + (l.valorCentavos ?? 0), 0)).toBe(600000);
    expect(caches.map((l) => l.status).sort()).toEqual(['pago', 'previsto']);
  });

  it('marcar, desmarcar e marcar de novo mantém um lançamento só', async () => {
    const p1 = await parcela(1);
    const [antes] = (await ativos()).filter((l) => l.parcelaNumero === 1 && l.origemEvento === 'cache');
    await marcarParcelaRecebida(c.db, c.dono, p1.id, false);
    let ls = (await ativos()).filter((l) => l.parcelaNumero === 1);
    expect(ls.map((l) => [l.status, l.antesDoControle, l.dataPagamento])).toEqual([
      ['previsto', false, null],
      ['previsto', false, null],
    ]);
    await marcarParcelaRecebida(c.db, c.dono, p1.id, true);
    ls = (await ativos()).filter((l) => l.parcelaNumero === 1);
    expect(ls).toHaveLength(2);
    expect(ls.find((l) => l.origemEvento === 'cache')!.id).toBe(antes!.id);
    expect(ls.every((l) => l.status === 'pago' && l.antesDoControle)).toBe(true);
    const todos = await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, show), eq(lancamento.parcelaNumero, 1)));
    expect(todos).toHaveLength(2);
    expect((await parcelasParaMarcar(c.db, c.dono))[0]!.parcelas[0]!.recebida).toBe(true);
  });

  it('mudar só a parcela 2 (o financeiro, sem ser administrador) mantém a parcela 1 marcada e paga', async () => {
    const [cacheAntes] = (await ativos()).filter((l) => l.parcelaNumero === 1 && l.origemEvento === 'cache');
    await definirParcelas(c.db, c.financeiro, show, [
      { vencimento: '2027-02-10', valorCentavos: 300000 },
      { vencimento: '2027-03-13', valorCentavos: 300000 },
    ]);
    expect((await parcela(1)).recebidaAntesDoControle).toBe(true);
    const ls = await ativos();
    const p1 = ls.filter((l) => l.parcelaNumero === 1);
    expect(p1.map((l) => [l.origemEvento, l.status, l.antesDoControle])).toEqual([
      ['cache', 'pago', true],
      ['comissao', 'pago', true],
    ]);
    expect(p1.find((l) => l.origemEvento === 'cache')!.id).toBe(cacheAntes!.id);
    expect(ls.find((l) => l.parcelaNumero === 2 && l.origemEvento === 'cache')!.vencimento).toBe('2027-03-17');
    // Volta a data original da parcela 2 (o resto do teste conta com ela).
    await definirParcelas(c.db, c.financeiro, show, [
      { vencimento: '2027-02-10', valorCentavos: 300000 },
      { vencimento: '2027-03-06', valorCentavos: 300000 },
    ]);
    expect((await parcela(1)).recebidaAntesDoControle).toBe(true);
  });

  it('mudar a parcela marcada, voltar para à vista ou mudar o cachê é recusado', async () => {
    const msg = /desmarque a parcela recebida antes do controle/i;
    expect(
      await mensagemDeErro(
        definirParcelas(c.db, c.financeiro, show, [
          { vencimento: '2027-02-12', valorCentavos: 300000 },
          { vencimento: '2027-03-06', valorCentavos: 300000 },
        ]),
      ),
    ).toMatch(msg);
    expect(
      await mensagemDeErro(
        definirParcelas(c.db, c.financeiro, show, [
          { vencimento: '2027-02-10', valorCentavos: 250000 },
          { vencimento: '2027-03-06', valorCentavos: 350000 },
        ]),
      ),
    ).toMatch(msg);
    expect(await mensagemDeErro(definirParcelas(c.db, c.financeiro, show, []))).toMatch(msg);
    // Cachê novo: a soma das parcelas não bate (é preciso mudar as parcelas junto, o que a marca impede).
    expect(await mensagemDeErro(editarEvento(c.db, c.dono, show, { cacheCentavos: 700000 }))).toMatch(/soma das parcelas/i);
    expect((await parcela(1)).recebidaAntesDoControle).toBe(true);
    expect((await ativos()).filter((l) => l.parcelaNumero === 1).every((l) => l.status === 'pago' && l.antesDoControle)).toBe(true);
  });

  it('mudar a data de início depois de marcar não muda o saldo', async () => {
    const saldo = await saldoPj();
    await definirInicio(c.db, c.dono, 'pj', '2027-01-15');
    expect(await saldoPj()).toBe(saldo);
    await definirInicio(c.db, c.dono, 'pj', null);
    expect(await saldoPj()).toBe(saldo);
    await definirInicio(c.db, c.dono, 'pj', '2027-03-01');
    expect(await saldoPj()).toBe(saldo);
  });

  it('a parcela 2 segue como "a receber" normal e entra no repasse', async () => {
    const r = await registrarRepasse(c.db, c.dono, { quarta: '2027-03-10', dataRecebimento: '2027-03-10', valorRecebidoCentavos: 240000, eventoIds: [show] });
    expect(r.esperadoCentavos).toBe(240000);
    expect(await saldoPj()).toBe(100000 + 240000);
  });

  it('parcela já recebida num repasse não pode ser desmarcada', async () => {
    const p2 = await parcela(2);
    expect(await mensagemDeErro(marcarParcelaRecebida(c.db, c.dono, p2.id, false))).toMatch(/recebimento/i);
    expect(await mensagemDeErro(marcarParcelaRecebida(c.db, c.dono, p2.id, true))).toMatch(/recebimento/i);
  });
});

describe('shows inteiros antes da data de início', () => {
  it('viram histórico (sem financeiro) só com a confirmação do administrador', async () => {
    const antigo = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show antigo', data: '2027-01-09', cacheCentavos: 500000 });
    const lista = await showsAntesDoInicio(c.db, c.dono);
    expect(lista.map((s) => s.eventoId)).toEqual([antigo]);
    await expect(marcarSemFinanceiro(c.db, c.financeiro, [antigo])).rejects.toThrow(AcessoNegado);
    await marcarSemFinanceiro(c.db, c.dono, [antigo]);
    const [e] = await c.db.select().from(evento).where(eq(evento.id, antigo));
    expect(e!.semFinanceiro).toBe(true);
    const ls = await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, antigo), ne(lancamento.status, 'cancelado')));
    expect(ls).toHaveLength(0);
    expect(await showsAntesDoInicio(c.db, c.dono)).toEqual([]);
  });

  it('show à vista no sábado antes do início, com repasse na quarta depois, não entra (ainda vai ser recebido)', async () => {
    // Início: segunda 01/03/2027. Show no sábado 27/02; o repasse vence na quarta 03/03.
    const sabado = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show do sábado', data: '2027-02-27', cacheCentavos: 400000 });
    const vencimentos = (await c.db.select().from(lancamento).where(eq(lancamento.eventoId, sabado))).map((l) => l.vencimento);
    expect(vencimentos.length).toBeGreaterThan(0);
    expect(vencimentos.every((v) => v === '2027-03-03')).toBe(true);
    expect((await showsAntesDoInicio(c.db, c.dono)).map((s) => s.eventoId)).not.toContain(sabado);
    expect(await mensagemDeErro(marcarSemFinanceiro(c.db, c.dono, [sabado]))).toMatch(/inteiros antes da data de início/i);
    const [e] = await c.db.select().from(evento).where(eq(evento.id, sabado));
    expect(e!.semFinanceiro).toBe(false);
  });
});

describe('importação do System One', () => {
  it('o sinal pago vira a parcela 1 marcada', async () => {
    const tabela = [
      ['Código', 'Data', 'Evento', 'Cidade', 'UF', 'Status', 'Cachê', 'Sinal'],
      ['SO-900', '20/03/2027', 'Festa Fictícia', 'Cidade Fictícia', 'SP', 'Confirmado', '10.000,00', '3.000,00'],
    ];
    const mapa = sugerirColunas(reduzirTabela(tabela)[0]!);
    expect(mapa.sinal).toBe(7);
    const saldo = await saldoPj();
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'teste.csv', tabela, mapa, hoje: HOJE });
    const [e] = await c.db.select().from(evento).where(eq(evento.systemOneId, 'SO-900'));
    const ps = await c.db.select().from(eventoParcela).where(and(eq(eventoParcela.eventoId, e!.id), eq(eventoParcela.ativo, true))).orderBy(eventoParcela.numero);
    expect(ps.map((p) => [p.numero, p.valorCentavos, p.recebidaAntesDoControle])).toEqual([
      [1, 300000, true],
      [2, 700000, false],
    ]);
    const ls = await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, e!.id), eq(lancamento.parcelaNumero, 1)));
    expect(ls.every((l) => l.status === 'pago' && l.antesDoControle)).toBe(true);
    expect(await saldoPj()).toBe(saldo);
  });
});
