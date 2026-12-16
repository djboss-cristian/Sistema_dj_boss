import { describe, expect, it } from 'vitest';
import { verificarTurnstile, type FetchLike } from './turnstile';

const fetchOk: FetchLike = async () => ({ json: async () => ({ success: true }) });
const fetchFalha: FetchLike = async () => ({ json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }) });
const fetchErro: FetchLike = async () => {
  throw new Error('rede indisponível');
};

describe('Turnstile server-side (siteverify)', () => {
  it('sem chave secreta configurada: não bloqueia (compatível com o estado atual)', async () => {
    await expect(verificarTurnstile(null, undefined, null, fetchErro)).resolves.toEqual({ ok: true });
  });

  it('com chave: sem token recusa sem chamar a rede', async () => {
    let chamou = false;
    const espiao: FetchLike = async () => {
      chamou = true;
      return fetchOk('x', {});
    };
    const r = await verificarTurnstile('', 'segredo-de-teste', null, espiao);
    expect(r.ok).toBe(false);
    expect(chamou).toBe(false);
  });

  it('com chave: token válido aprova; inválido recusa; erro de rede falha fechado', async () => {
    await expect(verificarTurnstile('bom', 'segredo', null, fetchOk)).resolves.toEqual({ ok: true });
    expect((await verificarTurnstile('ruim', 'segredo', null, fetchFalha)).ok).toBe(false);
    expect((await verificarTurnstile('bom', 'segredo', null, fetchErro)).ok).toBe(false);
  });

  it('sem token: só o host local é dispensado; a rede nunca é chamada', async () => {
    let chamou = false;
    const espiao: FetchLike = async () => {
      chamou = true;
      return fetchOk('x', {});
    };
    await expect(verificarTurnstile(null, 'segredo', null, espiao, { permitirSemTokenEmLocal: true })).resolves.toEqual({ ok: true });
    expect((await verificarTurnstile(null, 'segredo', null, espiao)).ok).toBe(false);
    expect(chamou).toBe(false);
  });
});
