/**
 * Tabela genérica → CSV, XLSX e PDF. Valores em reais chegam em centavos, percentuais em
 * pontos-base e datas em aaaa-mm-dd; cada formato mostra do jeito certo.
 */
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { formatarReais } from '@djboss/financeiro';

export type TipoColuna = 'texto' | 'data' | 'reais' | 'numero' | 'percentual';
export type Celula = string | number | null;

export interface Tabela {
  titulo: string;
  subtitulo?: string;
  colunas: { titulo: string; tipo: TipoColuna }[];
  linhas: Celula[][];
}

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const numeroBR = (n: number, casas: number) => n.toFixed(casas).replace('.', ',');

/** Célula como texto legível (PDF). */
function textoDaCelula(v: Celula, tipo: TipoColuna): string {
  if (v == null || v === '') return '';
  if (typeof v === 'string') return tipo === 'data' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? dataBR(v) : v;
  if (tipo === 'reais') return formatarReais(v);
  if (tipo === 'percentual') return `${numeroBR(v / 100, 1)}%`;
  return String(v);
}

// ---------------------------------------------------------------------------
// CSV: separador ";", vírgula decimal e BOM, para o Excel em português abrir direto.
// ---------------------------------------------------------------------------

function celulaCsv(v: Celula, tipo: TipoColuna): string {
  let t: string;
  if (v == null) t = '';
  else if (typeof v === 'number') t = tipo === 'reais' ? numeroBR(v / 100, 2) : tipo === 'percentual' ? numeroBR(v / 100, 2) : String(v);
  else t = tipo === 'data' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? dataBR(v) : v;
  return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function paraCsv(t: Tabela): Uint8Array {
  const linhas = [t.colunas.map((c) => celulaCsv(c.titulo, 'texto')), ...t.linhas.map((l) => l.map((v, i) => celulaCsv(v, t.colunas[i]!.tipo)))];
  return new TextEncoder().encode(`﻿${linhas.map((l) => l.join(';')).join('\r\n')}\r\n`);
}

// ---------------------------------------------------------------------------
// XLSX: valores como número e datas como data (dá para somar e filtrar no Excel).
// ---------------------------------------------------------------------------

const FORMATO: Partial<Record<TipoColuna, string>> = {
  reais: '"R$" #,##0.00;-"R$" #,##0.00',
  percentual: '0.0%',
  data: 'dd/mm/yyyy',
};

function valorXlsx(v: Celula, tipo: TipoColuna): ExcelJS.CellValue {
  if (v == null) return null;
  if (typeof v === 'number') return tipo === 'reais' ? Math.round(v) / 100 : tipo === 'percentual' ? v / 10_000 : v;
  if (tipo === 'data' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(Date.UTC(Number(v.slice(0, 4)), Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10))));
  return v;
}

const nomeDaAba = (t: string, usados: Set<string>) => {
  const base = t.replace(/[[\]:*?/\\]/g, ' ').slice(0, 28).trim() || 'Planilha';
  let nome = base;
  for (let i = 2; usados.has(nome); i++) nome = `${base} ${i}`;
  usados.add(nome);
  return nome;
};

