import { NextResponse } from 'next/server';
import { AcessoNegado } from '@djboss/core';
import { baixarSemanal, PedidoInvalido } from '@djboss/relatorios';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { obterAcesso } from '@/lib/sessao';

/** Baixa o relatório semanal em PDF (1 página). Fica na auditoria. */
const dataOuNada = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

function voltarComErro(req: Request, erro: string, campos: URLSearchParams) {
  const url = new URL('/relatorios/semanal', req.url);
  for (const nome of ['escopo', 'referencia']) {
    const v = campos.get(nome);
    if (v) url.searchParams.set(nome, v);
  }
  url.searchParams.set('erro', erro);
  return NextResponse.redirect(url, 303);
}

export async function GET(req: Request) {
  const campos = new URL(req.url).searchParams;
  // Fora do try: obterAcesso redireciona (login, 2FA, aparelho) e o redirecionamento não pode ser engolido.
  const acesso = await obterAcesso();
  const escopoPedido = campos.get('escopo');
  const escopo = escopoPedido === 'pj' || escopoPedido === 'pf' ? escopoPedido : await escopoAtual();
  try {
    const arquivo = await baixarSemanal(db(), acesso, { escopo, referencia: dataOuNada(campos.get('referencia')) ?? hojeEmSaoPaulo() });
    return new Response(Buffer.from(arquivo.bytes), {
      headers: {
        'Content-Type': arquivo.tipoMime,
        'Content-Disposition': `attachment; filename="${arquivo.nome}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    if (e instanceof AcessoNegado) return voltarComErro(req, 'Você não tem acesso a esse relatório.', campos);
    if (e instanceof PedidoInvalido) return voltarComErro(req, e.message, campos);
    // Erro inesperado: o detalhe técnico fica só no servidor.
    console.error('Relatório semanal: falha ao gerar o PDF.', e);
    return voltarComErro(req, 'Não foi possível gerar o relatório. Tente de novo.', campos);
  }
}
