import { NextResponse } from 'next/server';
import { datasLivresPorToken, pedirData, PedidoInvalido } from '@djboss/crm';
import { db } from '@/lib/db';

const CABECALHOS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
const TOKEN = /^[0-9a-f]{64}$/;

const texto = (mensagem: string, status: number) =>
  new NextResponse(mensagem, { status, headers: { ...CABECALHOS, 'Content-Type': 'text/plain; charset=utf-8' } });

/**
 * Datas livres públicas (sem login): o contratante vê os dias livres dos meses do link e pede
 * uma data, que vira um lead no CRM. Nunca mostra valores, clientes nem nomes de shows.
 */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token)) return texto('Link inválido.', 404);
  const livros = await datasLivresPorToken(db(), token);
  if (livros === null) return texto('Este link de datas não existe, venceu ou foi desligado.', 410);
  return new NextResponse(JSON.stringify(livros), {
    headers: { ...CABECALHOS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token)) return texto('Link inválido.', 404);
  const dados = (await req.json().catch(() => null)) as
    | { nome?: string; whatsapp?: string; cidade?: string; tipoEvento?: string; dataDesejada?: string }
    | null;
  if (!dados) return texto('Informe nome, WhatsApp, cidade e data desejada.', 400);
  try {
    await pedirData(db(), token, {
      nome: dados.nome ?? '',
      whatsapp: dados.whatsapp ?? '',
      cidade: dados.cidade ?? '',
      tipoEvento: dados.tipoEvento ?? undefined,
      dataDesejada: dados.dataDesejada ?? '',
    });
  } catch (e) {
    if (e instanceof PedidoInvalido) return texto(e.message, 400);
    console.error('Datas livres: falha ao pedir a data.', e);
    return texto('Não foi possível pedir a data. Tente de novo mais tarde ou chame no WhatsApp.', 503);
  }
  return new NextResponse(JSON.stringify({ ok: true }), {
    headers: { ...CABECALHOS, 'Content-Type': 'application/json; charset=utf-8' },
    status: 201,
  });
}
