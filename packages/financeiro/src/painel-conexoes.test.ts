import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { montarCenario } from './teste-apoio';
import { criarConexao } from './conexoes';
import {
  custoEstimado,
  decidirSolicitacao,
  extrasDasLiberacoes,
  liberacaoVale,
  montarAvisoDeSolicitacao,
  resumoOpenFinance,
  solicitarConexaoAdicional,
} from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

describe('contas de custo', () => {
  it('custo é por conexão ativa, com o preço informado', () => {
    expect(custoEstimado([{ ativo: true } as never, { ativo: true } as never, { ativo: false } as never], 500)).toBe(1000);
    expect(custoEstimado([], 500)).toBe(0);
  });
});

describe('validade das liberações', () => {
  const base = { id: '1', escopo: 'pf', quantidade: 2, situacao: 'aprovada', validadeDias: null, decididoEm: new Date('2026-01-01') };
  const comoSolicitacao = (extra: Record<string, unknown> = {}) => ({ ...base, ...extra }) as unknown as Parameters<typeof liberacaoVale>[0];
  it('sem prazo vale sempre; com prazo vence', () => {
    expect(liberacaoVale(comoSolicitacao())).toBe(true);
    const comPrazo = comoSolicitacao({ validadeDias: 10 });
    expect(liberacaoVale(comPrazo, new Date('2026-01-05'))).toBe(true);
    expect(liberacaoVale(comPrazo, new Date('2026-03-01'))).toBe(false);
  });
  it('vale a maior aprovação do escopo, não a soma', () => {
    const a = comoSolicitacao({ quantidade: 2 });
    const b = comoSolicitacao({ id: '2', quantidade: 1 });
    expect(extrasDasLiberacoes([a, b]).extrasPf).toBe(2);
  });
});

describe('resumo do painel (administrador)', () => {
  it('conta conexões por escopo e por provedor, e as solicitações por situação', async () => {
    await criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'Painel PF', titularId: c.financeiro.usuarioId });
    await criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pj', nome: 'Painel PJ', titularId: c.financeiro.usuarioId });
    const id = await solicitarConexaoAdicional(c.db, c.financeiro, { escopo: 'pf', quantidade: 1, justificativa: 'Pedido para o painel.' });
    await decidirSolicitacao(c.db, c.dono, id, 'aprovada');
    const r = await resumoOpenFinance(c.db, c.dono, { hoje: new Date() });
    expect(r.conexoes.pf).toBeGreaterThanOrEqual(1);
    expect(r.conexoes.pj).toBeGreaterThanOrEqual(1);
    expect(r.porProvedor.ofx).toBeGreaterThanOrEqual(2);
    expect(r.solicitacoes.aprovadas).toBeGreaterThanOrEqual(1);
  });

  it('não administrador não vê o painel', async () => {
    await expect(resumoOpenFinance(c.db, c.leitor)).rejects.toThrow(/administrador/);
  });
});

describe('aviso por e-mail', () => {
  const s = {
    id: 'x', solicitanteId: 'a', titularId: 't', escopo: 'pf', quantidade: 2, justificativa: 'Dois bancos PF.',
    situacao: 'pendente', decididoPor: null, decididoEm: null, motivoDecisao: null, validadeDias: null, criadoEm: new Date(),
  };
  it('vai para todos os administradores e só leva o link da área autenticada', () => {
    const aviso = montarAvisoDeSolicitacao(s as never, [{ nome: 'Dono', email: 'dono@exemplo.test' }, { nome: 'Outro', email: 'DONO@exemplo.test' }], 'https://sistema.vercel.app/');
    expect(aviso?.para).toEqual(['dono@exemplo.test']);
    expect(aviso?.texto).toContain('https://sistema.vercel.app/financeiro/bancos/conexoes');
    expect(aviso?.texto).toContain('dois fatores');
    expect(aviso?.texto).not.toMatch(/agencia|conta \d|cpf|cnpj/i);
  });
  it('sem administrador com e-mail, não monta aviso', () => {
    expect(montarAvisoDeSolicitacao(s as never, [], 'https://x.test')).toBeNull();
  });
});
