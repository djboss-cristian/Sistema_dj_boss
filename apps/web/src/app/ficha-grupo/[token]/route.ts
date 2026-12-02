import { NextResponse } from 'next/server';
import { pdfPorToken } from '@djboss/producao';
import { baixarArquivoProducao } from '@/lib/armazenamento';
import { db } from '@/lib/db';

/**
 * Link do grupo (sem login): entrega só o PDF da versão do grupo, enquanto não vencer
 * (7 dias depois do show) nem for revogado. Nunca entrega o .docx.
 */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const cabecalhos = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
  const doc = await pdfPorToken(db(), token).catch(() => null);
  if (!doc) {
    return new NextResponse('Este link da ficha expirou ou foi substituído. Peça o link atualizado à produção.', {
      status: 410,
      headers: { ...cabecalhos, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  try {
    const pdf = await baixarArquivoProducao(doc.caminho);
    return new NextResponse(pdf, {
      headers: {
        ...cabecalhos,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(doc.nomeArquivo)}`,
      },
    });
  } catch {
    return new NextResponse('Ficha indisponível no momento. Tente de novo em instantes.', {
      status: 503,
      headers: { ...cabecalhos, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
