/**
 * Painel de dívidas: tudo que é parcelado, com prazo ou balão anual, lido das despesas recorrentes
 * e dos lançamentos que elas geram. O imóvel (categoria "Imóvel") fica em relatório à parte.
 * Só lê. Exige Relatórios (ver) e Financeiro (ver).
 */
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { caixa, categoria, despesaModelo, lancamento, subcategoria } from '@djboss/db/schema';
import type { Acesso } from '@djboss/core';
import { escopoDoTipoCaixa, ocorrenciasDoModelo, somarMeses, statusExibido, type DespesaModelo, type Escopo, type StatusExibido } from '@djboss/financeiro';
import { exigirRelatorioFinanceiro } from './financeiro';

export const CATEGORIA_IMOVEL = 'Imóvel';
const TIPOS_DIVIDA = ['parcelada', 'fixa_prazo', 'balao_anual'] as const;

type Lanc = typeof lancamento.$inferSelect;

export interface ProximoVencimento {
  lancamentoId: string;
  vencimento: string;
  valorCentavos: number | null;
  parcela: string | null;
  atrasado: boolean;
}

export interface Divida {
  id: string;
  descricao: string;
  tipo: DespesaModelo['tipo'];
  caixaNome: string;
  escopo: Escopo;
  /** Null = sem prazo final cadastrado (não dá para saber quanto falta). */
  totalParcelas: number | null;
  pagas: number;
  restantes: number | null;
  proximos: ProximoVencimento[];
  pagoCentavos: number;
  pagoNoAnoCentavos: number;
  faltaPagarCentavos: number | null;
  totalContratoCentavos: number | null;
  valorFinanciadoCentavos: number | null;
  /** Total das parcelas menos o valor financiado. Null sem o valor financiado ou sem prazo. */
  jurosCentavos: number | null;
  /** Alguma parcela está sem valor: os totais ficam incompletos. */
  semValor: boolean;
  quitada: boolean;
}

/** Último mês do contrato, ou null quando a despesa não tem fim definido. */
function fimDoContrato(m: DespesaModelo): string | null {
  if (m.tipo === 'parcelada') return somarMeses(m.inicio, (m.numeroParcelas ?? 1) - 1);
  if (m.tipo === 'fixa_prazo') return m.termino;
  // Fixa mensal e balão anual só têm fim quando são encerrados.
  return !m.ativo && m.termino ? m.termino : null;
}

/** Números de uma dívida a partir do modelo e dos lançamentos dela (cancelados já fora). */
export function calcularDivida(
  m: DespesaModelo & { caixaNome: string; caixaTipo: Parameters<typeof escopoDoTipoCaixa>[0] },
  lancs: Lanc[],
  hoje: string,
): Divida {
  const ano = hoje.slice(0, 4);
  const pagos = lancs.filter((l) => l.status === 'pago');
  const porCompetencia = new Map(lancs.map((l) => [l.competencia, l]));
  const fim = fimDoContrato(m);
  const plano = fim ? ocorrenciasDoModelo(m, fim) : null;

  let semValor = false;
  let total: number | null = null;
  let falta: number | null = null;
  let restantes: number | null = null;
  if (plano) {
    total = 0;
    falta = 0;
    restantes = 0;
    for (const o of plano) {
      const l = porCompetencia.get(o.competencia);
      const valor = l ? l.valorCentavos : o.valorCentavos;
      if (valor == null) semValor = true;
      total += valor ?? 0;
      if (l?.status !== 'pago') {
        restantes++;
        falta += valor ?? 0;
      }
    }
  } else if (lancs.some((l) => l.valorCentavos == null)) semValor = true;

  const proximos = lancs
    .filter((l) => l.status === 'previsto')
    .sort((x, y) => x.vencimento.localeCompare(y.vencimento))
    .slice(0, 3)
    .map((l) => ({
      lancamentoId: l.id,
      vencimento: l.vencimento,
      valorCentavos: l.valorCentavos,
      parcela: l.parcelaNumero && l.parcelaTotal ? `${l.parcelaNumero}/${l.parcelaTotal}` : null,
      atrasado: l.vencimento < hoje,
    }));

  const soma = (ls: Lanc[]) => ls.reduce((s, l) => s + (l.valorCentavos ?? 0), 0);
  return {
    id: m.id,
    descricao: m.descricao,
    tipo: m.tipo,
    caixaNome: m.caixaNome,
    escopo: escopoDoTipoCaixa(m.caixaTipo),
    totalParcelas: plano ? plano.length : null,
    pagas: pagos.length,
    restantes,
    proximos,
    pagoCentavos: soma(pagos),
    pagoNoAnoCentavos: soma(pagos.filter((l) => l.dataPagamento?.startsWith(ano))),
    faltaPagarCentavos: falta,
    totalContratoCentavos: total,
    valorFinanciadoCentavos: m.valorFinanciadoCentavos,
    jurosCentavos: m.valorFinanciadoCentavos != null && total != null && !semValor ? total - m.valorFinanciadoCentavos : null,
    semValor,
    quitada: plano ? restantes === 0 : !m.ativo && proximos.length === 0,
  };
}

