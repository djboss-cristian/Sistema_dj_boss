import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { montarCenario } from './teste-apoio';
import { criarConexao } from './conexoes';
import { importarTransacoes } from './importacao';
import { montarResumoBancario, nomesDeConexao, resumoBancarioDoEscopo } from './resumo-bancario';

describe('resumo bancário (regras puras)', () => {
  it('separa tratados e pendentes, e soma entradas e saídas', () => {
    const r = montarResumoBancario([
      { provedor: 'pluggy', conexaoId: 'c1', classe: 'conciliada', valorCentavos: 1000 },
      { provedor: 'pluggy', conexaoId: 'c1', classe: 'pendente', valorCentavos: -500 },
      { provedor: 'pluggy', conexaoId: 'c1', classe: 'pendente', valorCentavos: -300, temLancamento: true },
      { provedor: 'ofx', conexaoId: 'c2', classe: 'ignorada', valorCentavos: 100 },
    ]);
    expect(r.geral).toEqual({ total: 4, tratados: 3, pendentes: 1, entradasCentavos: 1100, saidasCentavos: 800 });
    expect(r.porProvedor.pluggy?.total).toBe(3);
    expect(r.porConexao.c2?.tratados).toBe(1);
    expect(r.pendentesFechamento).toBe(1);
  });

  it('lista vazia zera tudo', () => {
    const r = montarResumoBancario([]);
    expect(r.geral.total).toBe(0);
    expect(r.pendentesFechamento).toBe(0);
    expect(r.porProvedor).toEqual({});
  });
});

describe('resumo bancário no banco', () => {
  let c: Awaited<ReturnType<typeof montarCenario>>;
  beforeAll(async () => {
    c = await montarCenario();
    const conexaoId = await criarConexao(c.db, c.financeiro, { provedor: 'pluggy', escopo: 'pj', nome: 'Banco do teste', idExterno: 'item-resumo', titularId: c.financeiro.usuarioId });
    await importarTransacoes(c.db, c.financeiro, {
      provedor: 'pluggy',
      escopo: 'pj',
      conexaoId,
      transacoes: [
        { idExterno: 'r1', data: '2026-12-01', descricao: 'Entrada', valorCentavos: 1000 },
        { idExterno: 'r2', data: '2026-12-02', descricao: 'Saída', valorCentavos: -400 },
      ],
    });
  });
  afterAll(() => c.fechar());

  it('conta os movimentos do escopo e o nome da conexão', async () => {
    const r = await resumoBancarioDoEscopo(c.db, c.financeiro, 'pj');
    expect(r.geral.total).toBeGreaterThanOrEqual(2);
    expect(r.geral.pendentes).toBeGreaterThanOrEqual(2);
    expect(r.porProvedor.pluggy?.total).toBeGreaterThanOrEqual(2);
    const nomes = await nomesDeConexao(c.db, c.financeiro);
    expect(Object.values(nomes)).toContain('Banco do teste');
  });
});
