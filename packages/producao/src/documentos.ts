/**
 * Documentos da ficha:
 * - PDF da versão do grupo: gerado só a partir de FichaGrupo (que não tem cachê nem valores).
 * - .docx editável: versão interna; leva o cachê só se a ficha veio com ele (quem tem Financeiro).
 */
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { AlignmentType, Document, ExternalHyperlink, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from 'docx';
import { dataHora } from '@djboss/core';
import { formatarReais } from '@djboss/financeiro';
import type { FichaCompleta, FichaGrupo } from './ficha';
import { LOGO_ALTURA, LOGO_LARGURA, LOGO_PNG_BASE64 } from './logo';
import { dataBR, formatarTelefone, linkSite, linkWaze, linkWhatsApp, NOMES_STATUS_CAMPO } from './regras';

type CampoDoc = FichaGrupo['secoes'][number]['campos'][number];

/** Valor como aparece no documento (opção pelo nome, data DD/MM/AAAA, telefone com máscara). */
function valorExibido(c: CampoDoc): string | null {
  if (!c.valor) return null;
  if (c.tipo === 'escolha') return c.opcoes?.find((o) => o.valor === c.valor)?.texto ?? c.valor;
  if (c.tipo === 'data') return dataBR(c.valor);
  if (c.tipo === 'telefone') return formatarTelefone(c.valor);
  return c.valor;
}

function linkDoCampo(c: CampoDoc): { texto: string; url: string } | null {
  if (!c.valor) return null;
  if (c.tipo === 'endereco') return { texto: 'Abrir no Waze', url: linkWaze(c.valor) };
  if (c.tipo === 'telefone') return { texto: 'WhatsApp', url: linkWhatsApp(c.valor) };
  if (c.tipo === 'site') return { texto: 'Abrir site', url: linkSite(c.valor) };
  return null;
}

const horarioDoShow = (s: FichaGrupo['show']) => (s.inicio ? `${s.inicio}${s.fim ? `–${s.fim}` : ''}` : null);

// ---------------------------------------------------------------------------
// PDF (versão do grupo)
// ---------------------------------------------------------------------------

/** As fontes padrão do PDF só têm o alfabeto latino (WinAnsi): o resto vira "?". */
const PERMITIDOS = new Set('–—•‘’“”…€'.split(''));
const seguro = (t: string) =>
  t.replace(/\r/g, '').replace(/[^\n\x20-\x7e\xa0-\xff]/g, (ch) => (PERMITIDOS.has(ch) ? ch : '?'));

const COR = {
  texto: rgb(0.17, 0.13, 0.1),
  suave: rgb(0.42, 0.37, 0.32),
  terra: rgb(0.45, 0.27, 0.15),
  verde: rgb(0.2, 0.42, 0.25),
  amarelo: rgb(0.62, 0.45, 0.05),
  linha: rgb(0.85, 0.8, 0.74),
  faixa: rgb(0.96, 0.93, 0.89),
};

class Pagina {
  private doc: PDFDocument;
  private fontes: { normal: PDFFont; negrito: PDFFont };
  page!: PDFPage;
  y = 0;
  readonly margem = 42;
  readonly largura = 595.28;
  readonly altura = 841.89;
  paginas: PDFPage[] = [];

  constructor(doc: PDFDocument, fontes: { normal: PDFFont; negrito: PDFFont }) {
    this.doc = doc;
    this.fontes = fontes;
    this.nova();
  }

  nova() {
    this.page = this.doc.addPage([this.largura, this.altura]);
    this.paginas.push(this.page);
    this.y = this.altura - this.margem;
  }

  garantir(altura: number) {
    if (this.y - altura < this.margem + 24) this.nova();
  }

  /** Quebra o texto em linhas que cabem na largura. */
  linhas(texto: string, tamanho: number, negrito = false, largura = this.largura - 2 * this.margem): string[] {
    const fonte = negrito ? this.fontes.negrito : this.fontes.normal;
    const saida: string[] = [];
    for (const paragrafo of seguro(texto).split('\n')) {
      let atual = '';
      for (const palavra of paragrafo.split(/\s+/)) {
        const tentativa = atual ? `${atual} ${palavra}` : palavra;
        if (fonte.widthOfTextAtSize(tentativa, tamanho) <= largura) atual = tentativa;
        else {
          if (atual) saida.push(atual);
          atual = palavra;
        }
      }
      saida.push(atual);
    }
    return saida;
  }

  escrever(texto: string, o: { tamanho?: number; negrito?: boolean; cor?: ReturnType<typeof rgb>; x?: number; largura?: number; espaco?: number } = {}) {
    const tamanho = o.tamanho ?? 10;
    const x = o.x ?? this.margem;
    const altura = tamanho * 1.35;
    for (const l of this.linhas(texto, tamanho, o.negrito, o.largura ?? this.largura - this.margem - x)) {
      this.garantir(altura);
      this.page.drawText(l, { x, y: this.y - tamanho, size: tamanho, font: o.negrito ? this.fontes.negrito : this.fontes.normal, color: o.cor ?? COR.texto });
      this.y -= altura;
    }
    this.y -= o.espaco ?? 0;
  }

  /** Texto clicável (botão de WhatsApp, Waze ou site) na linha atual. */
  link(texto: string, url: string, x: number) {
    const tamanho = 9;
    const t = seguro(texto);
    const w = this.fontes.negrito.widthOfTextAtSize(t, tamanho);
    // 3 pt abaixo da linha anterior, para a moldura não cortar o texto de cima.
    const yBase = this.y - tamanho - 3;
    this.page.drawRectangle({ x: x - 3, y: yBase - 3, width: w + 6, height: tamanho + 5, borderColor: COR.verde, borderWidth: 0.8, color: rgb(1, 1, 1) });
    this.page.drawText(t, { x, y: yBase, size: tamanho, font: this.fontes.negrito, color: COR.verde });
    const anot = this.doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [x - 3, yBase - 3, x + w + 3, yBase + tamanho + 2],
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
    });
    this.page.node.addAnnot(this.doc.context.register(anot));
    // URL também como texto pequeno, para quem imprime.
    this.page.drawText(seguro(url), { x: x + w + 10, y: yBase, size: 6.5, font: this.fontes.normal, color: COR.suave });
  }

  largura_(texto: string, tamanho: number, negrito = false) {
    return (negrito ? this.fontes.negrito : this.fontes.normal).widthOfTextAtSize(seguro(texto), tamanho);
  }

  regua() {
    this.page.drawLine({ start: { x: this.margem, y: this.y }, end: { x: this.largura - this.margem, y: this.y }, thickness: 0.6, color: COR.linha });
    this.y -= 8;
  }
}