async function dividasDe(db: Db, hoje: string, imovel: boolean): Promise<Divida[]> {
  const modelos = await db
    .select({ m: despesaModelo, caixaNome: caixa.nome, caixaTipo: caixa.tipo, categoriaNome: categoria.nome })
    .from(despesaModelo)
    .innerJoin(caixa, eq(caixa.id, despesaModelo.caixaId))
    .innerJoin(categoria, eq(categoria.id, despesaModelo.categoriaId))
    .orderBy(asc(despesaModelo.descricao));
  const escolhidos = modelos.filter((x) =>
    imovel ? x.categoriaNome === CATEGORIA_IMOVEL : x.categoriaNome !== CATEGORIA_IMOVEL && (TIPOS_DIVIDA as readonly string[]).includes(x.m.tipo),
  );
  if (!escolhidos.length) return [];
  const lancs = await db
    .select()
    .from(lancamento)
    .where(and(inArray(lancamento.despesaModeloId, escolhidos.map((x) => x.m.id)), ne(lancamento.status, 'cancelado')));
  return escolhidos.map((x) =>
    calcularDivida(
      { ...x.m, caixaNome: x.caixaNome, caixaTipo: x.caixaTipo },
      lancs.filter((l) => l.despesaModeloId === x.m.id),
      hoje,
    ),
  );
}

export interface PainelDeDividas {
  abertas: Divida[];
  quitadas: Divida[];
  totais: { faltaPagarCentavos: number; pagoNoAnoCentavos: number; jurosCentavos: number; semPrazo: number };
}

export async function painelDeDividas(db: Db, a: Acesso, o: { hoje: string }): Promise<PainelDeDividas> {
  exigirRelatorioFinanceiro(a);
  const todas = await dividasDe(db, o.hoje, false);
  const abertas = todas.filter((d) => !d.quitada);
  return {
    abertas,
    quitadas: todas.filter((d) => d.quitada),
    totais: {
      faltaPagarCentavos: abertas.reduce((s, d) => s + (d.faltaPagarCentavos ?? 0), 0),
      pagoNoAnoCentavos: todas.reduce((s, d) => s + d.pagoNoAnoCentavos, 0),
      jurosCentavos: abertas.reduce((s, d) => s + (d.jurosCentavos ?? 0), 0),
      semPrazo: abertas.filter((d) => d.totalParcelas == null).length,
    },
  };
}

export interface PagamentoDoImovel {
  lancamentoId: string;
  vencimento: string;
  dataPagamento: string | null;
  descricao: string;
  /** Parcela, Balão anual, ou o nome da subcategoria. */
  tipo: string;
  parcela: string | null;
  valorCentavos: number | null;
  status: StatusExibido;
  caixaNome: string;
}

export interface RelatorioDoImovel {
  ano: number;
  dividas: Divida[];
  pagamentos: PagamentoDoImovel[];
  pagoNoAnoCentavos: number;
  aPagarNoAnoCentavos: number;
  /** De qual caixa saiu o que foi pago no ano. */
  porCaixa: { caixaNome: string; totalCentavos: number }[];
}

/** Imóvel (registrado no CPF e pago pela PJ): parcelas mensais, balão e de qual caixa saiu cada pagamento. */
export async function relatorioDoImovel(db: Db, a: Acesso, o: { ano: number; hoje: string }): Promise<RelatorioDoImovel> {
  exigirRelatorioFinanceiro(a);
  if (!Number.isInteger(o.ano) || o.ano < 2000 || o.ano > 2100) throw new Error('Ano inválido.');
  const de = `${o.ano}-01-01`;
  const ate = `${o.ano}-12-31`;
  const linhas = await db
    .select({ l: lancamento, caixaNome: caixa.nome, sub: subcategoria.nome })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .innerJoin(caixa, eq(caixa.id, lancamento.caixaId))
    .leftJoin(subcategoria, eq(subcategoria.id, lancamento.subcategoriaId))
    .where(and(eq(categoria.nome, CATEGORIA_IMOVEL), eq(lancamento.tipo, 'despesa'), ne(lancamento.status, 'cancelado')))
    .orderBy(asc(lancamento.vencimento));
  // Pago conta na data do pagamento; o resto no vencimento (mesmo critério dos outros relatórios).
  const dataDe = (l: Lanc) => (l.status === 'pago' ? (l.dataPagamento ?? l.vencimento) : l.vencimento);
  const doAno = linhas.filter(({ l }) => dataDe(l) >= de && dataDe(l) <= ate);

  const pagamentos = doAno.map(({ l, caixaNome, sub }) => ({
    lancamentoId: l.id,
    vencimento: l.vencimento,
    dataPagamento: l.dataPagamento,
    descricao: l.descricao,
    tipo: sub ?? (l.tipoDespesa === 'balao_anual' ? 'Balão anual' : 'Parcela'),
    parcela: l.parcelaNumero && l.parcelaTotal ? `${l.parcelaNumero}/${l.parcelaTotal}` : null,
    valorCentavos: l.valorCentavos,
    status: statusExibido(l, o.hoje),
    caixaNome,
  }));
  const pagos = doAno.filter(({ l }) => l.status === 'pago');
  const porCaixa = new Map<string, number>();
  for (const { l, caixaNome } of pagos) porCaixa.set(caixaNome, (porCaixa.get(caixaNome) ?? 0) + (l.valorCentavos ?? 0));

  return {
    ano: o.ano,
    dividas: await dividasDe(db, o.hoje, true),
    pagamentos,
    pagoNoAnoCentavos: pagos.reduce((s, { l }) => s + (l.valorCentavos ?? 0), 0),
    aPagarNoAnoCentavos: doAno.filter(({ l }) => l.status !== 'pago').reduce((s, { l }) => s + (l.valorCentavos ?? 0), 0),
    porCaixa: [...porCaixa].map(([caixaNome, totalCentavos]) => ({ caixaNome, totalCentavos })).sort((x, y) => y.totalCentavos - x.totalCentavos),
  };
}
