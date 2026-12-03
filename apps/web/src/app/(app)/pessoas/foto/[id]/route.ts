import { NextResponse } from 'next/server';
import { obterPessoa } from '@djboss/core';
import { linkDoArquivoProducao } from '@/lib/armazenamento';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Abre a foto da pessoa: confere a permissão e redireciona para um link assinado que vale 60 s. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const acesso = await obterAcesso();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse('Não encontrado', { status: 404 });
  try {
    const p = await obterPessoa(db(), acesso, id);
    if (!p.fotoCaminho) return new NextResponse('Sem foto', { status: 404 });
    const link = await linkDoArquivoProducao(p.fotoCaminho);
    return NextResponse.redirect(link, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new NextResponse('Foto indisponível', { status: 404 });
  }
}
