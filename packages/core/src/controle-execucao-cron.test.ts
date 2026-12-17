import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import type { Db } from '@djboss/db';
import { executarCronSePuder, podeExecutarCron, registrarExecucaoCron } from './controle-execucao-cron';

let db: Db;
let fechar: () => Promise<void>;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
});
afterAll(() => fechar());

/**
 * Antes da correção, o limite era uma Map em memória de cada processo: duas instâncias (serverless)
 * não se viam e ambas executavam. Agora quem decide é o índice único (segredo, minuto) no banco.
 */
describe('limite de execução dos crons', () => {
  it('a primeira execução passa e a segunda no mesmo minuto é recusada', async () => {
    expect(await executarCronSePuder(db, 'segredo-do-teste')).toBe(true);
    expect(await executarCronSePuder(db, 'segredo-do-teste')).toBe(false);
  });

  it('duas tentativas concorrentes: só uma é autorizada', async () => {
    const resultados = await Promise.all([
      registrarExecucaoCron(db, 'segredo-concorrente'),
      registrarExecucaoCron(db, 'segredo-concorrente'),
    ]);
    expect(resultados.filter(Boolean)).toHaveLength(1);
  });

  it('segredos diferentes não se bloqueiam entre si', async () => {
    expect(await executarCronSePuder(db, 'segredo-a')).toBe(true);
    expect(await executarCronSePuder(db, 'segredo-b')).toBe(true);
  });

  it('sem segredo, nunca executa', async () => {
    expect(await executarCronSePuder(db, '')).toBe(false);
    expect(await podeExecutarCron(db, undefined)).toBe(false);
  });
});
