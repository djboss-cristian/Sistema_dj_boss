/**
 * Relatório semanal em PDF de 1 página: a semana de segunda a domingo que contém a data de referência.
 *
 * Mapeamento dos números:
 * - Os shows da semana são os confirmados (verdes). Por show: total (cachê com a ajuda de custo), ajuda de custo,
 *   cachê artístico (total - ajuda), comissão da agência (a gravada, ou a calculada), despesas do show
 *   (gastos diretos e a parte nos rateios, sem a comissão) e resultado = total - comissão - despesas.
 *   A margem completa do show (rateio de custo fixo e imposto) fica na página do show; aqui é a conta da semana.
 * - Os números da semana somam os shows. "Maiores despesas" vêm do relatório do período (todas as despesas do caixa
 *   na semana, por categoria, comparadas com a semana anterior), então não precisam fechar com as despesas dos shows.
 * - Viagem: ajuda de custo dos shows da semana × gasto de viagem deles.
 * - Equipe: o valor de cada pessoa somado nos shows da semana (sem valor ou cancelado, não entra).
 * - Próxima semana: shows não cancelados, contas a pagar que vencem nela (no caixa escolhido) e a quarta de repasse.
 * Valores em centavos; datas em AAAA-MM-DD (São Paulo).
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { Db } from '@djboss/db';
import { auditoria } from '@djboss/db/schema';
import { AcessoNegado, executarComo, type Acesso } from '@djboss/core';
import {
  ajudaVersusViagem,
  equipeDoShow,
  gastosDoShow,
  listarEventos,
  margemDoEvento,
  podeVerAgenda,
  quartasDeRepasse,
} from '@djboss/eventos';
import { formatarReais, hojeEmSaoPaulo, listarLancamentos, resumoDoPainel, somarDias, type Escopo } from '@djboss/financeiro';
import { caber, seguro } from './arquivos';
import { exigirRelatorioFinanceiro, relatorioDoPeriodo } from './financeiro';
import { PedidoInvalido, type ArquivoGerado } from './gerador';
import { inicioDaSemana, type Intervalo } from './periodos';

export interface RelatorioSemanal {
  semana: Intervalo;
  numeros: { totalCentavos: number; comissaoAgenciaCentavos: number; despesasCentavos: number; resultadoCentavos: number };
  shows: {
    nome: string;
    data: string;
    totalCentavos: number;
    ajudaCentavos: number;
    cacheCentavos: number;
    comissaoCentavos: number;
    despesasCentavos: number;
    resultadoCentavos: number;
  }[];
  viagem: { ajudaCentavos: number; viagemCentavos: number; sobraCentavos: number };
  equipe: { nome: string; valorCentavos: number }[];
  maioresDespesas: { categoria: string; estaSemanaCentavos: number; semanaAnteriorCentavos: number }[];
  proximaSemana: {
    shows: { nome: string; data: string; cidade: string }[];
    contasAPagarCentavos: number;
    quarta: { data: string; esperadoCentavos: number } | null;
  };
  /** O que vai entrar nos próximos 30 dias a partir do fim da semana. Opcional para compatibilidade. */
  aEntrar?: {
    quartas: { data: string; esperadoCentavos: number }[];
    outras: { descricao: string; vencimento: string; valorCentavos: number }[];
    totalCentavos: number;
  };
}

/** O que cabe em 1 página: o resto vira "+N". */
export const LIMITES_SEMANAL = { shows: 8, equipe: 8, despesas: 5, proximos: 5 } as const;

const dataValida = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const soma = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

/** "Ajuda R$ 1.800,00 × viagem R$ 1.310,00 = sobrou R$ 490,00" (ou "faltou"). */
export function textoViagem(v: RelatorioSemanal['viagem']): string {
  const verbo = v.sobraCentavos >= 0 ? 'sobrou' : 'faltou';
  return `Ajuda ${formatarReais(v.ajudaCentavos)} × viagem ${formatarReais(v.viagemCentavos)} = ${verbo} ${formatarReais(Math.abs(v.sobraCentavos))}`;
}

