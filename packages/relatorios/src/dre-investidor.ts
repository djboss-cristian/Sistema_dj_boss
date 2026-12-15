/**
 * DRE para investidor: os 12 meses até uma data e o comparativo "este ano × ano passado", em colunas.
 * Construído sobre o `dre` do Financeiro (a mesma classificação), então o resultado fecha com a DRE da tela.
 *
 * Mapeamento das linhas (cada lançamento cai em uma só, na ordem abaixo; as mesmas regras e filtros do `dre`):
 * - receita bruta: receitas;
 * - deduções: comissão da agência (origem "comissao") e categorias de despesa com "Imposto" no nome;
 * - resultado financeiro: ajustes de juros e multa e as categorias da configuração `dre_categorias_financeiras`;
 * - custos: despesas ligadas a um show (ou "por evento") que sobraram; despesas operacionais: as demais.
 * Sem depreciação (EBITDA = resultado antes do financeiro).
 * Valores em centavos e margens em pontos-base.
 */
import ExcelJS from 'exceljs';
import { sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { auditoria } from '@djboss/db/schema';
import { AcessoNegado, executarComo, podeVerRelatorioFinanceiro, type Acesso } from '@djboss/core';
import { doEscopo, hojeEmSaoPaulo, lerConfiguracao, mesDe, somarMeses, type Escopo } from '@djboss/financeiro';
import type { Tabela } from './arquivos';
import { linhas } from './financeiro';
import { PedidoInvalido, pdfDeTabelas, type ArquivoGerado } from './gerador';

export type LinhaDreInvestidor = 'receita' | 'deducao' | 'custo' | 'despesa' | 'financeiro';

export interface ColunaDreInvestidor {
  rotulo: string;
  receitaBruta: number;
  deducoes: number;
  receitaLiquida: number;
  custos: number;
  margemBruta: number;
  /** Margem bruta ÷ receita líquida, em pontos-base. Receita líquida zero: null. */
  margemBrutaBp: number | null;
  despesasOperacionais: number;
  ebitda: number;
  margemEbitdaBp: number | null;
  resultadoFinanceiro: number;
  resultado: number;
}

export interface ResultadoDreInvestidor {
  escopo: Escopo;
  ate: string;
  meses: ColunaDreInvestidor[];
  esteAno: ColunaDreInvestidor;
  anoPassado: ColunaDreInvestidor;
}

const bp = (parte: number, total: number): number | null => (total === 0 ? null : Math.round((parte * 10_000) / total));

/** Conta pura: soma as linhas e deriva os subtotais (receita líquida, margem bruta, EBITDA e resultado). */
export function montarDreInvestidor(rotulo: string, agrupado: { linha: LinhaDreInvestidor; total: number }[]): ColunaDreInvestidor {
  const soma = (l: LinhaDreInvestidor) => agrupado.filter((x) => x.linha === l).reduce((s, x) => s + x.total, 0);
  const receitaBruta = soma('receita');
  const deducoes = soma('deducao');
  const receitaLiquida = receitaBruta - deducoes;
  const custos = soma('custo');
  const margemBruta = receitaLiquida - custos;
  const despesasOperacionais = soma('despesa');
  const ebitda = margemBruta - despesasOperacionais;
  const resultadoFinanceiro = soma('financeiro');
  return {
    rotulo,
    receitaBruta,
    deducoes,
    receitaLiquida,
    custos,
    margemBruta,
    margemBrutaBp: bp(margemBruta, receitaLiquida),
    despesasOperacionais,
    ebitda,
    margemEbitdaBp: bp(ebitda, receitaLiquida),
    resultadoFinanceiro,
    resultado: ebitda - resultadoFinanceiro,
  };
}

const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloDoMes = (mes: string) => `${MESES_ABREV[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

const dataValida = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

type LinhaMes = { linha: LinhaDreInvestidor; mes: string; total: number };

/** Uma consulta só, por mês e por linha, com os mesmos filtros do `dre` (competência, sem cancelado, apagado ou sem valor). */
async function totaisPorMes(db: Db, escopo: Escopo, de: string, ate: string, artistaId?: string | null): Promise<LinhaMes[]> {
  const cfg = (await lerConfiguracao(db, 'dre_categorias_financeiras')) as { nome?: string }[] | null;
  const nomes = (cfg ?? []).map((x) => (x.nome ?? '').trim().toLowerCase()).filter(Boolean);
  const financeiras = nomes.length ? sql`lower(c.nome) in (${sql.join(nomes.map((n) => sql`${n}`), sql`, `)})` : sql`false`;
  const filtroArtista = artistaId ? sql` and l.evento_id in (select id from evento where artista_id = ${artistaId})` : sql``;
  const r = await linhas<{ linha: LinhaDreInvestidor; mes: string; total: string | number }>(
    db,
    sql`select
          case when l.tipo = 'receita' then 'receita'
               when l.origem_evento = 'comissao' or c.nome ilike '%imposto%' then 'deducao'
               when l.tipo_ajuste in ('juros', 'multa') or ${financeiras} then 'financeiro'
               when l.evento_id is not null or l.tipo_despesa = 'por_evento' then 'custo'
               else 'despesa' end as linha,
          l.competencia::text as mes, sum(l.valor_centavos) as total
        from lancamento l join categoria c on c.id = l.categoria_id
        where l.tipo in ('receita', 'despesa') and l.status <> 'cancelado' and l.apagado_em is null and l.valor_centavos is not null
          and l.competencia >= ${de} and l.competencia <= ${ate} ${doEscopo(escopo, sql`l.caixa_id`)} ${filtroArtista}
        group by 1, l.competencia`,
  );
  return r.map((x) => ({ linha: x.linha, mes: x.mes, total: Number(x.total) }));
}

const coluna = (rotulo: string, dados: LinhaMes[], de: string, ate: string) =>
  montarDreInvestidor(rotulo, dados.filter((x) => x.mes >= de && x.mes <= ate));

export async function dreInvestidor(db: Db, a: Acesso, d: { escopo: Escopo; ate?: string; artistaId?: string | null }): Promise<ResultadoDreInvestidor> {
  if (!podeVerRelatorioFinanceiro(a)) throw new AcessoNegado();
  if (d.escopo !== 'pj' && d.escopo !== 'pf') throw new PedidoInvalido('Caixa inválido.');
  const ate = d.ate ?? hojeEmSaoPaulo();
  if (!dataValida(ate)) throw new PedidoInvalido('Data inválida.');
  const ultimoMes = mesDe(ate);
  const ano = Number(ate.slice(0, 4));
  const ateAnoPassado = somarMeses(ultimoMes, -12);
  // Janeiro do ano passado é anterior ao primeiro dos 12 meses: uma consulta cobre tudo.
  const dados = await totaisPorMes(db, d.escopo, `${ano - 1}-01-01`, ultimoMes, d.artistaId);
  const meses = Array.from({ length: 12 }, (_, i) => {
    const m = somarMeses(ultimoMes, i - 11);
    return coluna(rotuloDoMes(m), dados, m, m);
  });
  return {
    escopo: d.escopo,
    ate,
    meses,
    esteAno: coluna(`Este ano (jan a ${rotuloDoMes(ultimoMes)})`, dados, `${ano}-01-01`, ultimoMes),
    anoPassado: coluna(`Ano passado (jan a ${rotuloDoMes(ateAnoPassado)})`, dados, `${ano - 1}-01-01`, ateAnoPassado),
  };
}

// ---------------------------------------------------------------------------
// Linhas da demonstração (a mesma ordem na tela, no PDF e na planilha)
// ---------------------------------------------------------------------------

export interface LinhaDeExibicao {
  nome: string;
  tipo: 'reais' | 'percentual';
  /** Subtotais ficam em destaque. */
  destaque: boolean;
  valor: (c: ColunaDreInvestidor) => number | null;
}

export const LINHAS_DRE_INVESTIDOR: LinhaDeExibicao[] = [
  { nome: 'Receita bruta', tipo: 'reais', destaque: false, valor: (c) => c.receitaBruta },
  { nome: '(-) Deduções', tipo: 'reais', destaque: false, valor: (c) => c.deducoes },
  { nome: 'Receita líquida', tipo: 'reais', destaque: true, valor: (c) => c.receitaLiquida },
  { nome: '(-) Custos dos shows', tipo: 'reais', destaque: false, valor: (c) => c.custos },
  { nome: 'Margem bruta', tipo: 'reais', destaque: true, valor: (c) => c.margemBruta },
  { nome: 'Margem bruta (% da receita líquida)', tipo: 'percentual', destaque: false, valor: (c) => c.margemBrutaBp },
  { nome: '(-) Despesas operacionais', tipo: 'reais', destaque: false, valor: (c) => c.despesasOperacionais },
  { nome: 'EBITDA', tipo: 'reais', destaque: true, valor: (c) => c.ebitda },
  { nome: 'Margem EBITDA (% da receita líquida)', tipo: 'percentual', destaque: false, valor: (c) => c.margemEbitdaBp },
  { nome: '(-) Resultado financeiro', tipo: 'reais', destaque: false, valor: (c) => c.resultadoFinanceiro },
  { nome: 'Resultado', tipo: 'reais', destaque: true, valor: (c) => c.resultado },
];

// ---------------------------------------------------------------------------
// Planilha: os subtotais são fórmulas sobre as linhas de cima.
// ---------------------------------------------------------------------------

const FORMATO_REAIS = '"R$" #,##0.00;-"R$" #,##0.00';
const FORMATO_PERCENTUAL = '0.0%';

/** Linha da planilha (a 1ª é o cabeçalho, então a "Receita bruta" é a linha 2). */
const L = { receita: 2, deducoes: 3, liquida: 4, custos: 5, margem: 6, margemPct: 7, despesas: 8, ebitda: 9, ebitdaPct: 10, financeiro: 11, resultado: 12 } as const;

/** Fórmula de cada linha de subtotal, para a coluna `c` (letra) da planilha. */
function formulas(c: string): Partial<Record<number, string>> {
  return {
    [L.liquida]: `${c}${L.receita}-${c}${L.deducoes}`,
    [L.margem]: `${c}${L.liquida}-${c}${L.custos}`,
    [L.margemPct]: `IF(${c}${L.liquida}=0,"",${c}${L.margem}/${c}${L.liquida})`,
    [L.ebitda]: `${c}${L.margem}-${c}${L.despesas}`,
    [L.ebitdaPct]: `IF(${c}${L.liquida}=0,"",${c}${L.ebitda}/${c}${L.liquida})`,
    [L.resultado]: `${c}${L.ebitda}-${c}${L.financeiro}`,
  };
}

const letra = (i: number) => String.fromCharCode(65 + i); // colunas A..N bastam (1 + 12)

function preencherColuna(ws: ExcelJS.Worksheet, indice: number, c: ColunaDreInvestidor) {
  const col = letra(indice);
  const fx = formulas(col);
  LINHAS_DRE_INVESTIDOR.forEach((l, i) => {
    const linha = i + 2;
    const cel = ws.getCell(linha, indice + 1);
    const bruto = l.valor(c);
    const resultado = bruto == null ? '' : l.tipo === 'reais' ? bruto / 100 : bruto / 10_000;
    const formula = fx[linha];
    cel.value = formula ? ({ formula, result: resultado } as ExcelJS.CellFormulaValue) : bruto == null ? null : resultado;
    cel.numFmt = l.tipo === 'reais' ? FORMATO_REAIS : FORMATO_PERCENTUAL;
    if (l.destaque) cel.font = { bold: true };
  });
}

function abaBase(wb: ExcelJS.Workbook, nome: string, cabecalhos: string[]): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(nome, { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
  ws.getCell(1, 1).value = 'Linha';
  cabecalhos.forEach((h, i) => (ws.getCell(1, i + 2).value = h));
  ws.getRow(1).font = { bold: true };
  ws.getColumn(1).width = 40;
  for (let i = 0; i < cabecalhos.length; i++) ws.getColumn(i + 2).width = 18;
  LINHAS_DRE_INVESTIDOR.forEach((l, i) => {
    const cel = ws.getCell(i + 2, 1);
    cel.value = l.nome;
    if (l.destaque) cel.font = { bold: true };
  });
  return ws;
}

export async function planilhaDreInvestidor(r: ResultadoDreInvestidor): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DJ Boss Sistema';
  const doze = abaBase(wb, '12 meses', r.meses.map((m) => m.rotulo));
  r.meses.forEach((m, i) => preencherColuna(doze, i + 1, m));

  const anos = abaBase(wb, 'Este ano × ano passado', [r.esteAno.rotulo, r.anoPassado.rotulo, 'Variação']);
  preencherColuna(anos, 1, r.esteAno);
  preencherColuna(anos, 2, r.anoPassado);
  // Variação em %: só nas linhas em reais (a das margens não faz sentido).
  LINHAS_DRE_INVESTIDOR.forEach((l, i) => {
    if (l.tipo !== 'reais') return;
    const linha = i + 2;
    const atual = l.valor(r.esteAno) ?? 0;
    const antes = l.valor(r.anoPassado) ?? 0;
    const cel = anos.getCell(linha, 4);
    cel.value = { formula: `IF(C${linha}=0,"",(B${linha}-C${linha})/ABS(C${linha}))`, result: antes === 0 ? '' : (atual - antes) / Math.abs(antes) } as ExcelJS.CellFormulaValue;
    cel.numFmt = FORMATO_PERCENTUAL;
  });
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------
// PDF (A4 deitado): as duas tabelas, 12 colunas de meses cabem em reais inteiros
// ---------------------------------------------------------------------------

const reaisInteiros = (centavos: number) => {
  const v = Math.round(Math.abs(centavos) / 100);
  return `${centavos < 0 && v !== 0 ? '-' : ''}${v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
};
const percentual = (b: number | null) => (b == null ? '' : `${(b / 100).toFixed(1).replace('.', ',')}%`);

function tabelaDoPdf(titulo: string, subtitulo: string, colunas: ColunaDreInvestidor[]): Tabela {
  return {
    titulo,
    subtitulo,
    // Células já formatadas (reais e % na mesma coluna); "numero" só alinha à direita.
    colunas: [{ titulo: 'Linha', tipo: 'texto' }, ...colunas.map((c) => ({ titulo: c.rotulo, tipo: 'numero' as const }))],
    linhas: LINHAS_DRE_INVESTIDOR.map((l) => [
      l.nome,
      ...colunas.map((c) => {
        const v = l.valor(c);
        return v == null ? '' : l.tipo === 'reais' ? reaisInteiros(v) : percentual(v);
      }),
    ]),
  };
}

export async function pdfDreInvestidor(r: ResultadoDreInvestidor, geradoEm: string): Promise<Uint8Array> {
  const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const base = `${r.escopo.toUpperCase()} · por competência, até ${rotuloDoMes(mesDe(r.ate))} · valores em R$, arredondados para reais inteiros`;
  const tabelas = [
    tabelaDoPdf('DRE para investidor: últimos 12 meses', base, r.meses),
    tabelaDoPdf('DRE para investidor: este ano × ano passado', base, [r.esteAno, r.anoPassado]),
  ];
  return pdfDeTabelas(tabelas, geradoEm, `DRE para investidor - gerado em ${dataBR(geradoEm)}`);
}

// ---------------------------------------------------------------------------
// Download (com registro na auditoria, como o gerador)
// ---------------------------------------------------------------------------

export const FORMATOS_DRE_INVESTIDOR = ['pdf', 'xlsx'] as const;
export type FormatoDreInvestidor = (typeof FORMATOS_DRE_INVESTIDOR)[number];

export async function baixarDreInvestidor(
  db: Db,
  a: Acesso,
  p: { escopo: Escopo; ate?: string; formato: FormatoDreInvestidor; artistaId?: string | null },
): Promise<ArquivoGerado> {
  if (!(FORMATOS_DRE_INVESTIDOR as readonly string[]).includes(p.formato)) throw new PedidoInvalido('Escolha o formato.');
  const r = await dreInvestidor(db, a, { escopo: p.escopo, ate: p.ate, artistaId: p.artistaId });
  const hoje = hojeEmSaoPaulo();
  const bytes = p.formato === 'pdf' ? await pdfDreInvestidor(r, hoje) : await planilhaDreInvestidor(r);
  const nome = `dre-investidor-${r.escopo}-${r.ate}.${p.formato}`;
  await executarComo(db, a.usuarioId, (tx) =>
    tx.insert(auditoria).values({
      usuarioId: a.usuarioId,
      tabela: 'exportacao',
      registroId: 'dre-investidor',
      acao: 'EXPORTAR',
      depois: { formato: p.formato, arquivo: nome, escopo: r.escopo, ate: r.ate },
    }),
  );
  return {
    nome,
    tipoMime: p.formato === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    bytes,
  };
}
