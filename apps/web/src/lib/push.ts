import 'server-only';
import webpush from 'web-push';
import { agoraEmSaoPaulo, emSilencio, lerPreferenciaDeAvisos, tipoDoAviso } from '@djboss/core';
import { desativarEndpoint, inscricoesAtivas, type Aviso } from '@djboss/financeiro';
import type { Db } from '@djboss/db';

/** As três chaves VAPID estão no ambiente (gere com: npx web-push generate-vapid-keys). */
export function vapidConfigurado(): boolean {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  return !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT);
}

/**
 * Laço de envio comum à rotina e aos avisos pontuais: para cada pessoa com aparelho inscrito,
 * respeita as preferências (canal push, tipos de aviso, horário de silêncio) e manda os avisos dela.
 * `avisosDe` só é chamado para quem não está em silêncio (a rotina marca os avisos como enviados ali).
 * Aparelho que o serviço de push diz não existir mais (404/410) é desativado.
 * Quem chama confere antes se o VAPID está configurado.
 */
export async function enviarAvisosPush(
  db: Db,
  avisosDe: (usuarioId: string) => Promise<Aviso[]>,
  usuarioIds?: string[],
): Promise<number> {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return 0;
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const filtro = usuarioIds ? new Set(usuarioIds) : null;
  const inscricoes = await inscricoesAtivas(db);
  const porUsuario = new Map<string, typeof inscricoes>();
  for (const i of inscricoes) {
    if (filtro && !filtro.has(i.usuarioId)) continue;
    porUsuario.set(i.usuarioId, [...(porUsuario.get(i.usuarioId) ?? []), i]);
  }

  const horaAgora = agoraEmSaoPaulo();
  let enviados = 0;
  for (const [usuarioId, aparelhos] of porUsuario) {
    const prefs = await lerPreferenciaDeAvisos(db, usuarioId);
    if (!prefs.canais.includes('push') || emSilencio(horaAgora, prefs.silencioDe, prefs.silencioAte)) continue;
    for (const aviso of await avisosDe(usuarioId)) {
      if (!prefs.tipos.includes(tipoDoAviso(aviso.chave))) continue;
      const carga = JSON.stringify({ titulo: aviso.titulo, corpo: aviso.corpo, url: aviso.url, tag: aviso.chave });
      for (const a of aparelhos) {
        try {
          await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, carga, { TTL: 60 * 60 * 12 });
          enviados++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await desativarEndpoint(db, a.endpoint);
        }
      }
    }
  }
  return enviados;
}

/**
 * Aviso pontual (mesmo formato dos avisos da rotina) para uma lista de pessoas.
 * Respeita as preferências e o silêncio, igual à rotina. Sem as chaves VAPID, devolve 0 sem erro.
 */
export async function enviarPushPara(db: Db, usuarioIds: string[], aviso: Aviso): Promise<number> {
  const ids = [...new Set(usuarioIds.filter(Boolean))];
  if (ids.length === 0 || !vapidConfigurado()) return 0;
  return enviarAvisosPush(db, async () => [aviso], ids);
}
