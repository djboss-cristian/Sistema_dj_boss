/**
 * Comprovantes em PDF (1 página) do vale/adiantamento e do reembolso de funcionário.
 * Servem para o funcionário assinar/guardar: mostram o que foi entregue, o que foi gasto
 * e o que sobrou ou completou. Valores sempre em centavos.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { vivo, type Db } from '@djboss/db';
import { adiantamento, lancamento, pessoa } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import { lerConfiguracao } from './configuracao';
import { hojeEmSaoPaulo } from './regras';

const reais = (c: number) => `R$ ${(c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/** pdf-lib com fonte padrão só desenha latin-1: troca o que não couber. */
const seguro = (t: string) => t.replace(/[\r\n]+/g, ' ').replaceAll('−', '-').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');

interface LinhaComprovante {
  rotulo: string;
  valor: string;
  detalhe?: string;
}

/** Monta o PDF com título, cabeçalho e linhas de valores. */
async function gerarPdf(d: {
  titulo: string;
  emitente: string;
  documento: string | null;
  beneficiario: string;
  data: string;
  linhas: LinhaComprovante[];
  total: { rotulo: string; valorCentavos: number };
  observacao?: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(d.titulo);
  doc.setCreator('DJ Boss Sistema');
  doc.setProducer('DJ Boss Sistema');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const [L, A, M] = [595, 842, 56];
  const pagina = doc.addPage([L, A]);
  const texto = rgb(0.15, 0.13, 0.12);
  const suave = rgb(0.42, 0.38, 0.34);
  const util = L - 2 * M;
  let y = A - M;
  const linha = (t: string, tam: number, fonte: PDFFont, cor = texto) => {
    pagina.drawText(seguro(t), { x: M, y: y - tam, size: tam, font: fonte, color: cor });
    y -= tam + 7;
  };

  linha(d.emitente, 14, negrito);
  if (d.documento) linha(`CNPJ/CPF ${d.documento}`, 10, normal, suave);
  y -= 14;
  linha(d.titulo.toUpperCase(), 18, negrito);
  linha(`Beneficiário: ${d.beneficiario}`, 11, normal);
  linha(`Data: ${dataBR(d.data)}`, 11, normal, suave);
  y -= 14;

  for (const l of d.linhas) {
    const v = seguro(l.valor);
    const larguraValor = normal.widthOfTextAtSize(v, 11);
    pagina.drawText(seguro(l.rotulo), { x: M, y: y - 11, size: 11, font: normal, color: texto });
    pagina.drawText(v, { x: L - M - larguraValor, y: y - 11, size: 11, font: normal, color: texto });
    y -= 18;
    if (l.detalhe) {
      pagina.drawText(seguro(l.detalhe), { x: M + 12, y: y - 9, size: 9, font: normal, color: suave });
      y -= 14;
    }
  }

  y -= 6;
  pagina.drawLine({ start: { x: M, y }, end: { x: L - M, y }, thickness: 0.8, color: texto });
  y -= 8;
  const total = seguro(`${d.total.rotulo}: ${reais(d.total.valorCentavos)}`);
  pagina.drawText(total, { x: L - M - negrito.widthOfTextAtSize(total, 13), y: y - 13, size: 13, font: negrito, color: texto });
  y -= 32;

  if (d.observacao) {
    const palavras = seguro(d.observacao).split(' ');
    let atual = '';
    for (const p of palavras) {
      const tentativa = atual ? `${atual} ${p}` : p;
      if (normal.widthOfTextAtSize(tentativa, 10) > util) {
        pagina.drawText(atual, { x: M, y: y - 10, size: 10, font: normal, color: suave });
        y -= 14;
        atual = p;
      } else atual = tentativa;
    }
    if (atual) {
      pagina.drawText(atual, { x: M, y: y - 10, size: 10, font: normal, color: suave });
      y -= 14;
    }
  }

  y -= 70;
  pagina.drawLine({ start: { x: M, y }, end: { x: M + 240, y }, thickness: 0.8, color: texto });
  pagina.drawText(seguro('Assinatura do recebedor'), { x: M, y: y - 12, size: 9, font: normal, color: suave });

  const rodape = seguro(`DJ Boss Sistema · gerado em ${dataBR(hojeEmSaoPaulo())}`);
  pagina.drawText(rodape, { x: M, y: 30, size: 8, font: normal, color: suave });
  return doc.save();
}

async function emitente(db: Db): Promise<{ nome: string; documento: string | null }> {
  const cnpj = (await lerConfiguracao(db, 'cnpj').catch(() => null)) as string | null;
  const endereco = (await lerConfiguracao(db, 'endereco_empresa').catch(() => null)) as string | null;
  return { nome: ['DJ Boss', endereco].filter(Boolean).join(' · '), documento: cnpj };
}

/**
 * Comprovante do vale/adiantamento: entregue, gastos (um a um) e saldo a devolver/completar.
 * Só com Financeiro (ver).
 */
export async function comprovanteDoVale(db: Db, acesso: Acesso, adiantamentoId: string): Promise<Uint8Array> {
  exigir(acesso, 'financeiro', 'ver');
  const [a] = await db
    .select({ a: adiantamento, nome: pessoa.nomeCompleto })
    .from(adiantamento)
    .innerJoin(pessoa, eq(pessoa.id, adiantamento.pessoaId))
    .where(and(eq(adiantamento.id, adiantamentoId), vivo(adiantamento)));
  if (!a) throw new Error('Vale não encontrado.');
  const gastos = await db
    .select({ id: lancamento.id, descricao: lancamento.descricao, valorCentavos: lancamento.valorCentavos, vencimento: lancamento.vencimento })
    .from(lancamento)
    .where(and(eq(lancamento.adiantamentoId, adiantamentoId), vivo(lancamento)));

  const gastoCentavos = gastos.reduce((s, g) => s + (g.valorCentavos ?? 0), 0);
  const saldo = a.a.valorCentavos - gastoCentavos;
  const linhas: LinhaComprovante[] = [{ rotulo: 'Valor entregue', valor: reais(a.a.valorCentavos) }];
  for (const g of gastos) linhas.push({ rotulo: `Gasto: ${g.descricao}`, valor: reais(g.valorCentavos ?? 0), detalhe: dataBR(g.vencimento) });
  linhas.push({ rotulo: 'Total de gastos', valor: reais(gastoCentavos) });
  if (a.a.acertadoEm) linhas.push({ rotulo: 'Acertado em', valor: dataBR(a.a.acertoData ?? a.a.data) });
  const e = await emitente(db);
  return gerarPdf({
    titulo: saldo > 0 ? 'Comprovante de vale (saldo a devolver)' : saldo < 0 ? 'Comprovante de vale (saldo a completar)' : 'Comprovante de vale',
    emitente: e.nome,
    documento: e.documento,
    beneficiario: a.nome,
    data: a.a.data,
    linhas,
    total: { rotulo: saldo >= 0 ? 'Saldo a devolver' : 'Saldo a completar', valorCentavos: Math.abs(saldo) },
    observacao: a.a.descricao,
  });
}

/** Comprovante do reembolso: as despesas pagas do bolso, uma a uma, e o total pago. */
export async function comprovanteDoReembolso(
  db: Db,
  acesso: Acesso,
  d: { pessoaId: string; lancamentoIds: string[]; dataPagamento: string },
): Promise<Uint8Array> {
  exigir(acesso, 'financeiro', 'ver');
  const ids = [...new Set(d.lancamentoIds)];
  if (!ids.length) throw new Error('Escolha as despesas do reembolso.');
  const [p] = await db.select({ nome: pessoa.nomeCompleto }).from(pessoa).where(eq(pessoa.id, d.pessoaId));
  if (!p) throw new Error('Pessoa não encontrada.');
  const ls = await db
    .select({ descricao: lancamento.descricao, valorCentavos: lancamento.valorCentavos, vencimento: lancamento.vencimento })
    .from(lancamento)
    .where(and(inArray(lancamento.id, ids), eq(lancamento.pagoPorPessoaId, d.pessoaId), vivo(lancamento)));
  if (ls.length !== ids.length) throw new Error('Alguma despesa não é desta pessoa.');
  const total = ls.reduce((s, l) => s + (l.valorCentavos ?? 0), 0);
  const e = await emitente(db);
  return gerarPdf({
    titulo: 'Comprovante de reembolso',
    emitente: e.nome,
    documento: e.documento,
    beneficiario: p.nome,
    data: d.dataPagamento,
    linhas: ls.map((l) => ({ rotulo: l.descricao, valor: reais(l.valorCentavos ?? 0), detalhe: `Despesa de ${dataBR(l.vencimento)}` })),
    total: { rotulo: 'Total reembolsado', valorCentavos: total },
    observacao: 'Reembolso de despesas pagas do próprio bolso e ainda não reembolsadas.',
  });
}
