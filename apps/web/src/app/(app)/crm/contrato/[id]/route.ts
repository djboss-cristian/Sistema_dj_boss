import { NextResponse } from 'next/server';
import { arquivoDoContrato } from '@djboss/crm';
import { linkDoContrato } from '@/lib/armazenamento';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Baixa um contrato gerado: confere a carteira e redireciona para um link que vale 1 minuto. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const acesso = await obterAcesso();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse('Não encontrado', { status: 404 });
  try {
    const k = await arquivoDoContrato(db(), acesso, id);
    const link = await linkDoContrato(k.caminho, k.nomeArquivo);
    return NextResponse.redirect(link, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new NextResponse('Contrato indisponível', { status: 404 });
  }
}
