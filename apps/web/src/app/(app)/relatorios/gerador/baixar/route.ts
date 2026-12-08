import { NextResponse } from 'next/server';
import { AcessoNegado } from '@djboss/core';
import { baixarRelatorio, FORMATOS_GERADOR, PedidoInvalido, RELATORIOS_GERADOR, type FormatoGerador, type RelatorioGerador } from '@djboss/relatorios';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { obterAcesso } from '@/lib/sessao';

/** Baixa o relatório do gerador em PDF ou planilha, com todas as linhas (sem o limite da prévia). Fica na auditoria. */
const dataOuNada = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

function voltarComErro(req: Request, erro: string, campos: URLSearchParams) {
  const url = new URL('/relatorios/gerador', req.url);
  for (const nome of ['relatorio', 'escopo', 'de', 'ate']) {
    const v = campos.get(nome);
    if (v) url.searchParams.set(nome, v);
  }
  url.searchParams.set('erro', erro);
  return NextResponse.redirect(url, 303);
}

export async function GET(req: Request) {
  const campos = new URL(req.url).searchParams;
  const acesso = await obterAcesso();
  const relatorio = campos.get('relatorio') as RelatorioGerador;
  const formato = campos.get('formato') as FormatoGerador;
  if (!(RELATORIOS_GERADOR as readonly string[]).includes(relatorio)) return voltarComErro(req, 'Escolha o relatório.', campos);
  if (!(FORMATOS_GERADOR as readonly string[]).includes(formato)) return voltarComErro(req, 'Escolha o formato.', campos);
  const escopoPedido = campos.get('escopo');
  const escopo = escopoPedido === 'pj' || escopoPedido === 'pf' ? escopoPedido : await escopoAtual();
  try {
    const arquivo = await baixarRelatorio(db(), acesso, { relatorio, formato, escopo, de: dataOuNada(campos.get('de')), ate: dataOuNada(campos.get('ate')) });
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
    console.error('Gerador de relatórios: falha ao gerar o arquivo.', e);
    return voltarComErro(req, 'Não foi possível gerar o relatório. Tente de novo.', campos);
  }
}