export async function gerarPdfGrupo(f: FichaGrupo): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(seguro(`Ficha de produção: ${f.show.nome}`));
  doc.setAuthor(seguro(f.nomeExibicao));
  doc.setCreator('DJ Boss Sistema');
  doc.setProducer('DJ Boss Sistema');
  const fontes = { normal: await doc.embedFont(StandardFonts.Helvetica), negrito: await doc.embedFont(StandardFonts.HelveticaBold) };
  const p = new Pagina(doc, fontes);

  // Cabeçalho: logo do DJ Boss (sem logo de agência), show, data e cidade.
  p.page.drawRectangle({ x: 0, y: p.altura - 118, width: p.largura, height: 118, color: COR.faixa });
  const logo = await doc.embedPng(Buffer.from(LOGO_PNG_BASE64, 'base64'));
  const alturaLogo = 30;
  p.page.drawImage(logo, { x: p.margem, y: p.altura - 26 - alturaLogo, width: (alturaLogo * LOGO_LARGURA) / LOGO_ALTURA, height: alturaLogo });
  p.y = p.altura - 26 - alturaLogo - 8;
  p.escrever(f.show.nome, { tamanho: 15, negrito: true, espaco: 1 });
  const linhaShow = [dataBR(f.show.data), horarioDoShow(f.show), `${f.show.cidade}${f.show.uf ? `/${f.show.uf}` : ''}`, f.show.local]
    .filter(Boolean)
    .join('  •  ');
  p.escrever(linhaShow, { tamanho: 10.5, cor: COR.suave });
  p.y = p.altura - 132;
  if (f.pendentes > 0) {
    p.escrever(`${f.pendentes} ${f.pendentes === 1 ? 'item' : 'itens'} a confirmar`, { tamanho: 10, negrito: true, cor: COR.amarelo, espaco: 4 });
  }

  for (const s of f.secoes) {
    const campos = s.campos.filter((c) => c.status !== 'nao_se_aplica');
    const temConteudo = campos.length || s.contatos.length || s.observacoes || s.anexos.length;
    if (!temConteudo) continue;
    p.garantir(60);
    p.y -= 6;
    p.escrever(s.titulo, { tamanho: 12.5, negrito: true, cor: COR.terra, espaco: 1 });
    if (s.responsavelNome) p.escrever(`Responsável: ${s.responsavelNome}`, { tamanho: 8.5, cor: COR.suave });
    p.regua();

    for (const c of campos) {
      const valor = valorExibido(c);
      const rotulo = `${c.rotulo}:`;
      const xValor = p.margem + 130;
      p.garantir(16);
      const yLinha = p.y;
      p.escrever(rotulo, { tamanho: 9.5, negrito: true, cor: COR.suave, largura: 125 });
      const fimRotulo = p.y;
      p.y = yLinha;
      if (c.status === 'pendente' && !valor) p.escrever('a confirmar', { tamanho: 9.5, cor: COR.amarelo, x: xValor });
      else p.escrever(`${valor ?? ''}${c.status === 'pendente' ? '  (a confirmar)' : ''}`, { tamanho: 9.5, x: xValor, cor: c.status === 'pendente' ? COR.amarelo : COR.texto });
      const l = linkDoCampo(c);
      if (l) {
        p.garantir(19);
        p.link(l.texto, l.url, xValor);
        p.y -= 18;
      }
      p.y = Math.min(p.y, fimRotulo) - 2;
    }

    for (const ct of s.contatos) {
      p.garantir(30);
      p.escrever(`${ct.funcao}: ${ct.nome}${ct.status === 'pendente' ? '  (a confirmar)' : ''}`, { tamanho: 9.5, negrito: true });
      if (ct.telefone) {
        p.escrever(formatarTelefone(ct.telefone), { tamanho: 9.5, x: p.margem + 12 });
        p.garantir(19);
        p.link('WhatsApp', linkWhatsApp(ct.telefone), p.margem + 12);
        p.y -= 19;
      }
    }

    if (s.anexos.length) p.escrever(`Anexos no sistema: ${s.anexos.map((a) => a.nomeArquivo).join(', ')}`, { tamanho: 8.5, cor: COR.suave });
    if (s.observacoes) {
      p.y -= 2;
      p.escrever(s.observacoes, { tamanho: 9.5 });
    }
  }

  // Rodapé de cada página.
  const total = p.paginas.length;
  p.paginas.forEach((pg, i) => {
    const t = seguro(`${f.nomeExibicao}. Versão do grupo, sem valores. Atualizada em ${dataHora(f.alteradoEm)}. Página ${i + 1} de ${total}.`);
    pg.drawText(t, { x: p.margem, y: 22, size: 7.5, font: fontes.normal, color: COR.suave });
  });
  doc.catalog.set(PDFName.of('Lang'), PDFString.of('pt-BR'));
  return doc.save();
}

