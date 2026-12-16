/**
 * Recibo do cachê: dados (só com Financeiro) e PDF de 1 página.
 * O valor é a soma das receitas pagas do show; sem valor recebido, não há recibo.
 */
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { vivo, type Db } from '@djboss/db';
import { cliente, evento, lancamento } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import { hojeEmSaoPaulo, lerConfiguracao } from '@djboss/financeiro';
import { reciboDoShow } from '@djboss/db/schema';

export class PedidoInvalido extends Error {}
/** Show inexistente ou na lixeira. */
export class ShowNaoEncontrado extends PedidoInvalido {}

const UNIDADES = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

/** 1 a 999 por extenso. */
function ate999(n: number): string {
  if (n === 100) return 'cem';
  const partes: string[] = [];
  if (n >= 100) partes.push(CENTENAS[Math.floor(n / 100)]!);
  const r = n % 100;
  if (r > 0) partes.push(r < 20 ? UNIDADES[r]! : DEZENAS[Math.floor(r / 10)]! + (r % 10 ? ` e ${UNIDADES[r % 10]}` : ''));
  return partes.join(' e ');
}

/** Inteiro positivo por extenso (até bilhões). */
function inteiro(n: number): string {
  if (n === 0) return 'zero';
  const escalas: { valor: number; singular: string; plural: string }[] = [
    { valor: 1e9, singular: 'um bilhão', plural: 'bilhões' },
    { valor: 1e6, singular: 'um milhão', plural: 'milhões' },
    { valor: 1e3, singular: 'mil', plural: 'mil' },
  ];
  const partes: { texto: string; q: number }[] = [];
  let resto = n;
  for (const e of escalas) {
    const q = Math.floor(resto / e.valor);
    resto %= e.valor;
    if (q > 0) partes.push({ texto: q === 1 ? e.singular : `${inteiro(q)} ${e.plural}`, q });
  }
  if (resto > 0) partes.push({ texto: ate999(resto), q: resto });
  // "e" antes da última parte quando ela é menor que 100 ou redonda em centenas ("dois mil e quinhentos").
  return partes.reduce((acc, p, i) => {
    if (i === 0) return p.texto;
    const ultima = i === partes.length - 1;
    const liga = ultima && (p.q < 100 || p.q % 100 === 0);
    return `${acc}${liga ? ' e ' : ' '}${p.texto}`;
  }, '');
}

/** Valor em centavos por extenso: "mil duzentos e trinta e quatro reais e cinquenta e seis centavos". */
export function valorPorExtenso(centavos: number): string {
  const reais = Math.floor(centavos / 100);
  const cents = centavos % 100;
  const partes: string[] = [];
  if (reais > 0 || cents === 0) {
    const redondoEmMilhoes = reais > 0 && reais % 1_000_000 === 0;
    partes.push(`${inteiro(reais)}${redondoEmMilhoes ? ' de' : ''} ${reais === 1 ? 'real' : 'reais'}`);
  }
  if (cents > 0) partes.push(`${inteiro(cents)} ${cents === 1 ? 'centavo' : 'centavos'}`);
  return partes.join(' e ');
}

export interface DadosDoRecibo {
  emitente: { nome: string; cnpj: string | null; endereco: string | null };
  contratante: string;
  show: { nome: string; data: string; cidade: string };
  recebidoCentavos: number;
  recebidoEm: string;
}

const textoDeConfig = async (db: Db, chave: string): Promise<string | null> => {
  const v = await lerConfiguracao(db, chave);
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};

/** Mostra dinheiro: só quem vê o Financeiro. */
export async function dadosDoRecibo(db: Db, a: Acesso, eventoId: string): Promise<DadosDoRecibo> {
  exigir(a, 'financeiro', 'ver');
  const [e] = await db
    .select({ nome: evento.nome, data: evento.data, cidade: evento.cidade, contratante: evento.contratante, clienteId: evento.clienteId })
    .from(evento)
    .where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!e) throw new ShowNaoEncontrado('Show não encontrado.');
  const recebidos = await db
    .select({ valorCentavos: lancamento.valorCentavos, dataPagamento: lancamento.dataPagamento, vencimento: lancamento.vencimento })
    .from(lancamento)
    .where(and(eq(lancamento.eventoId, eventoId), eq(lancamento.tipo, 'receita'), eq(lancamento.status, 'pago'), isNull(lancamento.ajusteDeId), vivo(lancamento)))
    .orderBy(asc(lancamento.dataPagamento));
  // Pago sem data (não deveria): cai no vencimento.
  const total = recebidos.reduce((s, r) => s + (r.valorCentavos ?? 0), 0);
  if (total <= 0) throw new PedidoInvalido('Nenhum valor recebido deste show ainda.');
  const recebidoEm = recebidos.map((r) => r.dataPagamento ?? r.vencimento).sort().at(-1) ?? hojeEmSaoPaulo();

  let contratante = e.contratante ?? '';
  if (e.clienteId) {
    const [cl] = await db.select({ nome: cliente.nome }).from(cliente).where(eq(cliente.id, e.clienteId));
    if (cl) contratante = cl.nome;
  }
  return {
    emitente: {
      nome: (await textoDeConfig(db, 'nome_documentos')) ?? 'Emitente não informado',
      cnpj: await textoDeConfig(db, 'cnpj'),
      endereco: await textoDeConfig(db, 'endereco_empresa'),
    },
    contratante,
    show: { nome: e.nome, data: e.data, cidade: e.cidade },
    recebidoCentavos: total,
    recebidoEm,
  };
}

