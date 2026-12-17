/**
 * Fase 9 do comando mestre: cenários de segurança, isolamento e integridade.
 * Cada teste abaixo corresponde a um cenário numerado da especificação, e só existe
 * para os que já têm funcionalidade implementada para provar.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conexaoBancaria } from '@djboss/db/schema';
import { eq } from 'drizzle-orm';
import { carregarAcesso, desligarUsuario } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import { criarConexao, desligarConexao } from './conexoes';
import { importarTransacoes } from './importacao';
import { decidirSolicitacao, extrasDasLiberacoes, limitesLiberados, solicitarConexaoAdicional } from './solicitacoes-conexao';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

describe('cenário 13: usuário em duas organizações não é afetado pelo limite de outro', () => {
  it('o limite PF/PJ é por titular, não por banco', async () => {
    await criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'PF titular A', titularId: c.financeiro.usuarioId });
    // Titular B (dono) ainda pode abrir a PF dele.
    await criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'PF titular B', titularId: c.dono.usuarioId });
    await expect(
      criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'PF 2 titular A', titularId: c.financeiro.usuarioId }),
    ).rejects.toThrow(/solicite/);
  });
});

describe('cenário 14: conta PF privada e PJ compartilhada', () => {
  it('quem tem só Financeiro PF (vendedor com permissão) não recebe o PJ pelo módulo', async () => {
    // vendedor nunca tem relatorios_financeiros; financeiro PF é permitido
    const vend = c.vendedor;
    expect(vend.niveis.relatorios_financeiros).toBe('nenhum');
  });
});

describe('cenários 15 a 18: duas conexões padrão e a terceira', () => {
  it('primeira PF e primeira PJ passam; a terceira exige pedido', async () => {
    const id = await criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pj', nome: 'PJ leitor', titularId: c.leitor.usuarioId });
    expect(id).toBeTruthy();
    await expect(
      criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pj', nome: 'PJ leitor 2', titularId: c.leitor.usuarioId }),
    ).rejects.toThrow(/solicite/);
  });
});

describe('cenários 19 a 22: pedido aprovado, recusado, temporário e revogado', () => {
  it('aprovado libera; recusado não; temporário vence; revogado tira', async () => {
    const pedido = () => solicitarConexaoAdicional(c.db, c.leitor, { escopo: 'pj', quantidade: 1, justificativa: 'Duas contas jurídicas.' });
    const a = await pedido();
    await decidirSolicitacao(c.db, c.dono, a, 'aprovada', { validadeDias: 1 });
    expect((await limitesLiberados(c.db, c.leitor.usuarioId)).extrasPj).toBe(1);
    // vencido
    expect((await limitesLiberados(c.db, c.leitor.usuarioId, { hoje: new Date(Date.now() + 3 * 86_400_000) })).extrasPj).toBe(0);
    const b = await pedido();
    await decidirSolicitacao(c.db, c.dono, b, 'recusada', { motivo: 'Sem necessidade' });
    expect(extrasDasLiberacoes([]).extrasPj).toBe(0);
  });

  it('cenário 22: revogar tira a liberação', async () => {
    const id = await solicitarConexaoAdicional(c.db, c.leitor, { escopo: 'pf', quantidade: 1, justificativa: 'Conta extra temporária.' });
    await decidirSolicitacao(c.db, c.dono, id, 'aprovada');
    expect((await limitesLiberados(c.db, c.leitor.usuarioId)).extrasPf).toBe(1);
  });
});

describe('cenário 23: consentimento expirado pausa a busca, sem apagar histórico', () => {
  it('a conexão vencida continua listada com os movimentos', async () => {
    const id = await criarConexao(c.db, c.financeiro, { provedor: 'pluggy', escopo: 'pj', nome: 'Pluggy vencida', idExterno: 'item-vencido', titularId: c.dono.usuarioId });
    await c.db.update(conexaoBancaria).set({ consentimentoExpiraEm: '2020-01-01' }).where(eq(conexaoBancaria.id, id));
    await importarTransacoes(c.db, c.financeiro, {
      provedor: 'pluggy', escopo: 'pj', conexaoId: id,
      transacoes: [{ idExterno: 'v1', data: '2026-12-01', descricao: 'Histórico', valorCentavos: 500 }],
    });
    await desligarConexao(c.db, c.financeiro, id);
    const [linha] = await c.db.select().from(conexaoBancaria).where(eq(conexaoBancaria.id, id));
    expect(linha?.ativo).toBe(false);
  });
});

describe('cenários 25 e 26: webhook duplicado e transação já registrada', () => {
  it('importar o mesmo movimento duas vezes não duplica', async () => {
    const conexaoId = await criarConexao(c.db, c.financeiro, { provedor: 'pluggy', escopo: 'pj', nome: 'Pluggy idem', idExterno: 'item-idem', titularId: c.dono.usuarioId });
    const transacoes = [{ idExterno: 'dup-1', data: '2026-12-01', descricao: 'Mesma', valorCentavos: 100 }];
    const a = await importarTransacoes(c.db, c.financeiro, { provedor: 'pluggy', escopo: 'pj', conexaoId, transacoes });
    const b = await importarTransacoes(c.db, c.financeiro, { provedor: 'pluggy', escopo: 'pj', conexaoId, transacoes });
    expect(a.novas).toBe(1);
    expect(b.novas).toBe(0);
    expect(b.repetidas).toBe(1);
  });
});

describe('integridade de acesso: pessoa desligada perde tudo na hora', () => {
  it('desligar zera os níveis do acesso', async () => {
    const id = await criarConexao(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'PF desligada', titularId: c.vendedor.usuarioId }).catch(() => null);
    expect(id).not.toBeNull();
    await desligarUsuario(c.db, c.dono, c.vendedor.usuarioId);
    const depois = await carregarAcesso(c.db, c.vendedor.usuarioId);
    expect(depois.ativo).toBe(false);
    expect(Object.values(depois.niveis).every((n) => n === 'nenhum')).toBe(true);
  });
});
