/**
 * WhatsApp automático (Fase 9): envio pela API oficial do WhatsApp Cloud (Meta) quando as
 * variáveis de ambiente estão configuradas. Sem chaves, o sistema continua no modo manual
 * (abrir o wa.me com o texto pronto) e a tela avisa que a automação está desligada.
 * Nenhuma chave fica no código: só lê process.env.
 */
import { z } from 'zod';

export interface ConfigWhatsApp {
  token: string;
  phoneNumberId: string;
  versaoApi: string;
}

/** Lê a configuração do ambiente. Sem token e número, devolve null (automação desligada). */
export function configWhatsApp(env: Record<string, string | undefined> = process.env): ConfigWhatsApp | null {
  const token = env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) return null;
  return { token, phoneNumberId, versaoApi: env.WHATSAPP_API_VERSION?.trim() || 'v21.0' };
}

export const whatsappConfigurado = (env: Record<string, string | undefined> = process.env): boolean =>
  configWhatsApp(env) !== null;

/** Telefone do wa.me (55DDDNÚMERO) para o formato da API (só dígitos, com o 55). */
export function telefoneParaApi(telefone: string): string {
  const digitos = telefone.replace(/\D/g, '');
  if (!digitos) throw new Error('Telefone inválido: informe DDD + número. Ex.: (11) 98765-4321.');
  return digitos.startsWith('55') ? digitos : `55${digitos}`;
}

export interface MensagemLivre {
  telefone: string;
  texto: string;
}

/**
 * Decide o que pode sair automaticamente.
 * A API oficial só aceita texto livre dentro da janela de 24h depois da última mensagem do cliente;
 * fora dela, só modelos (templates) aprovados. Como não temos a janela registrada, o texto livre
 * fica bloqueado por padrão e a mensagem volta para o modo manual (o dono envia pelo wa.me).
 * `janelaAberta` é informado por quem sabe (ex.: houve mensagem do cliente nas últimas 24h).
 */
export function podeEnviarAutomaticamente(m: MensagemLivre, opts: { janelaAberta: boolean }): { enviar: boolean; motivo: string } {
  if (!opts.janelaAberta) {
    return { enviar: false, motivo: 'Fora da janela de 24h: o WhatsApp exige modelo aprovado. Envie manualmente pelo wa.me.' };
  }
  if (!m.texto.trim()) return { enviar: false, motivo: 'Mensagem vazia.' };
  try {
    telefoneParaApi(m.telefone);
  } catch {
    return { enviar: false, motivo: 'Telefone inválido: informe DDD + número.' };
  }
  return { enviar: true, motivo: 'Pode enviar.' };
}

const respostaEnvio = z.object({
  messages: z.array(z.object({ id: z.string() })).optional(),
  error: z.object({ message: z.string() }).optional(),
});

export type ResultadoEnvioWhatsApp =
  | { ok: true; idMensagem: string }
  | { ok: false; erro: string; modoManual: true };

/**
 * Envia texto pela API oficial. Nunca lança: em qualquer falha devolve ok:false com o erro,
 * e a tela oferece o envio manual. `fetch` é injetável para teste (sem rede).
 */
export async function enviarWhatsApp(
  m: MensagemLivre,
  opts: { janelaAberta: boolean; env?: Record<string, string | undefined>; fetchFn?: typeof fetch },
): Promise<ResultadoEnvioWhatsApp> {
  const cfg = configWhatsApp(opts.env ?? process.env);
  if (!cfg) return { ok: false, erro: 'Automação do WhatsApp desligada: faltam WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID.', modoManual: true };
  const pode = podeEnviarAutomaticamente(m, opts);
  if (!pode.enviar) return { ok: false, erro: pode.motivo, modoManual: true };

  const f = opts.fetchFn ?? fetch;
  try {
    const r = await f(`https://graph.facebook.com/${cfg.versaoApi}/${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: telefoneParaApi(m.telefone),
        type: 'text',
        text: { body: m.texto },
      }),
    });
    const dados = respostaEnvio.safeParse(await r.json().catch(() => ({})));
    if (!r.ok || !dados.success || !dados.data.messages?.length) {
      const erro = dados.success ? dados.data.error?.message : undefined;
      return { ok: false, erro: erro ?? `O WhatsApp respondeu ${r.status}.`, modoManual: true };
    }
    return { ok: true, idMensagem: dados.data.messages[0]!.id };
  } catch (e) {
    return { ok: false, erro: (e as Error).message || 'Falha de conexão com o WhatsApp.', modoManual: true };
  }
}

/**
 * Instagram automático (Fase 9): resposta pelo Instagram Graph API (Meta) quando as chaves
 * estão configuradas. Sem chaves, o link na bio com formulário continua sendo o caminho.
 */
export interface ConfigInstagram {
  token: string;
  igUserId: string;
  versaoApi: string;
}

export function configInstagram(env: Record<string, string | undefined> = process.env): ConfigInstagram | null {
  const token = env.INSTAGRAM_TOKEN?.trim();
  const igUserId = env.INSTAGRAM_USER_ID?.trim();
  if (!token || !igUserId) return null;
  return { token, igUserId, versaoApi: env.INSTAGRAM_API_VERSION?.trim() || 'v21.0' };
}

export const instagramConfigurado = (env: Record<string, string | undefined> = process.env): boolean =>
  configInstagram(env) !== null;

/**
 * Responde a uma mensagem direta do Instagram (API oficial só aceita resposta dentro de 24h
 * da última mensagem da pessoa). Nunca lança: falha volta ok:false e a tela orienta o manual.
 */
export async function responderInstagram(
  d: { destinatarioId: string; texto: string },
  opts: { env?: Record<string, string | undefined>; fetchFn?: typeof fetch } = {},
): Promise<{ ok: true; idMensagem: string } | { ok: false; erro: string }> {
  const cfg = configInstagram(opts.env ?? process.env);
  if (!cfg) return { ok: false, erro: 'Automação do Instagram desligada: faltam INSTAGRAM_TOKEN e INSTAGRAM_USER_ID.' };
  if (!d.texto.trim()) return { ok: false, erro: 'Mensagem vazia.' };
  const f = opts.fetchFn ?? fetch;
  try {
    const r = await f(`https://graph.facebook.com/${cfg.versaoApi}/${cfg.igUserId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: d.destinatarioId }, message: { text: d.texto } }),
    });
    const dados = respostaEnvio.safeParse(await r.json().catch(() => ({})));
    if (!r.ok || !dados.success || !dados.data.messages?.length) {
      const erro = dados.success ? dados.data.error?.message : undefined;
      return { ok: false, erro: erro ?? `O Instagram respondeu ${r.status}.` };
    }
    return { ok: true, idMensagem: dados.data.messages[0]!.id };
  } catch (e) {
    return { ok: false, erro: (e as Error).message || 'Falha de conexão com o Instagram.' };
  }
}