/** As fontes padrão do PDF só têm o alfabeto latino (WinAnsi): o resto vira "?". */
const PERMITIDOS = new Set('–—•‘’“”…€›'.split(''));
const seguro = (t: string) => t.replace(/[\r\n]+/g, ' ').replaceAll('−', '-').replace(/[^\x20-\x7e\xa0-\xff]/g, (ch) => (PERMITIDOS.has(ch) ? ch : '?'));
const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const reais = (c: number) => `R$ ${(c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dataLonga = (d: string) => `${Number(d.slice(8, 10))} de ${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`;

function quebrar(texto: string, fonte: PDFFont, tamanho: number, largura: number): string[] {
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of seguro(texto).split(' ')) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (atual && fonte.widthOfTextAtSize(tentativa, tamanho) > largura) {
      linhas.push(atual);
      atual = palavra;
    } else atual = tentativa;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

export async function pdfRecibo(r: DadosDoRecibo, geradoEm: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Recibo do cachê');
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

  const linha = (t: string, tam: number, fonte: PDFFont, cor = texto, x = M) => {
    pagina.drawText(seguro(t), { x, y: y - tam, size: tam, font: fonte, color: cor });
    y -= tam + 6;
  };
  const centro = (t: string, tam: number, fonte: PDFFont, cor = texto) => {
    const s = seguro(t);
    pagina.drawText(s, { x: (L - fonte.widthOfTextAtSize(s, tam)) / 2, y: y - tam, size: tam, font: fonte, color: cor });
    y -= tam + 6;
  };

  for (const l of quebrar(r.emitente.nome, negrito, 12, util)) linha(l, 12, negrito);
  if (r.emitente.cnpj) linha(`CNPJ ${r.emitente.cnpj}`, 10, normal, suave);
  if (r.emitente.endereco) for (const l of quebrar(r.emitente.endereco, normal, 10, util)) linha(l, 10, normal, suave);
  y -= 30;
  centro('RECIBO', 24, negrito);
  y -= 6;
  centro(reais(r.recebidoCentavos), 16, negrito);
  y -= 24;

  const corpo =
    `Recebi de ${r.contratante || 'contratante não informado'} a quantia de ${reais(r.recebidoCentavos)} (${valorPorExtenso(r.recebidoCentavos)}), ` +
    `referente ao cachê do show "${r.show.nome}", realizado em ${dataBR(r.show.data)} em ${r.show.cidade}. ` +
    `O pagamento foi recebido em ${dataBR(r.recebidoEm)}, e por ser verdade dou a presente quitação.`;
  for (const l of quebrar(corpo, normal, 12, util)) {
    pagina.drawText(l, { x: M, y: y - 12, size: 12, font: normal, color: texto });
    y -= 20;
  }
  y -= 40;
  linha(`${r.show.cidade}, ${dataLonga(r.recebidoEm)}.`, 12, normal);
  y -= 70;
  pagina.drawLine({ start: { x: M, y }, end: { x: M + 240, y }, thickness: 0.8, color: texto });
  y -= 4;
  for (const l of quebrar(r.emitente.nome, normal, 10, util)) linha(l, 10, normal, suave);
  if (r.emitente.cnpj) linha(`CNPJ ${r.emitente.cnpj}`, 10, normal, suave);

  const rodape = seguro(`DJ Boss Sistema · gerado em ${dataBR(geradoEm)}`);
  pagina.drawText(rodape, { x: M, y: 30, size: 8, font: normal, color: suave });
  return doc.save();
}

/**
 * Recibo do cachê: gerar, listar e cancelar.
 */

export interface ReciboDoShow {
  id: string;
  eventoId: string;
  numeroSequencial: number;
  valorCentavos: number;
  recebidoEm: string;
  dataEmissao: string;
  canceladoEm: string | null;
  motivoCancelamento: string | null;
  geradoPor: string;
  criadoEm: string;
}

/** Cria o recibo do show com número sequencial. Só se houver valor recebido e ainda não houver recibo ativo. */
export async function gerarRecibo(
  db: Db,
  acesso: Acesso,
  eventoId: string,
): Promise<ReciboDoShow> {
  exigir(acesso, 'financeiro', 'editar');

  const [e] = await db
    .select({ id: evento.id, nome: evento.nome })
    .from(evento)
    .where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!e) throw new ShowNaoEncontrado('Show não encontrado.');

  const recebidos = await db
    .select({ valorCentavos: lancamento.valorCentavos, dataPagamento: lancamento.dataPagamento })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.eventoId, eventoId),
        eq(lancamento.tipo, 'receita'),
        eq(lancamento.status, 'pago'),
        isNull(lancamento.ajusteDeId),
        vivo(lancamento),
      ),
    );

  const total = recebidos.reduce((s, r) => s + (r.valorCentavos ?? 0), 0);
  if (total <= 0) throw new PedidoInvalido('Nenhum valor recebido deste show ainda.');

  const jaExistente = await db
    .select({ id: reciboDoShow.id })
    .from(reciboDoShow)
    .where(and(eq(reciboDoShow.eventoId, eventoId), isNull(reciboDoShow.canceladoEm)))
    .limit(1);
  if (jaExistente.length > 0) throw new PedidoInvalido('Já existe um recibo ativo para este show.');

  const ultimo = await db
    .select({ numeroSequencial: reciboDoShow.numeroSequencial })
    .from(reciboDoShow)
    .orderBy(reciboDoShow.numeroSequencial)
    .limit(1);
  const proximoNumero = Number(ultimo[0]?.numeroSequencial ?? 0) + 1;

  const [criado] = await db
    .insert(reciboDoShow)
    .values({
      eventoId,
      numeroSequencial: proximoNumero,
      valorCentavos: total,
      recebidoEm: hojeEmSaoPaulo(),
      geradoPor: acesso.usuarioId,
    })
    .returning();
  if (!criado) throw new PedidoInvalido('Não foi possível criar o recibo.');
  const c = criado.canceladoEm;
  return {
    id: criado.id,
    eventoId: criado.eventoId,
    numeroSequencial: criado.numeroSequencial,
    valorCentavos: criado.valorCentavos,
    recebidoEm: String(criado.recebidoEm),
    dataEmissao: String(criado.dataEmissao),
    canceladoEm: c ? String(c) : null,
    motivoCancelamento: criado.motivoCancelamento,
    geradoPor: criado.geradoPor,
    criadoEm: String(criado.criadoEm),
  };
}

/** Lista os recibos do show (ativos e cancelados), do mais recente para o mais antigo. */
export async function listarRecibosDoShow(db: Db, acesso: Acesso, eventoId: string): Promise<ReciboDoShow[]> {
  exigir(acesso, 'financeiro', 'ver');

  const linhas = await db
    .select({
      id: reciboDoShow.id,
      eventoId: reciboDoShow.eventoId,
      numeroSequencial: reciboDoShow.numeroSequencial,
      valorCentavos: reciboDoShow.valorCentavos,
      recebidoEm: reciboDoShow.recebidoEm,
      dataEmissao: reciboDoShow.dataEmissao,
      canceladoEm: reciboDoShow.canceladoEm,
      motivoCancelamento: reciboDoShow.motivoCancelamento,
      geradoPor: reciboDoShow.geradoPor,
      criadoEm: reciboDoShow.criadoEm,
    })
    .from(reciboDoShow)
    .where(eq(reciboDoShow.eventoId, eventoId))
    .orderBy(reciboDoShow.numeroSequencial);

  const s = (v: string | Date | null): string | null => (v == null ? null : typeof v === 'string' ? v : String(v));
  return linhas.map((l) => ({
    id: l.id,
    eventoId: l.eventoId,
    numeroSequencial: l.numeroSequencial,
    valorCentavos: l.valorCentavos,
    recebidoEm: s(l.recebidoEm)!,
    dataEmissao: s(l.dataEmissao)!,
    canceladoEm: s(l.canceladoEm),
    motivoCancelamento: l.motivoCancelamento,
    geradoPor: l.geradoPor,
    criadoEm: s(l.criadoEm)!,
  }));
}

/** Cancela um recibo ativo, registrando o motivo. Não apaga nada. */
export async function cancelarRecibo(
  db: Db,
  acesso: Acesso,
  reciboId: string,
  motivo: string,
): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');

  const [recibo] = await db
    .select({ id: reciboDoShow.id, eventoId: reciboDoShow.eventoId })
    .from(reciboDoShow)
    .where(and(eq(reciboDoShow.id, reciboId), isNull(reciboDoShow.canceladoEm)))
    .limit(1);
  if (!recibo) throw new PedidoInvalido('Recibo não encontrado ou já cancelado.');

  const [atualizado] = await db
    .update(reciboDoShow)
    .set({
      canceladoEm: sql`now()`,
      motivoCancelamento: motivo.trim(),
    })
    .where(eq(reciboDoShow.id, reciboId))
    .returning({ id: reciboDoShow.id });
  if (!atualizado) throw new PedidoInvalido('Não foi possível cancelar o recibo.');
}