export async function relatorioSemanal(db: Db, a: Acesso, d: { referencia: string; escopo: Escopo }): Promise<RelatorioSemanal> {
  exigirRelatorioFinanceiro(a);
  if (d.escopo !== 'pj' && d.escopo !== 'pf') throw new PedidoInvalido('Caixa inválido.');
  if (!dataValida(d.referencia)) throw new PedidoInvalido('Data inválida.');
  if (!podeVerAgenda(a)) throw new AcessoNegado();

  const segunda = inicioDaSemana(d.referencia);
  const semana = { de: segunda, ate: somarDias(segunda, 6) };
  const proxima = { de: somarDias(segunda, 7), ate: somarDias(segunda, 13) };

  const verdes = (await listarEventos(db, a, semana)).filter((e) => e.status === 'verde');
  const shows: RelatorioSemanal['shows'] = [];
  const viagens: RelatorioSemanal['viagem'][] = [];
  const equipe = new Map<string, number>();
  for (const e of verdes) {
    const margem = await margemDoEvento(db, a, e.id);
    const gastos = await gastosDoShow(db, a, e.id);
    const av = await ajudaVersusViagem(db, a, e.id);
    const total = e.cacheCentavos ?? 0;
    const comissao = margem?.comissaoCentavos ?? 0;
    const despesas = soma(gastos, (g) => g.valorCentavos ?? 0);
    shows.push({
      nome: e.nome,
      data: e.data,
      totalCentavos: total,
      ajudaCentavos: av.ajudaCentavos,
      cacheCentavos: total - av.ajudaCentavos,
      comissaoCentavos: comissao,
      despesasCentavos: despesas,
      resultadoCentavos: total - comissao - despesas,
    });
    viagens.push({ ajudaCentavos: av.ajudaCentavos, viagemCentavos: av.gastoViagemCentavos, sobraCentavos: av.sobraCentavos });
    for (const m of await equipeDoShow(db, a, e.id)) {
      if (m.status === 'cancelado' || !m.valorCentavos) continue;
      equipe.set(m.nome, (equipe.get(m.nome) ?? 0) + m.valorCentavos);
    }
  }

  const ajuda = soma(viagens, (v) => v.ajudaCentavos);
  const viagem = soma(viagens, (v) => v.viagemCentavos);
  const numeros = {
    totalCentavos: soma(shows, (s) => s.totalCentavos),
    comissaoAgenciaCentavos: soma(shows, (s) => s.comissaoCentavos),
    despesasCentavos: soma(shows, (s) => s.despesasCentavos),
    resultadoCentavos: 0,
  };
  numeros.resultadoCentavos = numeros.totalCentavos - numeros.comissaoAgenciaCentavos - numeros.despesasCentavos;

  const periodo = await relatorioDoPeriodo(db, a, { escopo: d.escopo, granularidade: 'semana', referencia: segunda });
  const maioresDespesas = periodo.categorias
    .filter((l) => l.tipo === 'despesa' && l.atualCentavos > 0)
    .sort((x, y) => y.atualCentavos - x.atualCentavos || x.nome.localeCompare(y.nome, 'pt-BR'))
    .slice(0, LIMITES_SEMANAL.despesas)
    .map((l) => ({ categoria: l.nome, estaSemanaCentavos: l.atualCentavos, semanaAnteriorCentavos: l.anteriorCentavos }));

  const proximos = (await listarEventos(db, a, proxima)).filter((e) => e.status !== 'cinza');
  const contas = await resumoDoPainel(db, a, proxima.de, d.escopo, 6);
  const q = (await quartasDeRepasse(db, a)).find((x) => x.quarta >= proxima.de && x.quarta <= proxima.ate);

  const rWeekAte = somarDias(segunda, 6);

  // O que vai entrar nos próximos 30 dias a partir do dia seguinte ao fim da semana.
  const seguinte = somarDias(rWeekAte, 1);
  const dentroDeTrinta = somarDias(seguinte, 29);
  const quartasTodas = await quartasDeRepasse(db, a);
  const quartas = quartasTodas.filter((x) => x.quarta >= seguinte && x.quarta <= dentroDeTrinta);
  // "Outras": receitas previstas que não são de show (sem evento ligado), para não duplicar as quartas.
  const outrasTodas = await listarLancamentos(db, a, {
    tipo: 'receita',
    status: 'previsto',
    escopo: d.escopo,
    de: seguinte,
    ate: dentroDeTrinta,
    hoje: hojeEmSaoPaulo(),
  });
  const outras = outrasTodas
    .filter((l) => l.eventoId == null)
    .slice(0, 5)
    .map((l) => ({ descricao: l.descricao, vencimento: l.vencimento, valorCentavos: l.valorCentavos ?? 0 }));
  const totalQuartas = soma(quartas, (x) => x.esperadoCentavos);
  const totalOutras = soma(outras, (o) => o.valorCentavos);

  return {
    semana,
    numeros,
    shows,
    viagem: { ajudaCentavos: ajuda, viagemCentavos: viagem, sobraCentavos: ajuda - viagem },
    equipe: [...equipe].map(([nome, valorCentavos]) => ({ nome, valorCentavos })).sort((x, y) => y.valorCentavos - x.valorCentavos || x.nome.localeCompare(y.nome, 'pt-BR')),
    maioresDespesas,
    proximaSemana: {
      shows: proximos.map((e) => ({ nome: e.nome, data: e.data, cidade: e.uf ? `${e.cidade} (${e.uf})` : e.cidade })),
      contasAPagarCentavos: soma(contas.pagarProximas, (i) => i.valorCentavos),
      quarta: q ? { data: q.quarta, esperadoCentavos: q.esperadoCentavos } : null,
    },
    aEntrar: {
      quartas: quartas.map((x) => ({ data: x.quarta, esperadoCentavos: x.esperadoCentavos })),
      outras,
      totalCentavos: totalQuartas + totalOutras,
    },
  };
}

