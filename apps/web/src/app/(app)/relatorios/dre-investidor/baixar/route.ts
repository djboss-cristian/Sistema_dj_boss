import { NextResponse } from 'next/server';
import { AcessoNegado } from '@djboss/core';
import { baixarDreInvestidor, FORMATOS_DRE_INVESTIDOR, PedidoInvalido, type FormatoDreInvestidor } from '@djboss/relatorios';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { obterAcesso } from '@/lib/sessao';

/** Baixa a DRE para investidor em PDF ou planilha. Fica na auditoria. */
const dataOuNada = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
/** `artista` vazio/desconhecido = agência inteira; nunca deixar um id inválido furar o filtro. */
const uuidOuNada = (v: string | null) => (v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : undefined);

function voltarComErro(req: Request, erro: string, campos: URLSearchParams) {
  const url = new URL('/relatorios/dre-investidor', req.url);
  for (const nome of ['escopo', 'ate', 'artista']) {
    const v = campos.get(nome);
    if (v) url.searchParams.set(nome, v);
  }
  url.searchParams.set('erro', erro);
  return NextResponse.redirect(url, 303);
}

export async function GET(req: Request) {
  const campos = new URL(req.url).searchParams;
  const acesso = await obterAcesso();
  const formato = campos.get('formato') as FormatoDreInvestidor;
  if (!(FORMATOS_DRE_INVESTIDOR as readonly string[]).includes(formato)) return voltarComErro(req, 'Escolha o formato.', campos);
  const escopoPedido = campos.get('escopo');
  const escopo = escopoPedido === 'pj' || escopoPedido === 'pf' ? escopoPedido : await escopoAtual();
  try {
    const arquivo = await baixarDreInvestidor(db(), acesso, {
      escopo,
      formato,
      ate: dataOuNada(campos.get('ate')),
      artistaId: uuidOuNada(campos.get('artista')),
    });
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
    console.error('DRE para investidor: falha ao gerar o arquivo.', e);
    return voltarComErro(req, 'Não foi possível gerar o relatório. Tente de novo.', campos);
  }
}