export async function paraXlsx(tabelas: Tabela[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DJ Boss Sistema';
  const usados = new Set<string>();
  for (const t of tabelas) {
    const ws = wb.addWorksheet(nomeDaAba(t.titulo, usados), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = t.colunas.map((c, i) => ({
      header: c.titulo,
      key: String(i),
      width: Math.min(Math.max(c.titulo.length, ...t.linhas.map((l) => textoDaCelula(l[i] ?? null, c.tipo).length)) + 2, 50),
      style: FORMATO[c.tipo] ? { numFmt: FORMATO[c.tipo] } : {},
    }));
    ws.getRow(1).font = { bold: true };
    for (const l of t.linhas) ws.addRow(l.map((v, i) => valorXlsx(v, t.colunas[i]!.tipo)));
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------
// PDF: A4 deitado, cabeçalho repetido em cada página.
// ---------------------------------------------------------------------------

/** As fontes padrão do PDF só têm o alfabeto latino (WinAnsi): o resto vira "?". */
const PERMITIDOS = new Set('–—•‘’“”…€›'.split(''));
export const seguro = (t: string) => t.replace(/[\r\n]+/g, ' ').replace('−', '-').replace(/[^\x20-\x7e\xa0-\xff]/g, (ch) => (PERMITIDOS.has(ch) ? ch : '?'));

export function caber(texto: string, fonte: PDFFont, tamanho: number, largura: number): string {
  if (fonte.widthOfTextAtSize(texto, tamanho) <= largura) return texto;
  let t = texto;
  while (t.length > 1 && fonte.widthOfTextAtSize(`${t}…`, tamanho) > largura) t = t.slice(0, -1);
  return `${t}…`;
}

export async function paraPdf(t: Tabela, geradoEm: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(seguro(t.titulo));
  doc.setCreator('DJ Boss Sistema');
  doc.setProducer('DJ Boss Sistema');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const [L, A, M] = [842, 595, 36];
  const tam = 8;
  const alturaLinha = 13;
  const util = L - 2 * M;
  const cor = { texto: rgb(0.15, 0.13, 0.12), suave: rgb(0.42, 0.38, 0.34), faixa: rgb(0.95, 0.93, 0.9) };

  const textos = t.linhas.map((l) => l.map((v, i) => seguro(textoDaCelula(v, t.colunas[i]!.tipo))));
  const titulos = t.colunas.map((c) => seguro(c.titulo));
  // Largura natural de cada coluna (limitada), depois ajustada para caber na página.
  const naturais = t.colunas.map((_, i) =>
    Math.min(Math.max(negrito.widthOfTextAtSize(titulos[i]!, tam), ...textos.map((l) => normal.widthOfTextAtSize(l[i]!, tam))) + 8, util * 0.4),
  );
  const fator = util / naturais.reduce((s, w) => s + w, 0);
  const larguras = naturais.map((w) => w * Math.min(fator, 1.6));
  const direita = (i: number) => ['reais', 'numero', 'percentual'].includes(t.colunas[i]!.tipo);

  const paginas: ReturnType<typeof doc.addPage>[] = [];
  let pagina = doc.addPage([L, A]);
  paginas.push(pagina);
  let y = A - M;
  pagina.drawText(seguro(t.titulo), { x: M, y: y - 14, size: 14, font: negrito, color: cor.texto });
  y -= 22;
  if (t.subtitulo) {
    pagina.drawText(seguro(t.subtitulo), { x: M, y: y - 9, size: 9, font: normal, color: cor.suave });
    y -= 16;
  }

  const linha = (celulas: string[], fonte: PDFFont, fundo: boolean) => {
    if (fundo) pagina.drawRectangle({ x: M, y: y - alturaLinha + 3, width: util, height: alturaLinha, color: cor.faixa });
    let x = M;
    celulas.forEach((c, i) => {
      const w = larguras[i]!;
      const texto = caber(c, fonte, tam, w - 6);
      const tx = direita(i) ? x + w - 3 - fonte.widthOfTextAtSize(texto, tam) : x + 3;
      pagina.drawText(texto, { x: tx, y: y - 7, size: tam, font: fonte, color: cor.texto });
      x += w;
    });
    y -= alturaLinha;
  };
  const cabecalho = () => linha(titulos, negrito, true);

  cabecalho();
  if (!textos.length) linha(['Nenhum dado no período.', ...titulos.slice(1).map(() => '')], normal, false);
  for (const l of textos) {
    if (y < M + alturaLinha + 12) {
      pagina = doc.addPage([L, A]);
      paginas.push(pagina);
      y = A - M;
      cabecalho();
    }
    linha(l, normal, false);
  }
  paginas.forEach((p, i) => {
    const rodape = seguro(`DJ Boss Sistema · gerado em ${dataBR(geradoEm)} · página ${i + 1} de ${paginas.length}`);
    p.drawText(rodape, { x: M, y: M / 2, size: 7, font: normal, color: cor.suave });
  });
  return doc.save();
}
