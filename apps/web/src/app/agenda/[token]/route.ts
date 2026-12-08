import { NextResponse } from 'next/server';
import { icsPorToken } from '@djboss/eventos';
import { db } from '@/lib/db';

const CABECALHOS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
const TOKEN = /^[0-9a-f]{64}$/;

const texto = (mensagem: string, status: number) =>
  new NextResponse(mensagem, { status, headers: { ...CABECALHOS, 'Content-Type': 'text/plain; charset=utf-8' } });

/**
 * Calendário pessoal (.ics, sem login): os shows confirmados da pessoa, sem valores. Vale enquanto o link não for
 * desligado e a pessoa continuar ativa e com acesso à agenda.
 */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const vencido = () => texto('Este link da agenda foi desligado ou substituído. Gere um novo na Agenda do sistema.', 410);
  if (!TOKEN.test(token)) return vencido();
  try {
    const ics = await icsPorToken(db(), token);
    if (ics === null) return vencido();
    return new NextResponse(ics, {
      headers: { ...CABECALHOS, 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="djboss-shows.ics"' },
    });
  } catch (e) {
    console.error('Agenda: falha ao abrir o link do calendário.', e);
    return texto('Agenda indisponível no momento. Tente de novo em instantes.', 503);
  }
}
