import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { transacaoBancaria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { conciliacao, importarTransacoes } from '@djboss/financeiro';
import { criarEvento, definirParcelas } from './eventos';
import { cancelarRepasse, creditoParaQuarta, parcelasParaQuarta, quartasDeRepasse, registrarRepasse } from './repasses';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let show: string;
let esperado: number;
const quarta = '2027-03-10';

const credito = (idExterno: string, data: string, valorCentavos: number, descricao = 'Crédito exemplo') => ({
  idExterno,
  data,
  descricao,
  valorCentavos,
});

beforeAll(async () => {
  c = await montarCenario();
  show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show do banco' });
  esperado = (await quartasDeRepasse(c.db, c.financeiro)).find((q) => q.quarta === quarta)!.esperadoCentavos;
  await importarTransacoes(c.db, c.financeiro, {
    provedor: 'ofx',
    escopo: 'pj',
    contaId: c.contaPj,
    transacoes: [
      credito('rb-fora', '2027-02-20', esperado), // fora da janela da quarta
      credito('rb-debito', '2027-03-10', -esperado), // saída, não é depósito
      credito('rb-perto', '2027-03-10', esperado - 5000), // valor parecido
      credito('rb-certo', '2027-03-11', esperado, 'TED agência exemplo'),
    ],
  });
});
afterAll(() => c.fechar());

const transacao = async (id: string) => (await c.db.select().from(transacaoBancaria).where(eq(transacaoBancaria.idExterno, id)))[0]!;

describe('crédito do banco no recebimento de quarta', () => {
  it('sugere o crédito com o valor esperado, perto da quarta', async () => {
    const s = await creditoParaQuarta(c.db, c.financeiro, quarta, esperado);
    expect(s).toMatchObject({ descricao: 'TED agência exemplo', valorCentavos: esperado, diferencaCentavos: 0, data: '2027-03-11' });
  });

  it('sem o valor exato, sugere o mais próximo e mostra a diferença', async () => {
    const s = await creditoParaQuarta(c.db, c.financeiro, quarta, esperado + 1000);
    expect(s).toMatchObject({ valorCentavos: esperado, diferencaCentavos: -1000 });
    expect(await creditoParaQuarta(c.db, c.financeiro, quarta, esperado * 3)).toBeNull();
  });

  it('confirmar registra o recebimento ligado ao crédito, com o valor e a data do banco', async () => {
    const t = await transacao('rb-certo');
    const r = await registrarRepasse(c.db, c.financeiro, {
      quarta,
      dataRecebimento: quarta,
      valorRecebidoCentavos: 1,
      eventoIds: [show],
      transacaoId: t.id,
    });
    expect(r.diferencaCentavos).toBe(0);
    const ligada = await transacao('rb-certo');
    expect(ligada).toMatchObject({ repasseId: r.id, classe: 'conciliada' });
    // O crédito já usado não é sugerido de novo, e a conciliação não acusa nada desse recebimento.
    const outra = await creditoParaQuarta(c.db, c.financeiro, quarta, esperado);
    expect(outra?.descricao).not.toBe('TED agência exemplo');
    const conc = await conciliacao(c.db, c.financeiro, { escopo: 'pj', de: '2027-03-01', ate: '2027-03-31' });
    expect(conc.recebimentosSemMovimento).toEqual([]);
    expect(conc.movimentosSemLancamento.map((x) => x.descricao)).not.toContain('TED agência exemplo');
  });

  it('o mesmo crédito não serve para dois recebimentos, e o show não recebe duas vezes', async () => {
    const t = await transacao('rb-certo');
    const outroShow = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Outro show', data: '2027-03-07' });
    await expect(
      registrarRepasse(c.db, c.financeiro, { quarta, dataRecebimento: quarta, valorRecebidoCentavos: 1, eventoIds: [outroShow], transacaoId: t.id }),
    ).rejects.toThrow(/já está ligado/);
    await expect(
      registrarRepasse(c.db, c.financeiro, { quarta, dataRecebimento: quarta, valorRecebidoCentavos: 1, eventoIds: [show], transacaoId: (await transacao('rb-perto')).id }),
    ).rejects.toThrow(/já tem recebimento/);
    // Nada ficou ligado pela tentativa que falhou.
    expect((await transacao('rb-perto')).repasseId).toBeNull();
  });

  it('não aceita débito como depósito', async () => {
    const outro = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Terceiro show', data: '2027-03-13' });
    await expect(
      registrarRepasse(c.db, c.financeiro, {
        quarta: '2027-03-17',
        dataRecebimento: '2027-03-17',
        valorRecebidoCentavos: 1,
        eventoIds: [outro],
        transacaoId: (await transacao('rb-debito')).id,
      }),
    ).rejects.toThrow(/crédito/);
  });

  it('cancelar o recebimento devolve o crédito para conferir; registrado sem banco aparece na conciliação', async () => {
    const t = await transacao('rb-certo');
    await cancelarRepasse(c.db, c.financeiro, t.repasseId!, 'Teste');
    expect(await transacao('rb-certo')).toMatchObject({ repasseId: null, classe: 'pendente' });
    await registrarRepasse(c.db, c.financeiro, { quarta, dataRecebimento: quarta, valorRecebidoCentavos: esperado, eventoIds: [show] });
    const conc = await conciliacao(c.db, c.financeiro, { escopo: 'pj', de: '2027-03-01', ate: '2027-03-31' });
    expect(conc.recebimentosSemMovimento.map((r) => r.valorRecebidoCentavos)).toEqual([esperado]);
  });

  it('parcelas do CRM na janela da quarta entram na sugestão, e o crédito diz qual valor paga', async () => {
    const parcelado = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Parcelado', data: '2027-03-08', cacheCentavos: 200_000 });
    await definirParcelas(c.db, c.dono, parcelado, [
      { vencimento: '2027-03-10', valorCentavos: 100_000 },
      { vencimento: '2027-04-10', valorCentavos: 100_000 },
    ]);
    await importarTransacoes(c.db, c.financeiro, {
      provedor: 'ofx',
      escopo: 'pj',
      contaId: c.contaPj,
      // Valor sem par exato: não é auto-conciliado com os lançamentos da parcela.
      transacoes: [credito('rb-parcela', '2027-03-10', 105_000, 'PIX parcela exemplo')],
    });
    const parcelas = await parcelasParaQuarta(c.db, c.financeiro, quarta);
    expect(parcelas.map((p) => p.valorCentavos)).toContain(100_000);
    // O crédito de 105.000 está a 5% da parcela de 100.000: é sugerido para ela.
    const s = await creditoParaQuarta(c.db, c.financeiro, quarta, [{ valorCentavos: 100_000 }]);
    expect(s).toMatchObject({ descricao: 'PIX parcela exemplo', esperadoCentavos: 100_000, diferencaCentavos: 5_000 });
    // Com vários valores esperados, o de valor exato ganha do aproximado.
    const exato = await creditoParaQuarta(c.db, c.financeiro, quarta, [{ valorCentavos: esperado }, { valorCentavos: 100_000 }]);
    expect(exato).toMatchObject({ esperadoCentavos: esperado, diferencaCentavos: 0 });
  });

  it('parcela fora da janela não entra, e quem não tem Financeiro não vê', async () => {
    const parcelas = await parcelasParaQuarta(c.db, c.financeiro, '2027-03-24');
    expect(parcelas).toEqual([]);
    await expect(parcelasParaQuarta(c.db, c.vendedor, quarta)).rejects.toThrow(AcessoNegado);
  });

  it('só o Financeiro', async () => {
    await expect(creditoParaQuarta(c.db, c.vendedor, quarta, esperado)).rejects.toThrow(AcessoNegado);
  });
});
