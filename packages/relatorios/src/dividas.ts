/**
 * Painel de dívidas: tudo que é parcelado, com prazo ou balão anual, lido das despesas recorrentes
 * e dos lançamentos que elas geram. O imóvel é uma despesa fixa comum (categoria "Imóvel") e entra
 * aqui como qualquer outra. Só lê. Exige Relatórios (ver) e Financeiro (ver).
 */
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { caixa, despesaModelo, lancamento } from '@djboss/db/schema';
import type { Acesso } from '@djboss/core';
import { escopoDoTipoCaixa, ocorrenciasDoModelo, somarMeses, type DespesaModelo, type Escopo } from '@djboss/financeiro';
import { exigirRelatorioFinanceiro } from './financeiro';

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

async function dividasDe(db: Db, hoje: string): Promise<Divida[]> {
  const modelos = await db
    .select({ m: despesaModelo, caixaNome: caixa.nome, caixaTipo: caixa.tipo })
    .from(despesaModelo)
    .innerJoin(caixa, eq(caixa.id, despesaModelo.caixaId))
    .where(vivo(despesaModelo))
    .orderBy(asc(despesaModelo.descricao));
  const escolhidos = modelos.filter((x) => (TIPOS_DIVIDA as readonly string[]).includes(x.m.tipo));
  if (!escolhidos.length) return [];
  const lancs = await db
    .select()
    .from(lancamento)
    .where(and(inArray(lancamento.despesaModeloId, escolhidos.map((x) => x.m.id)), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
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
  const todas = await dividasDe(db, o.hoje);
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

