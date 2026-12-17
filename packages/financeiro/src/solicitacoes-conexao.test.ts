import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditoria, solicitacaoConexao } from '@djboss/db/schema';
import { eq } from 'drizzle-orm';
import { montarCenario } from './teste-apoio';
import { criarConexao } from './conexoes';
import { decidirSolicitacao, limitesLiberados, listarSolicitacoes, revogarSolicitacao, solicitarConexaoAdicional } from './solicitacoes-conexao';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const pedido = { escopo: 'pf' as const, quantidade: 1, justificativa: 'Segundo banco da pessoa física para receber shows.' };

describe('solicitação de conexões adicionais', () => {
  it('o titular pede, fica pendente, e só o administrador decide', async () => {
    const id = await solicitarConexaoAdicional(c.db, c.financeiro, pedido);
    const [s] = await c.db.select().from(solicitacaoConexao).where(eq(solicitacaoConexao.id, id));
    expect(s?.situacao).toBe('pendente');
    expect(s?.solicitanteId).toBe(c.financeiro.usuarioId);
    await expect(decidirSolicitacao(c.db, c.financeiro, id, 'aprovada')).rejects.toThrow(/administrador/);
  });

  it('justificativa curta ou quantidade fora do limite é recusada', async () => {
    await expect(solicitarConexaoAdicional(c.db, c.financeiro, { ...pedido, justificativa: 'curta' })).rejects.toThrow();
    await expect(solicitarConexaoAdicional(c.db, c.financeiro, { ...pedido, quantidade: 99 })).rejects.toThrow();
  });

  it('aprovada libera a conexão extra; a solicitação não pode ser decidida duas vezes', async () => {
    const id = await solicitarConexaoAdicional(c.db, c.financeiro, pedido);
    await decidirSolicitacao(c.db, c.dono, id, 'aprovada', { motivo: 'Cliente precisa', quantidade: 1 });
    const { extrasPf } = await limitesLiberados(c.db, c.financeiro.usuarioId);
    expect(extrasPf).toBe(1);
    await expect(decidirSolicitacao(c.db, c.dono, id, 'recusada')).rejects.toThrow(/já foi decidida/);
  });

  it('com a liberação, o titular abre a segunda conexão PF; sem ela, é recusado', async () => {
    await criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'PF 1', titularId: c.financeiro.usuarioId });
    await criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'PF 2 (liberada)', titularId: c.financeiro.usuarioId });
    await expect(
      criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'PF 3', titularId: c.financeiro.usuarioId }),
    ).rejects.toThrow(/solicite/);
  });

  it('recusada não libera nada', async () => {
    const id = await solicitarConexaoAdicional(c.db, c.financeiro, { escopo: 'pj', quantidade: 2, justificativa: 'Duas contas jurídicas da agência.' });
    await decidirSolicitacao(c.db, c.dono, id, 'recusada', { motivo: 'Sem necessidade agora' });
    const { extrasPj } = await limitesLiberados(c.db, c.financeiro.usuarioId);
    expect(extrasPj).toBe(0);
  });

  it('revogar tira a liberação, mas o histórico fica na auditoria', async () => {
    const id = await solicitarConexaoAdicional(c.db, c.leitor, { escopo: 'pj', quantidade: 1, justificativa: 'Conta nova da agência.' });
    await decidirSolicitacao(c.db, c.dono, id, 'aprovada');
    await revogarSolicitacao(c.db, c.dono, id, 'Não vai usar');
    const { extrasPj } = await limitesLiberados(c.db, c.leitor.usuarioId);
    expect(extrasPj).toBe(0);
    const registros = await c.db.select().from(auditoria).where(eq(auditoria.tabela, 'solicitacao_conexao'));
    expect(registros.length).toBeGreaterThan(0);
  });

  it('o administrador não aprova a própria solicitação', async () => {
    const id = await solicitarConexaoAdicional(c.db, c.dono, { escopo: 'pf', quantidade: 1, justificativa: 'Pedido do próprio dono.' });
    await expect(decidirSolicitacao(c.db, c.dono, id, 'aprovada')).rejects.toThrow(/própria/);
  });

  it('liberação com validade vencida deixa de contar', async () => {
    const id = await solicitarConexaoAdicional(c.db, c.leitor, { escopo: 'pf', quantidade: 1, justificativa: 'Conexão temporária do leitor.' });
    await decidirSolicitacao(c.db, c.dono, id, 'aprovada', { validadeDias: 1 });
    const agora = await limitesLiberados(c.db, c.leitor.usuarioId);
    expect(agora.extrasPf).toBe(1);
    const depois = await limitesLiberados(c.db, c.leitor.usuarioId, { hoje: new Date(Date.now() + 3 * 86_400_000) });
    expect(depois.extrasPf).toBe(0);
  });

  it('a listagem mostra as do próprio titular para quem não é administrador', async () => {
    const doLeitor = await listarSolicitacoes(c.db, c.leitor);
    expect(doLeitor.every((s) => s.solicitanteId === c.leitor.usuarioId || s.titularId === c.leitor.usuarioId)).toBe(true);
    const todas = await listarSolicitacoes(c.db, c.dono);
    expect(todas.length).toBeGreaterThanOrEqual(doLeitor.length);
  });
});
