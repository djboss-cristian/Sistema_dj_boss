import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apagar, restaurar } from '@djboss/core';
import { criarDespesaRecorrente, criarLancamento, hojeEmSaoPaulo, somarDias } from '@djboss/financeiro';
import { criarCliente, criarNegociacao } from '@djboss/crm';
import { montarCenario } from '../../eventos/src/teste-apoio';
import { relatorioComercial } from './comercial';
import { sobraMediaDoPj } from './consorcio';
import { painelDeDividas } from './dividas';
import { mesAMes, relatorioDoPeriodo } from './financeiro';
import { previsaoDeCaixa } from './previsao';

// Relatórios: o que está na lixeira não soma; restaurado, volta.
let c: Awaited<ReturnType<typeof montarCenario>>;
const HOJE = '2027-06-15';
let recebido: string;
let previsto: string;
let emprestimo: string;
let negociacao: string;
beforeAll(async () => {
  c = await montarCenario();
  const base = { caixaId: c.caixas.pj, formaPagamento: 'pix' as const, categoriaId: c.cat('Shows') };
  recebido = (
    await criarLancamento(c.db, c.dono, {
      ...base,
      tipo: 'receita',
      descricao: 'Recebido (exemplo)',
      valorCentavos: 600_000,
      vencimento: '2027-05-10',
      pago: true,
      dataPagamento: '2027-05-10',
    })
  ).ids[0]!;
  previsto = (
    await criarLancamento(c.db, c.dono, { ...base, tipo: 'receita', descricao: 'A receber (exemplo)', valorCentavos: 50_000, vencimento: '2027-07-10' })
  ).ids[0]!;
  emprestimo = await criarDespesaRecorrente(
    c.db,
    c.dono,
    {
      caixaId: c.caixas.pj,
      formaPagamento: 'boleto',
      diaVencimento: 10,
      tipo: 'parcelada',
      descricao: 'Empréstimo (exemplo)',
      categoriaId: c.cat('Administrativo'),
      valorCentavos: 1_200_000,
      numeroParcelas: 12,
      inicio: '2027-06-10',
    },
    { hoje: HOJE },
  );
  const cliente = await criarCliente(c.db, c.vendedor, { nome: 'Casa Exemplo' });
  negociacao = await criarNegociacao(c.db, c.vendedor, { clienteId: cliente, titulo: 'Proposta (exemplo)', valorCentavos: 100_000 });
});
afterAll(() => c.fechar());

describe('apagado não soma (relatórios)', () => {
  it('relatorioDoPeriodo, mesAMes, sobraMediaDoPj e previsaoDeCaixa: o recebido apagado sai', async () => {
    const periodo = async () => (await relatorioDoPeriodo(c.db, c.dono, { escopo: 'pj', granularidade: 'mes', referencia: '2027-05-01' })).atual.entradasCentavos;
    const mensal = async () => (await mesAMes(c.db, c.dono, { escopo: 'pj', ate: '2027-05-01', quantidade: 1 })).meses[0]!.entradasCentavos;
    const sobra = async () => (await sobraMediaDoPj(c.db, c.dono, HOJE)).mediaCentavos;
    const saldoInicial = async () => (await previsaoDeCaixa(c.db, c.dono, { escopo: 'pj', hoje: HOJE })).saldoInicialCentavos;
    const antes = { periodo: await periodo(), mensal: await mensal(), sobra: await sobra(), saldo: await saldoInicial() };
    expect(antes.periodo).toBe(600_000);
    expect(antes.mensal).toBe(600_000);

    const { lote } = await apagar(c.db, c.dono, 'lancamento', recebido);
    expect(await periodo()).toBe(0);
    expect(await mensal()).toBe(0);
    expect(await sobra()).toBe(antes.sobra - 100_000); // 600.000 ÷ 6 meses
    expect(await saldoInicial()).toBe(antes.saldo - 600_000);

    await restaurar(c.db, c.dono, lote);
    expect({ periodo: await periodo(), mensal: await mensal(), sobra: await sobra(), saldo: await saldoInicial() }).toEqual(antes);
  });

  it('previsaoDeCaixa: o previsto apagado sai do lançado do mês', async () => {
    const julho = async () =>
      (await previsaoDeCaixa(c.db, c.dono, { escopo: 'pj', hoje: HOJE })).meses.find((m) => m.mes === '2027-07-01')!.lancado.entradasCentavos;
    const antes = await julho();
    const { lote } = await apagar(c.db, c.dono, 'lancamento', previsto);
    expect(await julho()).toBe(antes - 50_000);
    await restaurar(c.db, c.dono, lote);
    expect(await julho()).toBe(antes);
  });

  it('painelDeDividas: a dívida apagada sai do painel e dos totais', async () => {
    const antes = await painelDeDividas(c.db, c.dono, { hoje: HOJE });
    expect(antes.abertas.map((d) => d.id)).toContain(emprestimo);
    const { lote } = await apagar(c.db, c.dono, 'despesa_modelo', emprestimo);
    const depois = await painelDeDividas(c.db, c.dono, { hoje: HOJE });
    expect(depois.abertas.map((d) => d.id)).not.toContain(emprestimo);
    expect(depois.totais.faltaPagarCentavos).toBe(0);
    await restaurar(c.db, c.dono, lote);
    expect((await painelDeDividas(c.db, c.dono, { hoje: HOJE })).totais).toEqual(antes.totais);
  });

  it('relatorioComercial: a negociação apagada não conta como nova', async () => {
    const hoje = hojeEmSaoPaulo();
    const intervalo = { de: somarDias(hoje, -1), ate: somarDias(hoje, 1) };
    expect((await relatorioComercial(c.db, c.dono, intervalo)).total.novas).toBe(1);
    const { lote } = await apagar(c.db, c.vendedor, 'negociacao', negociacao);
    expect((await relatorioComercial(c.db, c.dono, intervalo)).total.novas).toBe(0);
    await restaurar(c.db, c.vendedor, lote);
    expect((await relatorioComercial(c.db, c.dono, intervalo)).total.novas).toBe(1);
  });
});
