import { NextResponse } from 'next/server';
import { obterAnexo } from '@djboss/producao';
import { linkDoArquivoProducao } from '@/lib/armazenamento';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Abre um anexo da ficha: confere a permissão e redireciona para um link que vale 1 minuto. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const acesso = await obterAcesso();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse('Não encontrado', { status: 404 });
  try {
    const anexo = await obterAnexo(db(), acesso, id);
    const link = await linkDoArquivoProducao(anexo.caminho);
    return NextResponse.redirect(link, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new NextResponse('Arquivo indisponível', { status: 404 });
  }
}
