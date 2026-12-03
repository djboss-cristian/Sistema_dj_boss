/**
 * PDF da proposta externa. Recebe só a PropostaExterna (cachê, data, cidade, o que está incluído):
 * custos, margem, comissão, rateio e marcador não chegam aqui.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { formatarReais } from '@djboss/financeiro';
import type { PropostaExterna } from './regras';

/** As fontes padrão do PDF só têm o alfabeto latino (WinAnsi): o resto vira "?". */
const PERMITIDOS = new Set('–—•‘’“”…€'.split(''));
const seguro = (t: string) => t.replace(/\r/g, '').replace(/[^\n\x20-\x7e\xa0-\xff]/g, (ch) => (PERMITIDOS.has(ch) ? ch : '?'));

const COR = { texto: rgb(0.17, 0.13, 0.1), suave: rgb(0.42, 0.37, 0.32), terra: rgb(0.45, 0.27, 0.15), faixa: rgb(0.96, 0.93, 0.89) };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dataPorExtenso = (d: string) => `${Number(d.slice(8, 10))} de ${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`;

function quebrar(texto: string, fonte: PDFFont, tamanho: number, largura: number): string[] {
  const linhas: string[] = [];
  for (const paragrafo of seguro(texto).split('\n')) {
    let atual = '';
    for (const palavra of paragrafo.split(/\s+/)) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(tentativa, tamanho) <= largura) atual = tentativa;
      else {
        if (atual) linhas.push(atual);
        atual = palavra;
      }
    }
    linhas.push(atual);
  }
  return linhas;
}

export async function gerarPdfProposta(p: PropostaExterna, emitidaEm: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(seguro(`Proposta: ${p.titulo}`));
  doc.setAuthor(seguro(p.nomeExibicao));
  doc.setCreator('DJ Boss Sistema');
  doc.setProducer('DJ Boss Sistema');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const L = 595.28;
  const A = 841.89;
  const m = 56;
  let page = doc.addPage([L, A]);
  let y = A - m;

  const escrever = (t: string, o: { tamanho?: number; bold?: boolean; cor?: ReturnType<typeof rgb>; x?: number; espaco?: number } = {}) => {
    const tamanho = o.tamanho ?? 11;
    const fonte = o.bold ? negrito : normal;
    const x = o.x ?? m;
    for (const l of quebrar(t, fonte, tamanho, L - m - x)) {
      if (y - tamanho * 1.4 < m) {
        page = doc.addPage([L, A]);
        y = A - m;
      }
      page.drawText(l, { x, y: y - tamanho, size: tamanho, font: fonte, color: o.cor ?? COR.texto });
      y -= tamanho * 1.4;
    }
    y -= o.espaco ?? 0;
  };

  page.drawRectangle({ x: 0, y: A - 150, width: L, height: 150, color: COR.faixa });
  escrever(p.nomeExibicao, { tamanho: 13, bold: true, cor: COR.terra, espaco: 10 });
  escrever('Proposta de show', { tamanho: 22, bold: true, espaco: 2 });
  escrever(p.titulo, { tamanho: 12, cor: COR.suave });
  y = A - 180;

  if (p.contratante) escrever(`Para: ${p.contratante}`, { tamanho: 11, espaco: 4 });
  escrever(`Data do show: ${dataPorExtenso(p.data)}`, { tamanho: 11, espaco: 2 });
  escrever(`Cidade: ${p.cidade}`, { tamanho: 11, espaco: 18 });

  escrever('Cachê', { tamanho: 11, bold: true, cor: COR.suave });
  escrever(formatarReais(p.cacheCentavos), { tamanho: 26, bold: true, espaco: 18 });

  if (p.incluso.length) {
    escrever('O que está incluído', { tamanho: 11, bold: true, cor: COR.suave, espaco: 4 });
    for (const item of p.incluso) escrever(`•  ${item}`, { tamanho: 11, x: m + 6, espaco: 2 });
    y -= 14;
  }

  escrever(`Proposta emitida em ${dataPorExtenso(emitidaEm)}. Valores e data sujeitos à confirmação da agenda.`, { tamanho: 9, cor: COR.suave });
  return doc.save();
}
