import { describe, expect, it } from 'vitest';
import {
  configInstagram,
  configWhatsApp,
  enviarWhatsApp,
  instagramConfigurado,
  podeEnviarAutomaticamente,
  responderInstagram,
  telefoneParaApi,
  whatsappConfigurado,
} from './automacao';

const ENV = { WHATSAPP_TOKEN: 'token-ficticio', WHATSAPP_PHONE_NUMBER_ID: '123456' };

/** fetch falso que devolve uma resposta pronta e guarda a chamada. */
function fetchFalso(status: number, corpo: unknown) {
  const chamadas: { url: string; init?: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init });
    return new Response(JSON.stringify(corpo), { status });
  }) as typeof fetch;
  return { fn, chamadas };
}

describe('WhatsApp automático', () => {
  it('sem chaves fica desligado', () => {
    expect(configWhatsApp({})).toBeNull();
    expect(whatsappConfigurado({})).toBe(false);
    expect(configWhatsApp(ENV)).toMatchObject({ phoneNumberId: '123456', versaoApi: 'v21.0' });
    expect(whatsappConfigurado(ENV)).toBe(true);
  });

  it('telefone vira só dígitos com o 55', () => {
    expect(telefoneParaApi('(11) 98765-4321')).toBe('5511987654321');
    expect(telefoneParaApi('5511987654321')).toBe('5511987654321');
    expect(() => telefoneParaApi('')).toThrow();
  });

  it('só envia texto livre com a janela de 24h aberta', () => {
    const m = { telefone: '11987654321', texto: 'Olá!' };
    expect(podeEnviarAutomaticamente(m, { janelaAberta: false }).enviar).toBe(false);
    expect(podeEnviarAutomaticamente(m, { janelaAberta: true }).enviar).toBe(true);
    expect(podeEnviarAutomaticamente({ ...m, texto: '  ' }, { janelaAberta: true }).enviar).toBe(false);
    expect(podeEnviarAutomaticamente({ ...m, telefone: '' }, { janelaAberta: true }).enviar).toBe(false);
  });

  it('envia pela API e devolve o id da mensagem', async () => {
    const { fn, chamadas } = fetchFalso(200, { messages: [{ id: 'wamid.ABC' }] });
    const r = await enviarWhatsApp({ telefone: '11987654321', texto: 'Olá!' }, { janelaAberta: true, env: ENV, fetchFn: fn });
    expect(r).toEqual({ ok: true, idMensagem: 'wamid.ABC' });
    expect(chamadas[0]!.url).toContain('/v21.0/123456/messages');
    const corpo = JSON.parse(String(chamadas[0]!.init!.body));
    expect(corpo).toMatchObject({ messaging_product: 'whatsapp', to: '5511987654321', type: 'text', text: { body: 'Olá!' } });
  });

  it('erros nunca lançam: volta ok:false com o motivo', async () => {
    const semChaves = await enviarWhatsApp({ telefone: '11987654321', texto: 'Olá!' }, { janelaAberta: true, env: {} });
    expect(semChaves).toMatchObject({ ok: false, modoManual: true });

    const fechada = await enviarWhatsApp({ telefone: '11987654321', texto: 'Olá!' }, { janelaAberta: false, env: ENV });
    expect(fechada).toMatchObject({ ok: false, modoManual: true });

    const { fn } = fetchFalso(400, { error: { message: 'Número inválido' } });
    const erroApi = await enviarWhatsApp({ telefone: '11987654321', texto: 'Olá!' }, { janelaAberta: true, env: ENV, fetchFn: fn });
    expect(erroApi).toMatchObject({ ok: false, erro: 'Número inválido', modoManual: true });

    const quebra = (async () => {
      throw new Error('Sem internet');
    }) as typeof fetch;
    const falhaRede = await enviarWhatsApp({ telefone: '11987654321', texto: 'Olá!' }, { janelaAberta: true, env: ENV, fetchFn: quebra });
    expect(falhaRede).toMatchObject({ ok: false, erro: 'Sem internet' });
  });
});

describe('Instagram automático', () => {
  const ENV_IG = { INSTAGRAM_TOKEN: 'token-ficticio', INSTAGRAM_USER_ID: '999' };

  it('sem chaves fica desligado', () => {
    expect(configInstagram({})).toBeNull();
    expect(instagramConfigurado({})).toBe(false);
    expect(configInstagram(ENV_IG)).toMatchObject({ igUserId: '999', versaoApi: 'v21.0' });
  });

  it('responde a mensagem direta e trata erro', async () => {
    const { fn, chamadas } = fetchFalso(200, { messages: [{ id: 'ig.1' }] });
    const r = await responderInstagram({ destinatarioId: 'pessoa-1', texto: 'Oi!' }, { env: ENV_IG, fetchFn: fn });
    expect(r).toEqual({ ok: true, idMensagem: 'ig.1' });
    expect(chamadas[0]!.url).toContain('/v21.0/999/messages');

    const { fn: fnErro } = fetchFalso(401, { error: { message: 'Token expirado' } });
    expect(await responderInstagram({ destinatarioId: 'pessoa-1', texto: 'Oi!' }, { env: ENV_IG, fetchFn: fnErro })).toEqual({
      ok: false,
      erro: 'Token expirado',
    });
    expect(await responderInstagram({ destinatarioId: 'pessoa-1', texto: 'Oi!' }, { env: {} })).toMatchObject({ ok: false });
  });
});
