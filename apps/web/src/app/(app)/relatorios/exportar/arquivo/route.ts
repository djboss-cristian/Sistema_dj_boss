import { NextResponse } from 'next/server';
import { AcessoNegado, ehAdministrador, podeVerRelatorioFinanceiro, tem } from '@djboss/core';
import { exportar, type FiltrosExportacao, type FormatoExportacao, type RelatorioExportavel } from '@djboss/relatorios';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { confirmarCodigo2FA, obterAcesso } from '@/lib/sessao';

/**
 * Baixa um relatório exportado (CSV, XLSX ou PDF). Toda exportação fica na auditoria.
 * GET: relatórios comuns (links e formulários da tela Exportar).
 * POST: "exportar tudo", que pede de novo o código do app autenticador.
 */
const dataOuNada = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

function voltarComErro(req: Request, erro: string) {
  const url = new URL('/relatorios/exportar', req.url);
  url.searchParams.set('erro', erro);
  return NextResponse.redirect(url, 303);
}

async function baixar(req: Request, campos: { get(nome: string): string | null }, codigoConfirmado: boolean) {
  const acesso = await obterAcesso();
  const relatorio = (campos.get('relatorio') ?? '') as RelatorioExportavel;
  // Financeiros (contador, DRE, mês a mês, dívidas) pedem Relatórios financeiros + Financeiro (exportar() confere de novo).
  // Os demais (shows, carteira, exportar tudo) são comerciais: pedem Relatórios comerciais.
  const financeiro = (['contador', 'dre', 'mes-a-mes', 'dividas'] as string[]).includes(relatorio);
  if (financeiro ? !podeVerRelatorioFinanceiro(acesso) : !tem(acesso, 'relatorios', 'ver')) {
    return voltarComErro(req, 'Você não tem acesso a esse relatório.');
  }
  const formato = (campos.get('formato') ?? '') as FormatoExportacao;
  const escopoPedido = campos.get('escopo');
  const filtros: FiltrosExportacao = {
    escopo: escopoPedido === 'pj' || escopoPedido === 'pf' ? escopoPedido : await escopoAtual(),
    de: dataOuNada(campos.get('de')),
    ate: dataOuNada(campos.get('ate')),
  };
  try {
    const arquivo = await exportar(db(), acesso, { relatorio, formato, filtros, codigoConfirmado });
    return new Response(Buffer.from(arquivo.bytes), {
      headers: {
        'Content-Type': arquivo.tipoMime,
        'Content-Disposition': `attachment; filename="${arquivo.nome}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    if (e instanceof AcessoNegado) return voltarComErro(req, 'Você não tem acesso a esse relatório.');
    return voltarComErro(req, e instanceof Error ? e.message : 'Não foi possível exportar.');
  }
}

export async function GET(req: Request) {
  return baixar(req, new URL(req.url).searchParams, false);
}

export async function POST(req: Request) {
  const acesso = await obterAcesso();
  if (!ehAdministrador(acesso)) return voltarComErro(req, 'Só o administrador exporta tudo.');
  const form = await req.formData();
  const campos = { get: (n: string) => (typeof form.get(n) === 'string' ? (form.get(n) as string) : null) };
  try {
    await confirmarCodigo2FA(campos.get('codigo') ?? '');
  } catch (e) {
    return voltarComErro(req, e instanceof Error ? e.message : 'Código não confirmado.');
  }
  return baixar(req, campos, true);
}
