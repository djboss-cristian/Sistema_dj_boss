import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conexaoBancaria } from '@djboss/db/schema';
import { eq } from 'drizzle-orm';
import { montarCenario } from './teste-apoio';
import { criarConexao as criar, registrarConexaoPluggy, situacaoConexoesDoTitular } from './conexoes';
import { LIMITE_PADRAO_POR_ESCOPO, limiteDoEscopo, podeAbrirConexao, resumoDaPolitica, usoDoTitular } from './politica-conexoes';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

describe('política de conexões por titular (regras puras)', () => {
  it('cada titular começa com 1 PF e 1 PJ; extras liberadas pelo administrador somam', () => {
    expect(LIMITE_PADRAO_POR_ESCOPO).toBe(1);
    expect(limiteDoEscopo('pf')).toBe(1);
    expect(limiteDoEscopo('pf', { extrasPf: 2 })).toBe(3);
    expect(limiteDoEscopo('pj', { extrasPj: 1 })).toBe(2);
  });

  it('conta só conexões ativas do próprio titular', () => {
    const conexoes = [
      { titularId: 'a', escopo: 'pf' as const, ativo: true },
      { titularId: 'a', escopo: 'pj' as const, ativo: true },
      { titularId: 'a', escopo: 'pf' as const, ativo: false },
      { titularId: 'b', escopo: 'pf' as const, ativo: true },
      { titularId: null, escopo: 'pj' as const, ativo: true },
    ];
    expect(usoDoTitular(conexoes, 'a')).toEqual({ pf: 1, pj: 1 });
    expect(usoDoTitular(conexoes, 'b')).toEqual({ pf: 1, pj: 0 });
  });

  it('no limite padrão, pede solicitação ao administrador; com extra liberada, permite', () => {
    const cheio = { pf: 1, pj: 1 };
    const r = podeAbrirConexao(cheio, 'pf');
    expect(r.ok).toBe(false);
    expect(r.exigeSolicitacao).toBe(true);
    expect(r.erro).toContain('solicite');
    expect(podeAbrirConexao(cheio, 'pf', { extrasPf: 1 }).ok).toBe(true);
    const livre = { pf: 0, pj: 1 };
    expect(podeAbrirConexao(livre, 'pf').ok).toBe(true);
  });

  it('conexão já autorizada (mesmo item do provedor) não abre outra', () => {
    const r = podeAbrirConexao({ pf: 0, pj: 0 }, 'pf', {}, true);
    expect(r.ok).toBe(false);
    expect(r.exigeSolicitacao).toBe(false);
    expect(r.erro).toContain('já está autorizada');
  });

  it('resumo para a tela mostra uso e limite', () => {
    expect(resumoDaPolitica({ pf: 1, pj: 0 })).toEqual({ pf: '1 de 1 conexão PF', pj: '0 de 1 conexão PJ' });
  });
});

describe('política aplicada na criação (banco)', () => {
  it('primeira conexão PF e primeira PJ passam; a segunda do mesmo escopo é recusada', async () => {
    const id1 = await criar(c.db, c.financeiro, { provedor: 'sicredi_pj', escopo: 'pf', nome: 'Sicredi PF', titularId: c.financeiro.usuarioId });
    expect(id1).toBeTruthy();
    const id2 = await criar(c.db, c.financeiro, { provedor: 'inter_pj', escopo: 'pj', nome: 'Inter PJ', titularId: c.financeiro.usuarioId });
    expect(id2).toBeTruthy();
    await expect(criar(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'Outro PF', titularId: c.financeiro.usuarioId })).rejects.toThrow(/solicite/);
  });

  it('outro titular não é afetado pelo limite do primeiro', async () => {
    const id = await criar(c.db, c.financeiro, { provedor: 'ofx', escopo: 'pf', nome: 'PF do dono', titularId: c.dono.usuarioId });
    expect(id).toBeTruthy();
  });

  it('renovar o mesmo item da Pluggy não duplica', async () => {
    const a = await registrarConexaoPluggy(c.db, c.financeiro, {
      escopo: 'pf',
      nome: 'Banco Pluggy',
      itemId: 'item-politica-1',
      consentimentoExpiraEm: '2027-12-31',
      titularId: c.leitor.usuarioId,
    });
    const b = await registrarConexaoPluggy(c.db, c.financeiro, {
      escopo: 'pf',
      nome: 'Banco Pluggy',
      itemId: 'item-politica-1',
      consentimentoExpiraEm: '2028-06-30',
      titularId: c.leitor.usuarioId,
    });
    expect(b.renovada).toBe(true);
    expect(b.id).toBe(a.id);
  });

  it('a situação do titular mostra o uso para a tela', async () => {
    const s = await situacaoConexoesDoTitular(c.db, c.financeiro, c.financeiro.usuarioId);
    expect(s.uso.pf).toBeGreaterThanOrEqual(1);
    expect(s.resumo.pf).toMatch(/conexão PF/);
  });

  it('conexões gravadas guardam o titular', async () => {
    const [linha] = await c.db.select().from(conexaoBancaria).where(eq(conexaoBancaria.nome, 'Sicredi PF'));
    expect(linha?.titularId).toBe(c.financeiro.usuarioId);
  });
});
