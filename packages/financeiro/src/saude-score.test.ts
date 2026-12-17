import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { AcessoNegado, carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import {
  calcularEvolucao,
  decidirAcaoPlano,
  documentoValido,
  faixaDoScore,
  historicoSaude,
  lerPontuacao,
  listarPlanos,
  listarScores,
  mediaMensal,
  registrarRetratoSaude,
  registrarScore,
  salvarPlanoMelhoria,
  acoesDoPlano,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let bruno: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
  bruno = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Bruno Vendas', email: 'bruno@exemplo.test', papel: 'vendedor' }));
  // Ana tem Financeiro (PF); Bruno não tem nada.
  await definirPermissao(db, dono, ana.usuarioId, 'financeiro', 'editar');
  ana = await carregarAcesso(db, ana.usuarioId);
});
afterAll(() => fechar());

const score = (d: Partial<Parameters<typeof registrarScore>[2]> = {}) => ({
  escopo: 'pf' as const,
  documento: '12345678901',
  pontuacao: 645,
  dataConsulta: '2026-12-01',
  ...d,
});

describe('regras puras', () => {
  it('CPF é 11 números no PF e CNPJ é 14 no PJ', () => {
    expect(documentoValido('pf', '123.456.789-01')).toBe(true);
    expect(documentoValido('pf', '12345678901234')).toBe(false);
    expect(documentoValido('pj', '12.345.678/0001-90')).toBe(true);
    expect(documentoValido('pj', '12345678901')).toBe(false);
  });

  it('lê a pontuação digitada e recusa texto ou valor fora da escala', () => {
    expect(lerPontuacao('745')).toBe(745);
    expect(() => lerPontuacao('abc')).toThrow(/números/);
    expect(() => lerPontuacao('1001')).toThrow(/0 a 1000/);
  });

  it('evolução: tendência, variação e extremos', () => {
    expect(calcularEvolucao([]).tendencia).toBe('semHistorico');
    const e = calcularEvolucao([
      { dataConsulta: '2026-10-01', pontuacao: 600 },
      { dataConsulta: '2026-12-01', pontuacao: 700 },
      { dataConsulta: '2026-11-01', pontuacao: 650 },
    ]);
    expect(e).toMatchObject({ atual: 700, anterior: 650, variacao: 50, tendencia: 'melhorou', menor: 600, maior: 700 });
    expect(calcularEvolucao([{ dataConsulta: '2026-12-01', pontuacao: 700 }]).tendencia).toBe('semHistorico');
  });

  it('faixa na escala e média mensal', () => {
    expect(faixaDoScore(100, 0, 1000)).toBe('Baixa');
    expect(faixaDoScore(500, 0, 1000)).toBe('Média');
    expect(faixaDoScore(900, 0, 1000)).toBe('Alta');
    expect(faixaDoScore(900, null, null)).toBe('Sem escala informada');
    expect(mediaMensal([{ saldoCentavos: 100, gastoMedioCentavos: 10 }, { saldoCentavos: 200, gastoMedioCentavos: 20 }])).toEqual({ saldoCentavos: 150, gastoMedioCentavos: 15 });
    expect(mediaMensal([])).toBeNull();
  });
});

describe('score do titular', () => {
  it('registra a consulta do próprio titular', async () => {
    const r = await registrarScore(db, ana, score());
    expect(r).toMatchObject({ escopo: 'pf', pontuacao: 645 });
    const lista = await listarScores(db, ana, 'pf');
    expect(lista).toHaveLength(1);
  });

  it('reapresentar o mesmo dia atualiza em vez de duplicar', async () => {
    await registrarScore(db, ana, score({ pontuacao: 660 }));
    const lista = await listarScores(db, ana, 'pf');
    expect(lista).toHaveLength(1);
    expect(lista[0]!.pontuacao).toBe(660);
  });

  it('PF e PJ ficam separados', async () => {
    await registrarScore(db, ana, score({ escopo: 'pj', documento: '12345678000199', pontuacao: 520 }));
    expect(await listarScores(db, ana, 'pj')).toHaveLength(1);
    expect(await listarScores(db, ana, 'pf')).toHaveLength(1);
  });

  it('documento fora do formato é recusado', async () => {
    expect(await mensagemDeErro(registrarScore(db, ana, score({ documento: '123' })))).toMatch(/CPF/);
    expect(await mensagemDeErro(registrarScore(db, ana, score({ escopo: 'pj', documento: '12345678901' })))).toMatch(/CNPJ/);
    expect(await mensagemDeErro(registrarScore(db, ana, score({ pontuacao: 1001 })))).toMatch(/0 a 1000/);
  });

  it('o score é privado do titular: outro usuário não vê', async () => {
    const deBruno = await listarScores(db, bruno, 'pf').catch(() => []);
    expect(deBruno).toEqual([]);
    // O administrador vê todos.
    expect((await listarScores(db, dono, 'pf')).map((s) => s.titularId)).toContain(ana.usuarioId);
  });

  it('sem Financeiro, ninguém cadastra', async () => {
    await expect(registrarScore(db, bruno, score())).rejects.toThrow(AcessoNegado);
  });
});

