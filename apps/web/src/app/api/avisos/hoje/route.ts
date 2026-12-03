import { NextResponse } from 'next/server';
import { tem } from '@djboss/core';
import { avisosDoDia, hojeEmSaoPaulo } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Contas vencendo hoje e amanhã (PJ e PF), para o aviso no navegador quando o app abre. */
export async function GET() {
  const acesso = await obterAcesso();
  if (!tem(acesso, 'financeiro', 'ver')) return NextResponse.json({ avisos: [] });
  const avisos = await avisosDoDia(db(), acesso, hojeEmSaoPaulo());
  return NextResponse.json({ avisos }, { headers: { 'Cache-Control': 'no-store' } });
}
