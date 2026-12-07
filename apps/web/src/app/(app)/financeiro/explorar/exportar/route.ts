import { NextResponse } from 'next/server';
import { AcessoNegado, executarComo } from '@djboss/core';
import { auditoria } from '@djboss/db/schema';
import { explorarGastos, formatarReais, hojeEmSaoPaulo, NOMES_FORMA } from '@djboss/financeiro';
import { paraCsv, paraPdf, paraXlsx, type Tabela } from '@djboss/relatorios';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { obterAcesso } from '@/lib/sessao';
import { filtrosDaUrl } from '../filtros-url';

/**
 * Baixa os gastos filtrados em PDF, XLSX ou CSV. Vale o mesmo acesso da tela (Financeiro: ver)
 * e a exportação fica na auditoria, como as dos relatórios.
 */
const FORMATOS = { csv: 'text/csv; charset=utf-8', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf' } as const;
const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

function voltarComErro(req: Request, erro: string) {
  const url = new URL('/financeiro/explorar', req.url);
  url.searchParams.set('erro', erro);
  return NextResponse.redirect(url, 303);
}

export async function GET(req: Request) {
  const parametros = new URL(req.url).searchParams;
  const formato = parametros.get('formato') as keyof typeof FORMATOS | null;
  if (!formato || !(formato in FORMATOS)) return voltarComErro(req, 'Escolha o formato da exportação.');
  const acesso = await obterAcesso();
  const escopo = await escopoAtual();
  const hoje = hojeEmSaoPaulo();
  const filtros = filtrosDaUrl(Object.fromEntries([...new Set(parametros.keys())].map((k) => [k, parametros.getAll(k)])), escopo, hoje);
  try {
    const r = await explorarGastos(db(), acesso, filtros);
    const gastos: Tabela = {
      titulo: `Gastos ${escopo.toUpperCase()}`,
      subtitulo: `${dataBR(filtros.de)} a ${dataBR(filtros.ate)} · ${r.itens.length} gasto(s) · total ${formatarReais(r.totalCentavos)}`,
      colunas: [
        { titulo: 'Data', tipo: 'data' },
        { titulo: 'Descrição', tipo: 'texto' },
        { titulo: 'Categoria', tipo: 'texto' },
        { titulo: 'Forma de pagamento', tipo: 'texto' },
        { titulo: 'Situação', tipo: 'texto' },
        { titulo: 'Valor', tipo: 'reais' },
        { titulo: 'Divisão', tipo: 'texto' },
      ],
      linhas: [
        ...r.itens.map((i) => [
          i.data,
          i.descricao,
          i.categoria,
          NOMES_FORMA[i.formaPagamento as keyof typeof NOMES_FORMA] ?? i.formaPagamento,
          i.status === 'pago' ? 'Pago' : 'Previsto',
          i.valorCentavos,
          i.rateado ? `Parte de ${formatarReais(i.valorTotalCentavos)}` : '',
        ]),
        [null, 'Total', '', '', '', r.totalCentavos, ''],
      ],
    };
    const porCategoria: Tabela = {
      titulo: `Gastos por categoria ${escopo.toUpperCase()}`,
      subtitulo: gastos.subtitulo,
      colunas: [
        { titulo: 'Categoria', tipo: 'texto' },
        { titulo: 'Valor', tipo: 'reais' },
        { titulo: 'Percentual', tipo: 'percentual' },
      ],
      linhas: r.porCategoria.map((c) => [c.categoria, c.valorCentavos, r.totalCentavos ? Math.round((c.valorCentavos / r.totalCentavos) * 10_000) : 0]),
    };
    const bytes = formato === 'csv' ? paraCsv(gastos) : formato === 'xlsx' ? await paraXlsx([gastos, porCategoria]) : await paraPdf(gastos, hoje);
    const nome = `gastos-${escopo}-${filtros.de}-a-${filtros.ate}.${formato}`;
    await executarComo(db(), acesso.usuarioId, (tx) =>
      tx.insert(auditoria).values({
        usuarioId: acesso.usuarioId,
        tabela: 'exportacao',
        registroId: 'explorar-gastos',
        acao: 'EXPORTAR',
        depois: { formato, arquivo: nome, linhas: r.itens.length, filtros },
      }),
    );
    return new Response(Buffer.from(bytes), {
      headers: { 'Content-Type': FORMATOS[formato], 'Content-Disposition': `attachment; filename="${nome}"`, 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    if (e instanceof AcessoNegado) return voltarComErro(req, 'Você não tem acesso ao Financeiro.');
    return voltarComErro(req, e instanceof Error ? e.message : 'Não foi possível exportar.');
  }
}
