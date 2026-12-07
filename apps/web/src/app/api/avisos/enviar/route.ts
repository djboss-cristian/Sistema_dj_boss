import { NextResponse } from 'next/server';
import { autorizacaoConfere } from '@/lib/segredo-cron';
import webpush from 'web-push';
import { agoraEmSaoPaulo, emSilencio, lerPreferenciaDeAvisos, tipoDoAviso } from '@djboss/core';
import { desativarEndpoint, hojeEmSaoPaulo, inscricoesAtivas } from '@djboss/financeiro';
import { avisosParaEnviar } from '@djboss/relatorios';
import { db } from '@/lib/db';

/**
 * Envio agendado das notificações push (rodar 1 a 2 vezes por dia, ex.: 8h): vencimentos,
 * resumo semanal (segundas) e lembrete mensal de revisão de acessos (dia 1º).
 * Chamada: GET ou POST com o cabeçalho "Authorization: Bearer <CRON_SECRET>".
 * Precisa de VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT (gere com: npx web-push generate-vapid-keys).
 * Cada aviso sai uma vez por pessoa e por dia, mesmo se a rotina rodar de novo.
 * Respeita as preferências de cada pessoa (Minhas configurações): tipos de aviso, canal push e horário
 * de silêncio. Em silêncio, a pessoa é pulada e os avisos ficam para a próxima rodada (nada é marcado como enviado).
 * O canal e-mail só fica guardado: ainda não há envio de e-mail.
 * Rate limit: máximo 1 execução por minuto por segredo (evita abuso se segredo vazar).
 */
const cronRateLimit = new Map<string, number>();

async function enviar(req: Request) {
  const segredo = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization');
  if (!segredo || !autorizacaoConfere(auth, segredo)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  // Rate limit simples: 1 execução por minuto por segredo
  const agora = Date.now();
  const ultima = cronRateLimit.get(segredo) ?? 0;
  if (agora - ultima < 60_000) {
    return NextResponse.json({ ok: false, erro: 'Rate limit: aguarde 1 minuto entre execuções.' }, { status: 429 });
  }
  cronRateLimit.set(segredo, agora);
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    return NextResponse.json({ ok: false, erro: 'Chaves VAPID não configuradas.' }, { status: 503 });
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const hoje = hojeEmSaoPaulo();
  const inscricoes = await inscricoesAtivas(db());
  const porUsuario = new Map<string, typeof inscricoes>();
  for (const i of inscricoes) porUsuario.set(i.usuarioId, [...(porUsuario.get(i.usuarioId) ?? []), i]);

  const horaAgora = agoraEmSaoPaulo();
  let enviados = 0;
  for (const [usuarioId, aparelhos] of porUsuario) {
    const prefs = await lerPreferenciaDeAvisos(db(), usuarioId);
    if (!prefs.canais.includes('push') || emSilencio(horaAgora, prefs.silencioDe, prefs.silencioAte)) continue;
    // Vencimentos (quem tem Financeiro), resumo da semana (segunda) e lembrete de acessos (dia 1º, administrador).
    for (const aviso of await avisosParaEnviar(db(), usuarioId, hoje)) {
      if (!prefs.tipos.includes(tipoDoAviso(aviso.chave))) continue;
      const carga = JSON.stringify({ titulo: aviso.titulo, corpo: aviso.corpo, url: aviso.url, tag: aviso.chave });
      for (const a of aparelhos) {
        try {
          await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, carga, { TTL: 60 * 60 * 12 });
          enviados++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await desativarEndpoint(db(), a.endpoint);
        }
      }
    }
  }
  return NextResponse.json({ ok: true, enviados });
}

export const GET = enviar;
export const POST = enviar;
