import { describe, expect, it } from 'vitest';
import type { TransacaoExterna } from './importacao';
import { buscarComRetentativa, valeTentarDeNovo } from './sincronizacao';

const t: TransacaoExterna = { idExterno: 'x1', data: '2026-12-01', descricao: 'Exemplo', valorCentavos: -100 };
const semEspera = async () => {};

describe('retentativa controlada da busca', () => {
  it('falha passageira (5xx) é tentada de novo e dá certo', async () => {
    let n = 0;
    const r = await buscarComRetentativa(
      async () => {
        n++;
        if (n < 3) throw new Error('Pluggy respondeu 503 em /transactions.');
        return [t];
      },
      { esperar: semEspera },
    );
    expect(r).toEqual([t]);
    expect(n).toBe(3);
  });

  it('erro de credencial não é tentado de novo', async () => {
    let n = 0;
    await expect(
      buscarComRetentativa(
        async () => {
          n++;
          throw new Error('Pluggy recusou as credenciais (401).');
        },
        { esperar: semEspera },
      ),
    ).rejects.toThrow(/credenciais/);
    expect(n).toBe(1);
  });

  it('autorização vencida não é tentada de novo', async () => {
    let n = 0;
    await expect(
      buscarComRetentativa(
        async () => {
          n++;
          throw new Error('Autorização vencida.');
        },
        { esperar: semEspera },
      ),
    ).rejects.toThrow();
    expect(n).toBe(1);
  });

  it('desiste depois do limite de tentativas', async () => {
    let n = 0;
    await expect(
      buscarComRetentativa(
        async () => {
          n++;
          throw new Error('fetch failed');
        },
        { esperar: semEspera, tentativas: 2 },
      ),
    ).rejects.toThrow(/fetch failed/);
    expect(n).toBe(2);
  });

  it('classifica o que vale tentar de novo', () => {
    expect(valeTentarDeNovo('Pluggy respondeu 502 em /accounts.')).toBe(true);
    expect(valeTentarDeNovo('fetch failed')).toBe(true);
    expect(valeTentarDeNovo('Pluggy recusou as credenciais (401).')).toBe(false);
    expect(valeTentarDeNovo('Autorização vencida em 01/12/2026.')).toBe(false);
    expect(valeTentarDeNovo('Esta conexão é por arquivo: use a importação de arquivo.')).toBe(false);
  });
});
