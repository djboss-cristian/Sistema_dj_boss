import { NextResponse } from 'next/server';
import { autorizacaoConfere } from '@/lib/segredo-cron';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { avisosParaEnviar } from '@djboss/relatorios';
import { db } from '@/lib/db';
import { enviarAvisosPush, vapidConfigurado } from '@/lib/push';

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
  if (!vapidConfigurado()) {
    return NextResponse.json({ ok: false, erro: 'Chaves VAPID não configuradas.' }, { status: 503 });
  }

  // Vencimentos (quem tem Financeiro), resumo da semana (segunda) e lembrete de acessos (dia 1º, administrador).
  const hoje = hojeEmSaoPaulo();
  const enviados = await enviarAvisosPush(db(), (usuarioId) => avisosParaEnviar(db(), usuarioId, hoje));
  return NextResponse.json({ ok: true, enviados });
}

export const GET = enviar;
export const POST = enviar;
