import 'server-only';

/**
 * Envio de e-mail pela Resend (https://resend.com).
 * A chave vem só do ambiente: RESEND_API_KEY e EMAIL_REMETENTE.
 * Sem chave: não envia e responde "não configurado" (nada quebra).
 * O remetente precisa ser um endereço confirmado (próprio e-mail) ou de domínio verificado.
 */
export const RESEND_URL = 'https://api.resend.com/emails';

export interface Email {
  para: string[];
  assunto: string;
  texto: string;
}

export interface ResultadoEnvio {
  enviado: boolean;
  motivo?: string;
  id?: string;
}

type Buscar = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

/** Envia (ou explica por que não enviou). O `buscar` é injetável para o teste não usar a rede. */
export async function enviarEmail(
  email: Email,
  env: Record<string, string | undefined> = process.env,
  buscar: Buscar = fetch as unknown as Buscar,
): Promise<ResultadoEnvio> {
  const chave = env.RESEND_API_KEY?.trim();
  const remetente = env.EMAIL_REMETENTE?.trim();
  if (!chave || !remetente) return { enviado: false, motivo: 'E-mail não configurado (RESEND_API_KEY e EMAIL_REMETENTE).' };
  const para = [...new Set(email.para.map((p) => p.trim().toLowerCase()).filter((p) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p)))];
  if (para.length === 0) return { enviado: false, motivo: 'Nenhum destinatário válido.' };
  try {
    const r = await buscar(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: remetente, to: para, subject: email.assunto, text: email.texto }),
    });
    if (!r.ok) return { enviado: false, motivo: `A Resend respondeu ${r.status}.` };
    const json = (await r.json().catch(() => ({}))) as { id?: string };
    return { enviado: true, id: json.id };
  } catch {
    return { enviado: false, motivo: 'Falha de rede ao enviar o e-mail.' };
  }
}

/** Endereço público do sistema para os links dos e-mails (nunca inventar: usa o ambiente). */
export function enderecoDoSistema(env: Record<string, string | undefined> = process.env): string {
  return (env.NEXT_PUBLIC_SITE_URL ?? (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : 'https://sistema-dj-boss.vercel.app')).replace(/\/+$/, '');
}
