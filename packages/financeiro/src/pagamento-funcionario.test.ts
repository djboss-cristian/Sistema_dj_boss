import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { despesaModelo, funcao, lancamento, pessoa } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import {
  contaDoPagamento,
  historicoValesDaPessoa,
  pagarFuncionarioConsolidado,
  criarAdiantamentoFuncionario,
  informarValorSalario,
  lancarSalarioDoMes,
  listarFuncionariosParaPagamento,
  listarReembolsosFuncionarios,
  pagarSalario,
  registrarEmprestimoFuncionario,
} from './index';
import { mesDe, hojeEmSaoPaulo } from './regras';

let c: Awaited<ReturnType<typeof montarCenario>>;
let pedro: string;
let maria: string;
let funcaoBaterista: string;
const competencia = mesDe(hojeEmSaoPaulo());

beforeAll(async () => {
  c = await montarCenario();
  const [f] = await c.db.insert(funcao).values({ nome: 'Baterista', valorPadraoCentavos: 200000 }).returning({ id: funcao.id });
  funcaoBaterista = f!.id;
  const [p1] = await c.db
    .insert(pessoa)
    .values({ nomeCompleto: 'Pedro Exemplo', funcaoId: funcaoBaterista, pix: 'pedro@exemplo.test', criadoPor: c.dono.usuarioId })
    .returning();
  pedro = p1!.id;
  const [p2] = await c.db
    .insert(pessoa)
    .values({ nomeCompleto: 'Maria Exemplo', criadoPor: c.dono.usuarioId })
    .returning();
  maria = p2!.id;
});
afterAll(() => c.fechar());

