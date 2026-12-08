import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarLancamento, definirOrcamento, salvarConfiguracao } from '@djboss/financeiro';
import { montarCenario } from '../../financeiro/src/teste-apoio';
import { avisosParaEnviar, lembreteDePermissoes, resumoSemanal } from './rotina';

let c: Awaited<ReturnType<typeof montarCenario>>;
// 08/03/2032 é segunda-feira: semana passada = 01 a 07/03; esta semana = 08 a 14/03.
const SEGUNDA = '2032-03-08';

beforeAll(async () => {
  c = await montarCenario();
  const pj = { caixaId: c.caixas.pj, formaPagamento: 'pix' as const };
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao: 'Cachê exemplo', categoriaId: c.cat('Shows'), valorCentavos: 100_000, vencimento: '2032-03-03', pago: true, dataPagamento: '2032-03-03' });
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao: 'Internet exemplo', categoriaId: c.cat('Administrativo'), valorCentavos: 20_000, vencimento: '2032-03-05', pago: true, dataPagamento: '2032-03-05' });
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao: 'Contador exemplo', categoriaId: c.cat('Administrativo'), valorCentavos: 30_000, vencimento: '2032-03-10' });
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao: 'Boleto atrasado exemplo', categoriaId: c.cat('Logística'), valorCentavos: 5_000, vencimento: '2032-03-01' });
});
afterAll(() => c.fechar());

describe('resumo semanal', () => {
  it('resultado da semana passada por caixa e as contas desta semana', async () => {
    const r = await resumoSemanal(c.db, c.dono, SEGUNDA);
    expect(r.semanaPassada).toEqual({ de: '2032-03-01', ate: '2032-03-07' });
    expect(r.semana).toEqual({ de: '2032-03-08', ate: '2032-03-14' });
    expect(r.comValores).toBe(true);
    expect(r.resultados!.find((x) => x.escopo === 'pj')).toMatchObject({ entradasCentavos: 100_000, saidasCentavos: 25_000, resultadoCentavos: 75_000 });
    expect(r.contas!.find((x) => x.escopo === 'pj')).toMatchObject({ pagarQuantidade: 2, pagarCentavos: 35_000, atrasadas: 1 });
    expect(r.alertas.some((a) => /atrasad/.test(a))).toBe(true);
  });

  it('sem Financeiro, o resumo não tem valores', async () => {
    const r = await resumoSemanal(c.db, c.vendedor, SEGUNDA);
    expect(r).toMatchObject({ comValores: false, resultados: null, contas: null, quarta: null });
    const [aviso] = (await avisosParaEnviar(c.db, c.vendedor.usuarioId, SEGUNDA)).filter((a) => a.chave.startsWith('resumo-semanal'));
    expect(aviso).toBeTruthy();
    expect(aviso!.corpo).not.toMatch(/R\$/);
  });

  it('sai uma vez por semana por pessoa, mesmo se a rotina rodar duas vezes; não sai nos outros dias', async () => {
    const primeira = await avisosParaEnviar(c.db, c.dono.usuarioId, SEGUNDA);
    expect(primeira.filter((a) => a.chave === 'resumo-semanal:2032-03-08')).toHaveLength(1);
    const segunda = await avisosParaEnviar(c.db, c.dono.usuarioId, SEGUNDA);
    expect(segunda.filter((a) => a.chave.startsWith('resumo-semanal'))).toHaveLength(0);
    const terca = await avisosParaEnviar(c.db, c.financeiro.usuarioId, '2032-03-09');
    expect(terca.filter((a) => a.chave.startsWith('resumo-semanal'))).toHaveLength(0);
  });
});

describe('lembrete mensal de revisão de permissões', () => {
  it('no dia 1º, só para o administrador, uma vez por mês', async () => {
    expect(lembreteDePermissoes(c.dono, '2032-04-01')).toMatchObject({ chave: 'revisao-permissoes:2032-04', url: '/usuarios' });
    expect(lembreteDePermissoes(c.dono, '2032-04-02')).toBeNull();
    expect(lembreteDePermissoes(c.financeiro, '2032-04-01')).toBeNull();
    const uma = await avisosParaEnviar(c.db, c.dono.usuarioId, '2032-04-01');
    expect(uma.filter((a) => a.chave.startsWith('revisao-permissoes'))).toHaveLength(1);
    const outra = await avisosParaEnviar(c.db, c.dono.usuarioId, '2032-04-01');
    expect(outra.filter((a) => a.chave.startsWith('revisao-permissoes'))).toHaveLength(0);
  });
});

describe('aviso de orçamento perto do limite', () => {
  it('sai uma vez por categoria e mês, nunca para quem não vê o Financeiro, e respeita a configuração', async () => {
    const hoje = '2032-06-10';
    await definirOrcamento(c.db, c.financeiro, c.cat('Logística'), 100000);
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa', descricao: 'Combustível (exemplo)', categoriaId: c.cat('Logística'), valorCentavos: 85000,
      vencimento: '2032-06-02', caixaId: c.caixas.pj, formaPagamento: 'pix',
    } as Parameters<typeof criarLancamento>[2]);
    const chave = `orcamento:${c.cat('Logística')}:2032-06-01`;
    const primeira = await avisosParaEnviar(c.db, c.dono.usuarioId, hoje);
    expect(primeira.filter((a) => a.chave === chave)).toHaveLength(1);
    expect(primeira.find((a) => a.chave === chave)!.corpo).toContain('80%');
    const repetida = await avisosParaEnviar(c.db, c.dono.usuarioId, '2032-06-11');
    expect(repetida.filter((a) => a.chave === chave)).toHaveLength(0);
    expect((await avisosParaEnviar(c.db, c.vendedor.usuarioId, hoje)).filter((a) => a.chave.startsWith('orcamento:'))).toHaveLength(0);

    // Outra categoria, ainda não avisada, com os mesmos 85%: a configuração decide se o aviso sai.
    await definirOrcamento(c.db, c.financeiro, c.cat('Equipe'), 100000);
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa', descricao: 'Equipe (exemplo)', categoriaId: c.cat('Equipe'), valorCentavos: 85000,
      vencimento: '2032-06-03', caixaId: c.caixas.pj, formaPagamento: 'pix',
    } as Parameters<typeof criarLancamento>[2]);
    const chaveEquipe = `orcamento:${c.cat('Equipe')}:2032-06-01`;
    await salvarConfiguracao(c.db, c.dono, 'orcamento_alerta_bp', 9000, { hoje });
    expect((await avisosParaEnviar(c.db, c.financeiro.usuarioId, hoje)).filter((a) => a.chave === chaveEquipe)).toHaveLength(0);
    await salvarConfiguracao(c.db, c.dono, 'orcamento_alerta_bp', 8000, { hoje });
    expect((await avisosParaEnviar(c.db, c.financeiro.usuarioId, hoje)).filter((a) => a.chave === chaveEquipe)).toHaveLength(1);
    await expect(salvarConfiguracao(c.db, c.dono, 'orcamento_alerta_bp', 4000, { hoje })).rejects.toThrow(/50%/);
    await expect(salvarConfiguracao(c.db, c.dono, 'orcamento_alerta_bp', 9950, { hoje })).rejects.toThrow(/99%/);
    await salvarConfiguracao(c.db, c.dono, 'orcamento_alerta_bp', 8000, { hoje });
  });
});