// ---------------------------------------------------------------------------
// PDF: uma página A4 em pé. As listas são cortadas com "+N".
// ---------------------------------------------------------------------------

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const dmy = (d: string) => `${dm(d)}/${d.slice(0, 4)}`;

/** Margem da página A4 (pontos): o conteúdo não pode descer abaixo dela. */
export const MARGEM_SEMANAL = 36;

/** Desenha a página e devolve também onde o conteúdo terminou (y) e as linhas "+N", para conferir que coube. */
export async function desenharSemanal(
  r: RelatorioSemanal,
  geradoEm: string,
): Promise<{ bytes: Uint8Array; yFinal: number; margemInferior: number; linhasMais: string[] }> {
  const doc = await PDFDocument.create();
  doc.setTitle(seguro(`Relatório semanal ${dmy(r.semana.de)} a ${dmy(r.semana.ate)}`));
  doc.setCreator('DJ Boss Sistema');
  doc.setProducer('DJ Boss Sistema');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const [L, A, M] = [595, 842, MARGEM_SEMANAL];
  const util = L - 2 * M;
  const cor = { texto: rgb(0.15, 0.13, 0.12), suave: rgb(0.42, 0.38, 0.34), faixa: rgb(0.95, 0.93, 0.9) };
  const pagina: PDFPage = doc.addPage([L, A]);
  let y = A - M;

  const texto = (t: string, x: number, tam: number, fonte: PDFFont = normal, c = cor.texto, largura = util, direita = false) => {
    const s = caber(seguro(t), fonte, tam, largura);
    pagina.drawText(s, { x: direita ? x + largura - fonte.widthOfTextAtSize(s, tam) : x, y, size: tam, font: fonte, color: c });
  };
  const linha = (t: string, tam = 9, fonte: PDFFont = normal, c = cor.texto) => {
    texto(t, M, tam, fonte, c);
    y -= tam + 4;
  };
  const secao = (t: string) => {
    y -= 8;
    pagina.drawRectangle({ x: M, y: y - 4, width: util, height: 16, color: cor.faixa });
    texto(t, M + 4, 10, negrito);
    y -= 18;
  };
  const linhasMais: string[] = [];
  const mais = (n: number, o: string) => {
    if (n <= 0) return;
    linhasMais.push(`+${n} ${o}`);
    linha(`+${n} ${o}`, 8, normal, cor.suave);
  };

  texto('Relatório semanal', M, 16, negrito);
  y -= 18;
  linha(`Semana de ${dmy(r.semana.de)} a ${dmy(r.semana.ate)} · gerado em ${dmy(geradoEm)}`, 9, normal, cor.suave);

  secao('Números da semana');
  const n = r.numeros;
  const caixas: [string, number][] = [['Total dos shows', n.totalCentavos], ['Comissão da agência', n.comissaoAgenciaCentavos], ['Despesas dos shows', n.despesasCentavos], ['Resultado', n.resultadoCentavos]];
  const largCaixa = util / 4;
  caixas.forEach(([rotulo, v], i) => {
    const x = M + i * largCaixa;
    texto(rotulo, x, 8, normal, cor.suave, largCaixa - 4);
    y -= 12;
    texto(formatarReais(v), x, 11, negrito, cor.texto, largCaixa - 4);
    y += 12;
  });
  y -= 28;

  secao('Shows da semana');
  if (r.shows.length === 0) linha('Nenhum show nesta semana.');
  else {
    const colunas = [{ t: 'Show', w: 163 }, { t: 'Data', w: 40 }, { t: 'Total', w: 80 }, { t: 'Comissão', w: 80 }, { t: 'Despesas', w: 80 }, { t: 'Resultado', w: 80 }];
    const cabecalho = (cs: string[], fonte: PDFFont, c = cor.texto) => {
      let x = M;
      cs.forEach((v, i) => {
        texto(v, x + (i === 0 ? 0 : 2), 8, fonte, c, colunas[i]!.w - 4, i > 1);
        x += colunas[i]!.w;
      });
      y -= 12;
    };
    cabecalho(colunas.map((c) => c.t), negrito, cor.suave);
    for (const s of r.shows.slice(0, LIMITES_SEMANAL.shows)) {
      cabecalho([s.nome, dm(s.data), formatarReais(s.totalCentavos), formatarReais(s.comissaoCentavos), formatarReais(s.despesasCentavos), formatarReais(s.resultadoCentavos)], normal);
    }
    mais(r.shows.length - LIMITES_SEMANAL.shows, 'shows');
  }

  secao('Ajuda de custo × viagem');
  linha(r.shows.length === 0 ? 'Sem shows nesta semana.' : textoViagem(r.viagem));

  secao('Equipe (valores da semana)');
  if (r.equipe.length === 0) linha('Nenhum valor de equipe nesta semana.');
  else {
    for (const m of r.equipe.slice(0, LIMITES_SEMANAL.equipe)) {
      texto(m.nome, M, 9, normal, cor.texto, util - 100);
      texto(formatarReais(m.valorCentavos), M + util - 100, 9, normal, cor.texto, 100, true);
      y -= 13;
    }
    mais(r.equipe.length - LIMITES_SEMANAL.equipe, 'pessoas');
  }

  secao('Maiores despesas (esta semana × semana anterior)');
  if (r.maioresDespesas.length === 0) linha('Nenhuma despesa nesta semana.');
  else {
    for (const d of r.maioresDespesas.slice(0, LIMITES_SEMANAL.despesas)) {
      texto(d.categoria, M, 9, normal, cor.texto, util - 200);
      texto(formatarReais(d.estaSemanaCentavos), M + util - 200, 9, normal, cor.texto, 100, true);
      texto(formatarReais(d.semanaAnteriorCentavos), M + util - 100, 9, normal, cor.suave, 100, true);
      y -= 13;
    }
    mais(r.maioresDespesas.length - LIMITES_SEMANAL.despesas, 'categorias');
  }

  secao('Próxima semana');
  const p = r.proximaSemana;
  if (p.shows.length === 0) linha('Nenhum show na próxima semana.');
  else {
    for (const s of p.shows.slice(0, LIMITES_SEMANAL.proximos)) linha(`${dm(s.data)} - ${s.nome} · ${s.cidade}`);
    mais(p.shows.length - LIMITES_SEMANAL.proximos, 'shows');
  }
  linha(`Contas a pagar na próxima semana: ${formatarReais(p.contasAPagarCentavos)}`);
  if (p.quarta) linha(`Quarta ${dm(p.quarta.data)}: ${formatarReais(p.quarta.esperadoCentavos)} esperados da agência`);

  return { bytes: await doc.save(), yFinal: y, margemInferior: M, linhasMais };
}

export async function pdfSemanal(r: RelatorioSemanal, geradoEm: string): Promise<Uint8Array> {
  return (await desenharSemanal(r, geradoEm)).bytes;
}

// ---------------------------------------------------------------------------
// Download (com registro na auditoria, como o gerador)
// ---------------------------------------------------------------------------

export async function baixarSemanal(db: Db, a: Acesso, p: { referencia: string; escopo: Escopo }): Promise<ArquivoGerado> {
  exigirRelatorioFinanceiro(a);
  const r = await relatorioSemanal(db, a, p);
  const bytes = await pdfSemanal(r, hojeEmSaoPaulo());
  const nome = `semanal-${p.escopo}-${r.semana.de}.pdf`;
  await executarComo(db, a.usuarioId, (tx) =>
    tx.insert(auditoria).values({
      usuarioId: a.usuarioId,
      tabela: 'exportacao',
      registroId: 'semanal',
      acao: 'EXPORTAR',
      depois: { formato: 'pdf', arquivo: nome, escopo: p.escopo, semana: r.semana.de },
    }),
  );
  return { nome, tipoMime: 'application/pdf', bytes };
}
