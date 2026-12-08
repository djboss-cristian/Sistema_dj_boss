import { AcessoNegado } from '@djboss/core';
import { dadosDoRecibo, PedidoInvalido, pdfRecibo, ShowNaoEncontrado } from '@djboss/eventos';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

const texto = (mensagem: string, status: number) =>
  new Response(mensagem, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

/** Recibo do cachê em PDF, aberto no navegador. Só para quem vê o financeiro do show. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  // Fora do try: obterAcesso redireciona (login, 2FA, aparelho) e o redirecionamento não pode ser engolido.
  const acesso = await obterAcesso();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return texto('Show não encontrado.', 404);
  try {
    const hoje = hojeEmSaoPaulo();
    const bytes = await pdfRecibo(await dadosDoRecibo(db(), acesso, id), hoje);
    return new Response(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="recibo-${hoje}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    if (e instanceof AcessoNegado) return texto('Você não tem acesso a este recibo.', 403);
    if (e instanceof ShowNaoEncontrado) return texto(e.message, 404);
    if (e instanceof PedidoInvalido) return texto(e.message, 422);
    // Erro inesperado: o detalhe técnico fica só no servidor.
    console.error('Recibo do cachê: falha ao gerar o PDF.', e);
    return texto('Não foi possível gerar o recibo. Tente de novo.', 500);
  }
}