// ---------------------------------------------------------------------------
// .docx (editável)
// ---------------------------------------------------------------------------

export async function gerarDocx(f: FichaCompleta): Promise<Uint8Array> {
  const p = (texto: string, o: { negrito?: boolean; cor?: string; tamanho?: number } = {}) =>
    new Paragraph({ children: [new TextRun({ text: texto, bold: o.negrito, color: o.cor, size: o.tamanho })] });
  const comLink = (antes: string, l: { texto: string; url: string } | null) =>
    new Paragraph({
      children: [
        new TextRun(antes),
        ...(l ? [new TextRun('  '), new ExternalHyperlink({ link: l.url, children: [new TextRun({ text: l.texto, style: 'Hyperlink' })] })] : []),
      ],
    });

  const corpo: Paragraph[] = [
    new Paragraph({
      children: [
        new ImageRun({
          type: 'png',
          data: Buffer.from(LOGO_PNG_BASE64, 'base64'),
          transformation: { width: Math.round((40 * LOGO_LARGURA) / LOGO_ALTURA), height: 40 },
          altText: { name: 'Logo', title: f.nomeExibicao, description: `Logo ${f.nomeExibicao}` },
        }),
      ],
    }),
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(f.show.nome)] }),
    p([dataBR(f.show.data), horarioDoShow(f.show), `${f.show.cidade}${f.show.uf ? `/${f.show.uf}` : ''}`, f.show.local].filter(Boolean).join('  •  ')),
  ];
  if (f.cacheCentavos != null) corpo.push(p(`Cachê: ${formatarReais(f.cacheCentavos)} (versão interna, não enviar ao grupo)`, { negrito: true, cor: '7A4A1E' }));
  if (f.pendentes > 0) corpo.push(p(`${f.pendentes} ${f.pendentes === 1 ? 'item' : 'itens'} a confirmar`, { negrito: true, cor: '9E7300' }));

  for (const s of f.secoes) {
    corpo.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(s.titulo)] }));
    if (s.responsavelNome) corpo.push(p(`Responsável: ${s.responsavelNome}`, { cor: '6B5E52' }));
    for (const c of s.campos) {
      const valor = c.status === 'nao_se_aplica' ? NOMES_STATUS_CAMPO.nao_se_aplica : (valorExibido(c) ?? '');
      const marca = c.status === 'pendente' ? ' (a confirmar)' : '';
      corpo.push(comLink(`${c.rotulo}: ${valor}${marca}`, c.status === 'nao_se_aplica' ? null : linkDoCampo(c)));
    }
    for (const ct of s.contatos) {
      const tel = ct.telefone ? `  ${formatarTelefone(ct.telefone)}` : '';
      corpo.push(comLink(`${ct.funcao}: ${ct.nome}${tel}${ct.status === 'pendente' ? ' (a confirmar)' : ''}`, ct.telefone ? { texto: 'WhatsApp', url: linkWhatsApp(ct.telefone) } : null));
    }
    if (s.checklist.length) {
      corpo.push(p('Checklist', { negrito: true }));
      for (const i of s.checklist) corpo.push(p(`${i.feito ? '[x]' : '[ ]'} ${i.texto}${i.feito && i.feitoPorNome ? ` (${i.feitoPorNome})` : ''}`));
    }
    if (s.anexos.length) corpo.push(p(`Anexos: ${s.anexos.map((a) => a.nomeArquivo).join(', ')}`, { cor: '6B5E52' }));
    if (s.observacoes) corpo.push(p(s.observacoes));
  }
  corpo.push(
    new Paragraph({
      alignment: AlignmentType.LEFT,
      children: [new TextRun({ text: `Última alteração: ${dataHora(f.alteradoEm)}, por ${f.alteradoPorNome}.`, size: 16, color: '6B5E52' })],
    }),
  );

  const doc = new Document({
    creator: 'DJ Boss Sistema',
    title: `Ficha de produção: ${f.show.nome}`,
    styles: { default: { document: { run: { font: 'Calibri', size: 21 } } } },
    sections: [{ children: corpo }],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}
