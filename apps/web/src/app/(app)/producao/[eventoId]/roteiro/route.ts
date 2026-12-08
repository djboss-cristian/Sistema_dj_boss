import { NextResponse } from 'next/server';
import { AcessoNegado } from '@djboss/core';
import { montarRoteiro, pdfRoteiro, podeVerFicha } from '@djboss/producao';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Roteiro do dia em PDF (1 página, sem valores), baixado por quem vê a ficha do show. */
export async function GET(_: Request, { params }: { params: Promise<{ eventoId: string }> }) {
  const acesso = await obterAcesso();
  const { eventoId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(eventoId)) return new NextResponse('Não encontrado', { status: 404 });
  try {
    if (!(await podeVerFicha(db(), acesso, eventoId))) return new NextResponse('Sem acesso ao roteiro', { status: 403 });
    const roteiro = await montarRoteiro(db(), eventoId);
    const pdf = await pdfRoteiro(roteiro);
    const nome = `Roteiro ${roteiro.show.data.slice(8, 10)}-${roteiro.show.data.slice(5, 7)} ${roteiro.show.nome}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, '');
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    if (e instanceof AcessoNegado) return new NextResponse('Sem acesso ao roteiro', { status: 403 });
    if (e instanceof Error && /não encontrado/i.test(e.message)) return new NextResponse('Show não encontrado', { status: 404 });
    console.error('Roteiro do dia: falha ao gerar o PDF.', e);
    return new NextResponse('Não foi possível gerar o roteiro. Tente de novo.', { status: 500 });
  }
}
