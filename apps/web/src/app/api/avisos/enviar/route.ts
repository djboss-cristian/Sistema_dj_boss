import { NextResponse } from 'next/server';
import webpush from 'web-push';
import { carregarAcesso, tem } from '@djboss/core';
import { avisosDoDia, desativarEndpoint, hojeEmSaoPaulo, inscricoesAtivas, registrarAviso } from '@djboss/financeiro';
import { db } from '@/lib/db';

/**
 * Envio agendado das notificações push de vencimento (rodar 1 a 2 vezes por dia, ex.: 8h).
 * Chamada: GET ou POST com o cabeçalho "Authorization: Bearer <CRON_SECRET>".
 * Precisa de VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT (gere com: npx web-push generate-vapid-keys).
 * Cada aviso sai uma vez por pessoa e por dia, mesmo se a rotina rodar de novo.
 */
async function enviar(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.get('authorization') !== `Bearer ${segredo}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    return NextResponse.json({ ok: false, erro: 'Chaves VAPID não configuradas.' }, { status: 503 });
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const hoje = hojeEmSaoPaulo();
  const inscricoes = await inscricoesAtivas(db());
  const porUsuario = new Map<string, typeof inscricoes>();
  for (const i of inscricoes) porUsuario.set(i.usuarioId, [...(porUsuario.get(i.usuarioId) ?? []), i]);

  let enviados = 0;
  for (const [usuarioId, aparelhos] of porUsuario) {
    const acesso = await carregarAcesso(db(), usuarioId).catch(() => null);
    if (!acesso?.ativo || !tem(acesso, 'financeiro', 'ver')) continue;
    for (const aviso of await avisosDoDia(db(), acesso, hoje)) {
      if (!(await registrarAviso(db(), `${usuarioId}:${aviso.chave}`))) continue;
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
