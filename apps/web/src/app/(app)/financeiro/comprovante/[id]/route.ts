import { NextResponse } from 'next/server';
import { tem } from '@djboss/core';
import { obterAnexo } from '@djboss/financeiro';
import { linkDoComprovante } from '@/lib/armazenamento';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Abre o comprovante: confere a permissão e redireciona para um link que vale 1 minuto. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const acesso = await obterAcesso();
  const { id } = await params;
  if (!tem(acesso, 'financeiro', 'ver') || !/^[0-9a-f-]{36}$/.test(id)) {
    return new NextResponse('Não encontrado', { status: 404 });
  }
  try {
    const anexo = await obterAnexo(db(), acesso, id);
    const link = await linkDoComprovante(anexo.caminho);
    return NextResponse.redirect(link, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new NextResponse('Comprovante indisponível', { status: 404 });
  }
}
