import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarLancamento } from '@djboss/financeiro';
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
