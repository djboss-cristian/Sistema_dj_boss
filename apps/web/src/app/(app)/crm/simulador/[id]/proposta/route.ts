import { NextResponse } from 'next/server';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { gerarPdfProposta, propostaDaSimulacao } from '@djboss/simulador';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Proposta para o contratante: só cachê, data, cidade e o que está incluído. Nunca custos ou margem. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const acesso = await obterAcesso();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse('Não encontrado', { status: 404 });
  try {
    const proposta = await propostaDaSimulacao(db(), acesso, id);
    const pdf = await gerarPdfProposta(proposta, hojeEmSaoPaulo());
    const nome = `Proposta ${proposta.data.slice(8, 10)}-${proposta.data.slice(5, 7)} ${proposta.cidade}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, '');
    return new NextResponse(pdf as Uint8Array<ArrayBuffer>, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new NextResponse('Simulação não encontrada', { status: 404 });
  }
}
