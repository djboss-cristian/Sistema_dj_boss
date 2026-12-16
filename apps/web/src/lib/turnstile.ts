/**
 * Verificação server-side do Cloudflare Turnstile (siteverify). Só rodar no servidor:
 * o segredo vem de TURNSTILE_SECRET_KEY (ambiente) e nunca deve ir ao navegador.
 * - Sem TURNSTILE_SECRET_KEY configurada: no-op (não bloqueia) — o widget também não aparece.
 * - Com a chave: exige token válido; falha de rede/resposta = recusar (fail-closed).
 * O `fetch` é injetável para teste sem rede.
 */
export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type FetchLike = (
  url: string,
  init?: { method?: string; body?: URLSearchParams; headers?: Record<string, string> },
) => Promise<{ json: () => Promise<unknown> }>;

export async function verificarTurnstile(
  token: string | null | undefined,
  secretKey: string | undefined,
  remoteIp?: string | null,
  fetchFn: FetchLike = fetch as FetchLike,
  opcoes?: { permitirSemTokenEmLocal?: boolean },
): Promise<{ ok: boolean; motivo?: string }> {
  if (!secretKey) return { ok: true };
  // Só no host local: widget pode não rodar com sitekey de produção. Nunca em produção.
  if (!token && opcoes?.permitirSemTokenEmLocal) return { ok: true };
  if (!token) return { ok: false, motivo: 'Verificação de segurança ausente. Tente de novo.' };
  try {
    const body = new URLSearchParams({ secret: secretKey, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);
    const res = await fetchFn(TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    const json = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (json.success) return { ok: true };
    return { ok: false, motivo: 'Verificação de segurança inválida. Tente de novo.' };
  } catch {
    return { ok: false, motivo: 'Verificação de segurança indisponível. Tente de novo em instantes.' };
  }
}

/** Lê o segredo do ambiente (fora do código) e valida o token recebido do formulário. */
export async function verificarTurnstileDoFormulario(
  token: string | null | undefined,
  remoteIp?: string | null,
  opcoes?: { permitirSemTokenEmLocal?: boolean },
) {
  return verificarTurnstile(token, process.env.TURNSTILE_SECRET_KEY, remoteIp, fetch as FetchLike, opcoes);
}
