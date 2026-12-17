import { NextResponse } from 'next/server';
import { comprovanteDoVale, comprovanteDoReembolso } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

const ID = /^[0-9a-f-]{36}$/i;

/**
 * Baixa o comprovante em PDF: vale (adiantamento) ou reembolso.
 * Ex.: /financeiro/comprovantes?tipo=vale&id=<adiantamentoId>
 *      /financeiro/comprovantes?tipo=reembolso&pessoa=<pessoaId>&lancamentos=<id,id>&data=AAAA-MM-DD
 */
export async function GET(req: Request) {
  const acesso = await obterAcesso();
  const u = new URL(req.url);
  const tipo = u.searchParams.get('tipo');
  try {
    let pdf: Uint8Array;
    let nome: string;
    if (tipo === 'vale') {
      const id = u.searchParams.get('id') ?? '';
      if (!ID.test(id)) return new NextResponse('Não encontrado', { status: 404 });
      pdf = await comprovanteDoVale(db(), acesso, id);
      nome = 'vale';
    } else if (tipo === 'reembolso') {
      const pessoaId = u.searchParams.get('pessoa') ?? '';
      const lancamentoIds = (u.searchParams.get('lancamentos') ?? '').split(',').filter(Boolean);
      const data = u.searchParams.get('data') ?? '';
      if (!ID.test(pessoaId) || !lancamentoIds.every((i) => ID.test(i)) || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
        return new NextResponse('Não encontrado', { status: 404 });
      }
      pdf = await comprovanteDoReembolso(db(), acesso, { pessoaId, lancamentoIds, dataPagamento: data });
      nome = 'reembolso';
    } else {
      return new NextResponse('Não encontrado', { status: 404 });
    }
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `inline; filename="${nome}-${u.searchParams.get('id') ?? u.searchParams.get('pessoa')}.pdf"`,
        'cache-control': 'no-store',
      },
    });
  } catch {
    return new NextResponse('Comprovante indisponível', { status: 404 });
  }
}