describe('indicadores mensais', () => {
  it('grava o retrato do mês e atualiza no mesmo mês', async () => {
    await registrarRetratoSaude(db, ana, 'pf', { competencia: '2026-11-01', saldoCentavos: 100_000, gastoMedioCentavos: 30_000, folegoDecimos: 33, nivel: 'atencao' });
    await registrarRetratoSaude(db, ana, 'pf', { competencia: '2026-12-01', saldoCentavos: 120_000, gastoMedioCentavos: 25_000, folegoDecimos: 48, nivel: 'bom' });
    await registrarRetratoSaude(db, ana, 'pf', { competencia: '2026-12-01', saldoCentavos: 130_000, gastoMedioCentavos: 25_000, folegoDecimos: 52, nivel: 'bom' });
    const h = await historicoSaude(db, ana, 'pf');
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ competencia: '2026-12-01', saldoCentavos: 130_000 });
  });

  it('nível inválido é recusado', async () => {
    expect(await mensagemDeErro(registrarRetratoSaude(db, ana, 'pf', { competencia: '2026-10-01', saldoCentavos: 1, gastoMedioCentavos: 1, folegoDecimos: null, nivel: 'x' }))).toMatch(/inválido/);
  });
});

describe('planos de melhoria', () => {
  const acao = {
    problema: 'Gastos variáveis sem teto',
    evidencia: 'Despesas de lazer acima do orçamento nos últimos 3 meses',
    impacto: 'Reduz o fôlego do caixa',
    acao: 'Definir orçamento mensal para lazer',
    prioridade: 'alta' as const,
    prazoSugerido: '2026-12-31',
    acompanhamento: 'Orçamento de lazer abaixo do limite por 3 meses',
  };

  it('salva o plano com as ações e permite decidir cada uma', async () => {
    const id = await salvarPlanoMelhoria(db, ana, { escopo: 'pf', titulo: 'Plano 30 dias', dias: 30, inicio: '2026-12-01', acoes: [acao, { ...acao, problema: 'Atrasos', prioridade: 'media' }] });
    const acoes = await acoesDoPlano(db, ana, id);
    expect(acoes).toHaveLength(2);
    await decidirAcaoPlano(db, ana, acoes[0]!.id, 'descartada');
    await decidirAcaoPlano(db, ana, acoes[1]!.id, 'feita');
    const depois = await acoesDoPlano(db, ana, id);
    expect(depois.map((x) => x.situacao)).toEqual(['feita']);
    expect(depois[0]!.feitoEm).not.toBeNull();
  });

  it('plano de 45 dias é recusado (só 30, 60 ou 90)', async () => {
    expect(await mensagemDeErro(salvarPlanoMelhoria(db, ana, { escopo: 'pf', titulo: 'x', dias: 45 as 30, inicio: '2026-12-01', acoes: [acao] }))).toBeTruthy();
  });

  it('a ação de outro titular não pode ser decidida', async () => {
    const id = await salvarPlanoMelhoria(db, ana, { escopo: 'pf', titulo: 'Meu plano', dias: 60, inicio: '2026-12-01', acoes: [acao] });
    const [a] = await acoesDoPlano(db, ana, id);
    // Bruno é outro usuário (sem ser administrador): a ação é de Ana.
    expect(await mensagemDeErro(decidirAcaoPlano(db, bruno, a!.id, 'feita'))).toMatch(/não é sua|permissão/);
  });

  it('planos ficam separados por escopo', async () => {
    expect(await listarPlanos(db, ana, 'pf')).toHaveLength(2);
    expect(await listarPlanos(db, ana, 'pj')).toEqual([]);
  });
});
