import { NextResponse } from 'next/server';
import { pdfRoteiro, roteiroPorToken, type Roteiro } from '@djboss/producao';
import { db } from '@/lib/db';

const CABECALHOS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
const TOKEN = /^[0-9a-f]{64}$/;

const texto = (mensagem: string, status: number) =>
  new NextResponse(mensagem, { status, headers: { ...CABECALHOS, 'Content-Type': 'text/plain; charset=utf-8' } });

/**
 * Roteiro do dia (sem login): PDF gerado na hora com os dados atuais, só enquanto o link não vencer
 * (7 dias depois do show) nem for revogado. Nunca tem cachê, valores nem dados de outros shows.
 */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const vencido = () => texto('Este roteiro expirou ou foi substituído. Peça o link atualizado à produção.', 410);
  if (!TOKEN.test(token)) return vencido();
  let roteiro: Roteiro | null;
  try {
    roteiro = await roteiroPorToken(db(), token);
  } catch (e) {
    console.error('Roteiro do dia: falha ao abrir o link.', e);
    return texto('Roteiro indisponível no momento. Tente de novo em instantes.', 503);
  }
  if (!roteiro) return vencido();
  try {
    const pdf = await pdfRoteiro(roteiro);
    return new NextResponse(Buffer.from(pdf), {
      headers: { ...CABECALHOS, 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="roteiro-do-dia.pdf"' },
    });
  } catch (e) {
    console.error('Roteiro do dia: falha ao gerar o PDF.', e);
    return texto('Roteiro indisponível no momento. Tente de novo em instantes.', 503);
  }
}
