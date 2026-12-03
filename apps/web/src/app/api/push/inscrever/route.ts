import { NextResponse } from 'next/server';
import { removerInscricao, salvarInscricao } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Guarda o aparelho para receber notificações push de vencimento. */
export async function POST(req: Request) {
  const acesso = await obterAcesso();
  try {
    const corpo = (await req.json()) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    await salvarInscricao(db(), acesso, {
      endpoint: String(corpo.endpoint ?? ''),
      keys: { p256dh: String(corpo.keys?.p256dh ?? ''), auth: String(corpo.keys?.auth ?? '') },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: e instanceof Error ? e.message : 'Não foi possível ativar.' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const acesso = await obterAcesso();
  const corpo = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (corpo.endpoint) await removerInscricao(db(), acesso, corpo.endpoint);
  return NextResponse.json({ ok: true });
}
