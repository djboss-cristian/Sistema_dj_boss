import { NextResponse } from 'next/server';
import { tem } from '@djboss/core';
import { abrirFicha, dadosDasPessoas, gerarDocx } from '@djboss/producao';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/**
 * .docx editável da ficha, só dentro do sistema: para quem edita a Produção ou tem Financeiro.
 * O cachê entra só para quem tem Financeiro (a ficha já vem sem ele para os demais).
 */
export async function GET(_: Request, { params }: { params: Promise<{ eventoId: string }> }) {
  const acesso = await obterAcesso();
  const { eventoId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(eventoId)) return new NextResponse('Não encontrado', { status: 404 });
  try {
    const ficha = await abrirFicha(db(), acesso, eventoId);
    if (!ficha.podeEditar && !tem(acesso, 'financeiro', 'ver')) return new NextResponse('Sem acesso ao arquivo editável', { status: 403 });
    const docx = await gerarDocx(ficha, await dadosDasPessoas(db(), acesso, ficha));
    const nome = `Ficha ${ficha.show.data.slice(8, 10)}-${ficha.show.data.slice(5, 7)} ${ficha.show.nome}.docx`.replace(/[^\p{L}\p{N} ._-]/gu, '');
    return new NextResponse(docx as Uint8Array<ArrayBuffer>, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new NextResponse('Ficha não encontrada', { status: 404 });
  }
}
