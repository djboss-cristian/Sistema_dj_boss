/**
 * Extrato em CSV (ou planilha), para banco que não conecta nem exporta OFX.
 * Você escolhe as colunas de data, descrição e valor (ou entrada e saída separadas) e vê a prévia
 * antes de importar. A leitura do arquivo em si (csv/xlsx → tabela) fica no app web.
 */
import { inArray, and, eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import type { Db } from '@djboss/db';
import { transacaoBancaria } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import type { TransacaoExterna } from './importacao';

export interface MapaExtrato {
  data: number | null;
  descricao: number | null;
  /** Coluna única com sinal (negativo sai). */
  valor: number | null;
  /** Ou duas colunas: entrada (crédito) e saída (débito). */
  entrada: number | null;
  saida: number | null;
}

export const LIMITE_LINHAS_EXTRATO = 5000;

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** Adivinha as colunas pelo cabeçalho. */
export function sugerirColunasExtrato(cabecalho: string[]): MapaExtrato {
  const n = cabecalho.map(normalizar);
  const achar = (re: RegExp, menos?: RegExp) => {
    const i = n.findIndex((h) => re.test(h) && !(menos && menos.test(h)));
    return i >= 0 ? i : null;
  };
  const entrada = achar(/^(credito|entrada|entradas|creditos|receita)s?\b/);
  const saida = achar(/^(debito|saida|saidas|debitos|despesa)s?\b/);
  const separadas = entrada !== null && saida !== null;
  return {
    data: achar(/\bdata\b|^dt\b|lancamento$/, /saldo/),
    descricao: achar(/hist|descri|lancamento|detalhe|memo/, /data|saldo|valor/),
    valor: separadas ? null : achar(/^valor|quantia|montante/, /saldo/),
    entrada: separadas ? entrada : null,
    saida: separadas ? saida : null,
  };
}

function lerDataExtrato(t: string): string | null {
  const s = t.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  let a: number, mes: number, d: number;
  if (m) [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s))) {
    d = Number(m[1]);
    mes = Number(m[2]);
    a = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  } else return null;
  const dt = new Date(Date.UTC(a, mes - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/**
 * Valor com sinal em centavos. Aceita "1.234,56", "-12,90", "(45,10)", "12,90 D", "R$ 10,00 C" e "1234.56".
 * Vazio: null. Inválido: erro.
 */
export function lerValorExtrato(t: string): number | null {
  let s = t.replace(/R\$/i, '').replace(/\s/g, '');
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (/[dD]$/.test(s)) {
    negativo = true;
    s = s.slice(0, -1);
  } else if (/[cC]$/.test(s)) s = s.slice(0, -1);
  if (s.startsWith('-')) {
    negativo = !negativo;
    s = s.slice(1);
  } else if (s.startsWith('+')) s = s.slice(1);
  let inteiro: string;
  let decimal = '';
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) || /^\d+(,\d{1,2})?$/.test(s)) [inteiro, decimal = ''] = s.replace(/\./g, '').split(',') as [string, string?];
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s) || /^\d+\.\d{1,2}$/.test(s)) [inteiro, decimal = ''] = s.replace(/,/g, '').split('.') as [string, string?];
  else throw new Error(`valor inválido "${t.trim()}"`);
  const c = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
  if (!Number.isSafeInteger(c)) throw new Error(`valor inválido "${t.trim()}"`);
  return negativo ? -c : c;
}

export interface ErroExtrato {
  linha: number;
  motivo: string;
}

/**
 * Lê as linhas (a primeira é o cabeçalho). O identificador de cada movimento é estável:
 * data + descrição + valor + a ordem entre os iguais, então reler o arquivo não duplica,
 * e duas tarifas iguais no mesmo dia continuam sendo dois movimentos.
 */
export function lerExtratoCsv(tabela: string[][], mapa: MapaExtrato): { transacoes: TransacaoExterna[]; erros: ErroExtrato[] } {
  if (mapa.data === null) throw new Error('Escolha a coluna da data.');
  if (mapa.descricao === null) throw new Error('Escolha a coluna da descrição.');
  if (mapa.valor === null && (mapa.entrada === null || mapa.saida === null)) {
    throw new Error('Escolha a coluna do valor, ou as colunas de entrada e de saída.');
  }
  if (tabela.length - 1 > LIMITE_LINHAS_EXTRATO) throw new Error(`Arquivo com mais de ${LIMITE_LINHAS_EXTRATO} linhas. Exporte um período menor.`);
  const transacoes: TransacaoExterna[] = [];
  const erros: ErroExtrato[] = [];
  const vistos = new Map<string, number>();
  const cel = (l: string[], i: number | null) => (i === null ? '' : (l[i] ?? '').trim());

  tabela.slice(1).forEach((l, i) => {
    const linha = i + 2;
    if (!l.some((x) => x.trim())) return;
    const data = lerDataExtrato(cel(l, mapa.data));
    if (!data) return void erros.push({ linha, motivo: cel(l, mapa.data) ? `Data inválida: "${cel(l, mapa.data)}".` : 'Linha sem data.' });
    let valor: number | null;
    try {
      if (mapa.valor !== null) valor = lerValorExtrato(cel(l, mapa.valor));
      else {
        const e = lerValorExtrato(cel(l, mapa.entrada));
        const s = lerValorExtrato(cel(l, mapa.saida));
        valor = e !== null && e !== 0 ? Math.abs(e) : s !== null && s !== 0 ? -Math.abs(s) : null;
      }
    } catch (e) {
      return void erros.push({ linha, motivo: `Valor inválido${e instanceof Error ? `: ${e.message.replace(/^valor inválido /, '')}` : ''}.` });
    }
    if (!valor) return void erros.push({ linha, motivo: 'Linha sem valor.' });
    const descricao = cel(l, mapa.descricao).replace(/\s+/g, ' ') || '(sem descrição)';
    const base = `${data}|${normalizar(descricao)}|${valor}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    const idExterno = 'csv:' + createHash('sha256').update(`${base}|${n}`).digest('hex').slice(0, 40);
    transacoes.push({ idExterno, data, descricao: descricao.slice(0, 300), valorCentavos: valor });
  });
  return { transacoes, erros };
}

export interface PreviaExtrato {
  transacoes: (TransacaoExterna & { jaImportada: boolean })[];
  erros: ErroExtrato[];
  novas: number;
  repetidas: number;
}

/** Prévia: lê o extrato e marca o que já foi importado antes. Não grava nada. */
export async function previaExtratoCsv(db: Db, acesso: Acesso, tabela: string[][], mapa: MapaExtrato): Promise<PreviaExtrato> {
  exigir(acesso, 'financeiro', 'editar');
  const { transacoes, erros } = lerExtratoCsv(tabela, mapa);
  const ja = new Set<string>();
  const ids = transacoes.map((t) => t.idExterno);
  for (let i = 0; i < ids.length; i += 500) {
    const r = await db
      .select({ id: transacaoBancaria.idExterno })
      .from(transacaoBancaria)
      .where(and(eq(transacaoBancaria.provedor, 'csv'), inArray(transacaoBancaria.idExterno, ids.slice(i, i + 500))));
    r.forEach((x) => ja.add(x.id));
  }
  const lista = transacoes.map((t) => ({ ...t, jaImportada: ja.has(t.idExterno) }));
  const repetidas = lista.filter((t) => t.jaImportada).length;
  return { transacoes: lista, erros, novas: lista.length - repetidas, repetidas };
}
