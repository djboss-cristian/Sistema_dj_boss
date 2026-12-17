import { describe, expect, it } from 'vitest';
import type { TransacaoExterna } from '../importacao';
import { adaptadorDaConexao, criarAdaptador, provedoresDisponiveis, type ProvedorBancario } from './adaptadores';

const t = (id: string): TransacaoExterna => ({ idExterno: id, data: '2026-12-01', descricao: 'Exemplo', valorCentavos: -100 });

describe('camada de adaptadores bancários', () => {
  it('cada provedor tem nome e disponibilidade coerentes', () => {
    const env = { PLUGGY_CLIENT_ID: 'a', PLUGGY_CLIENT_SECRET: 'b' };
    expect(criarAdaptador('pluggy').disponivel(env)).toBe(true);
    expect(criarAdaptador('pluggy').disponivel({})).toBe(false);
    expect(criarAdaptador('inter_pj').disponivel({})).toBe(false);
    expect(criarAdaptador('sicredi_pj').disponivel({})).toBe(false);
    expect(criarAdaptador('ofx').disponivel({})).toBe(true);
    expect(criarAdaptador('csv').disponivel({})).toBe(true);
    expect(provedoresDisponiveis(env)).toMatchObject({ pluggy: true, ofx: true, csv: true });
  });

  it('traduz para o modelo interno, de cada provedor', async () => {
    const deps = {
      pluggy: async () => [t('p1')],
      inter: async () => [t('i1')],
      sicredi: async () => [t('s1')],
    };
    expect((await adaptadorDaConexao({ provedor: 'pluggy', idExterno: 'item' }, deps).buscar({ provedor: 'pluggy', idExterno: 'item' }, '2026-12-01', '2026-12-17'))[0]?.idExterno).toBe('p1');
    expect((await adaptadorDaConexao({ provedor: 'inter_pj', idExterno: null }, deps).buscar({ provedor: 'inter_pj', idExterno: null }, '2026-12-01', '2026-12-17'))[0]?.idExterno).toBe('i1');
    expect((await adaptadorDaConexao({ provedor: 'sicredi_pj', idExterno: null }, deps).buscar({ provedor: 'sicredi_pj', idExterno: null }, '2026-12-01', '2026-12-17'))[0]?.idExterno).toBe('s1');
  });

  it('conexão da Pluggy sem item autorizado falha com mensagem clara', async () => {
    await expect(criarAdaptador('pluggy', { pluggy: async () => { throw new Error('Conexão sem a autorização da Pluggy.'); } }).buscar({ provedor: 'pluggy', idExterno: null }, '2026-12-01', '2026-12-17')).rejects.toThrow(/autorização/);
  });

  it('provedor por arquivo não busca online', async () => {
    await expect(criarAdaptador('ofx').buscar({ provedor: 'ofx', idExterno: null }, '2026-12-01', '2026-12-17')).rejects.toThrow(/arquivo/);
    await expect(criarAdaptador('csv').buscar({ provedor: 'csv', idExterno: null }, '2026-12-01', '2026-12-17')).rejects.toThrow(/arquivo/);
  });

  it('provedor desconhecido falha alto em vez de adivinhar', () => {
    expect(() => criarAdaptador('banco-novo' as ProvedorBancario)).toThrow(/desconhecido/);
  });
});
