/** Lê a planilha enviada para importação (.csv ou .xlsx) como tabela de textos. */
import { readSheet } from 'read-excel-file/node';
import { lerCsv } from './regras';

const ERRO_LEITURA = 'Não foi possível ler a planilha. Salve de novo como .xlsx ou .csv e tente outra vez.';

/** UTF-8; se não for válido, Windows-1252 (CSV salvo pelo Excel em português). */
function decodificar(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function celula(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return Number.isInteger(v) ? v.toFixed(0) : String(v);
  return String(v).trim();
}

export async function lerPlanilha(nome: string, bytes: Uint8Array): Promise<string[][]> {
  const ext = nome.toLowerCase().split('.').pop();
  if (ext === 'csv') return lerCsv(decodificar(bytes));
  if (ext !== 'xlsx') throw new Error('Envie a planilha em .xlsx ou .csv.');
  let dados: unknown[][];
  try {
    dados = await readSheet(Buffer.from(bytes));
  } catch {
    throw new Error(ERRO_LEITURA);
  }
  return dados.map((l) => l.map(celula)).filter((l) => l.some((c) => c));
}