describe('pagamento de funcionário', () => {
  it('lista só pessoas com função e pede permissão de ver', async () => {
    const lista = await listarFuncionariosParaPagamento(c.db, c.financeiro, 'pj');
    expect(lista.map((f) => f.nomeCompleto)).toEqual(['Pedro Exemplo']);
    expect(lista[0]).toMatchObject({ funcaoNome: 'Baterista', funcaoValorPadraoCentavos: 200000, pix: 'pedro@exemplo.test', salarioDoMes: null });
    await expect(listarFuncionariosParaPagamento(c.db, c.vendedor, 'pj')).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('lança o salário do mês: cria o modelo e o lançamento na competência atual', async () => {
    const r = await lancarSalarioDoMes(c.db, c.financeiro, { pessoaId: pedro });
    expect(r.jaExistia).toBe(false);
    const [l] = await c.db.select().from(lancamento).where(eq(lancamento.id, r.lancamentoId));
    expect(l).toMatchObject({ tipo: 'despesa', competencia, caixaId: c.caixas.pj, valorCentavos: null, status: 'previsto' });
    const [m] = await c.db.select().from(despesaModelo).where(eq(despesaModelo.id, r.modeloId));
    expect(m!.tipo).toBe('fixa_mensal');
    expect(m!.descricao).toBe('Salário — Pedro Exemplo');
  });

  it('lançar de novo no mesmo mês é idempotente (não duplica o salário)', async () => {
    const r = await lancarSalarioDoMes(c.db, c.financeiro, { pessoaId: pedro });
    expect(r.jaExistia).toBe(true);
    const linhas = await c.db
      .select()
      .from(lancamento)
      .where(and(eq(lancamento.despesaModeloId, r.modeloId), eq(lancamento.competencia, competencia)));
    expect(linhas).toHaveLength(1);
  });

  it('a lista mostra o modelo e o salário do mês', async () => {
    const [f] = await listarFuncionariosParaPagamento(c.db, c.financeiro, 'pj');
    expect(f!.modeloSalario).toMatchObject({ descricao: 'Salário — Pedro Exemplo', subcategoriaNome: 'Baterista' });
    expect(f!.salarioDoMes).toMatchObject({ competencia, status: 'previsto' });
  });

  it('informa o valor e paga o salário', async () => {
    const [f] = await listarFuncionariosParaPagamento(c.db, c.financeiro, 'pj');
    const id = f!.salarioDoMes!.id;
    await informarValorSalario(c.db, c.financeiro, id, 250000);
    await pagarSalario(c.db, c.financeiro, id, { dataPagamento: '2026-06-05', contaId: c.contaPj });
    const [l] = await c.db.select().from(lancamento).where(eq(lancamento.id, id));
    expect(l).toMatchObject({ valorCentavos: 250000, status: 'pago', dataPagamento: '2026-06-05', contaId: c.contaPj });
  });

  it('exige função para lançar salário', async () => {
    await expect(lancarSalarioDoMes(c.db, c.financeiro, { pessoaId: maria })).rejects.toThrow('O funcionário precisa ter uma função cadastrada.');
  });

  it('recusa pessoa inexistente e pede permissão de editar', async () => {
    await expect(lancarSalarioDoMes(c.db, c.financeiro, { pessoaId: '00000000-0000-0000-0000-000000000000' })).rejects.toThrow('Funcionário não encontrado.');
    await expect(lancarSalarioDoMes(c.db, c.leitor, { pessoaId: pedro })).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('adiantamento e empréstimo do funcionário aparecem em aberto na lista', async () => {
    await criarAdiantamentoFuncionario(c.db, c.financeiro, {
      pessoaId: pedro,
      caixaId: c.caixas.pj,
      contaId: c.contaPj,
      valorCentavos: 50000,
      data: '2026-06-02',
      descricao: 'Adiantamento salarial',
    });
    await registrarEmprestimoFuncionario(c.db, c.financeiro, {
      pessoaId: pedro,
      caixaId: c.caixas.pj,
      contaId: c.contaPj,
      valorCentavos: 30000,
      data: '2026-06-03',
      descricao: '',
    });
    const [f] = await listarFuncionariosParaPagamento(c.db, c.financeiro, 'pj');
    expect(f!.adiantamentos.map((a) => a.descricao).sort()).toEqual(['Adiantamento salarial', 'Empréstimo da agência']);
    expect(f!.adiantamentos.every((a) => a.situacao === 'a_devolver')).toBe(true);
  });

  it('empréstimo exige que a pessoa seja funcionária', async () => {
    await expect(
      registrarEmprestimoFuncionario(c.db, c.financeiro, { pessoaId: maria, caixaId: c.caixas.pj, contaId: c.contaPj, valorCentavos: 1000, data: '2026-06-03', descricao: '' }),
    ).rejects.toThrow('A pessoa selecionada não é um funcionário (não tem função cadastrada).');
  });

  it('conta do pagamento: salário + reembolso − vale a devolver', () => {
    expect(
      contaDoPagamento({
        salarioCentavos: 200000,
        totalReembolsarCentavos: 15000,
        adiantamentos: [
          { saldoCentavos: 30000, situacao: 'a_devolver' },
          { saldoCentavos: 5000, situacao: 'a_completar' },
          { saldoCentavos: 0, situacao: 'zerado' },
        ],
      }),
    ).toEqual({ salarioCentavos: 200000, reembolsoCentavos: 15000, valeCentavos: 30000, ajusteCentavos: -15000, totalCentavos: 185000 });
  });

  it('conta do pagamento sem salário definido e sem vale', () => {
    expect(contaDoPagamento({ salarioCentavos: null, totalReembolsarCentavos: 4500, adiantamentos: [] })).toMatchObject({
      totalCentavos: 4500,
      ajusteCentavos: 4500,
    });
  });

  it('a lista traz a conta final por funcionário', async () => {
    const [f] = await listarFuncionariosParaPagamento(c.db, c.financeiro, 'pj');
    expect(f!.contaDoPagamento.valeCentavos).toBe(80000);
    expect(f!.contaDoPagamento.totalCentavos).toBe(250000 - 80000);
  });

  it('pagamento consolidado: acerta os vales em aberto na mesma conta', async () => {
    const antes = await historicoValesDaPessoa(c.db, c.financeiro, pedro);
    expect(antes.vales.filter((v) => !v.acertado)).toHaveLength(2);
    expect(antes.saldoAcumuladoCentavos).toBe(80000);

    const r = await pagarFuncionarioConsolidado(c.db, c.financeiro, {
      pessoaId: pedro,
      contaId: c.contaPj,
      dataPagamento: '2026-06-06',
    });
    expect(r.valesAcertados).toBe(2);

    const depois = await historicoValesDaPessoa(c.db, c.financeiro, pedro);
    expect(depois.vales.every((v) => v.acertado)).toBe(true);
    expect(depois.saldoAcumuladoCentavos).toBe(0);
    expect(depois.vales.length).toBe(antes.vales.length);
  });

  it('histórico: pessoa sem vale devolve lista vazia e exige permissão de ver', async () => {
    const h = await historicoValesDaPessoa(c.db, c.financeiro, maria);
    expect(h).toMatchObject({ nome: 'Maria Exemplo', vales: [], saldoAcumuladoCentavos: 0, totalRecebidoCentavos: 0 });
    await expect(historicoValesDaPessoa(c.db, c.vendedor, maria)).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('lista de reembolsos de funcionários só traz quem tem função', async () => {
    const pendentes = await listarReembolsosFuncionarios(c.db, c.financeiro, 'pj');
    expect(pendentes.every((r) => r.pessoaId === pedro)).toBe(true);
  });
});
