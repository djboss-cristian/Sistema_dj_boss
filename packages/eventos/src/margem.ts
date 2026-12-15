import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { configuracao, evento, lancamento, pessoa } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import { calcularImposto, mesDe, regimeDoBanco, somarMeses } from '@djboss/financeiro';
import { gastosDoShowSemAcesso } from './gastos-show';
import { calcularMargem, classificarMargem, comissaoDoShow, ratear, type ClasseMargem } from './regras';

/** Despesas que formam o custo fixo do mês (inclui o imóvel). */
const TIPOS_FIXOS = ['fixa_mensal', 'fixa_prazo', 'parcelada', 'balao_anual'] as const;
const MARCADOR_PADRAO = { boaBp: 6000, ressalvaBp: 5000 };

/** Custo fixo do mês: despesas geradas por despesa fixa, com valor. As sem valor são contadas à parte. */
export async function custoFixoDoMes(db: Db, a: Acesso, mes: string): Promise<{ totalCentavos: number; semValor: number }> {
  exigir(a, 'financeiro', 'ver');
  const [r] = await db
    .select({
      total: sql<string>`coalesce(sum(${lancamento.valorCentavos}), 0)`,
      semValor: sql<string>`count(*) filter (where ${lancamento.valorCentavos} is null)`,
    })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.tipo, 'despesa'),
        inArray(lancamento.tipoDespesa, [...TIPOS_FIXOS]),
        eq(lancamento.competencia, mesDe(mes)),
        ne(lancamento.status, 'cancelado'),
        vivo(lancamento),
      ),
    );
  return { totalCentavos: Number(r!.total), semValor: Number(r!.semValor) };
}

async function marcador(db: Db): Promise<{ boaBp: number; ressalvaBp: number }> {
  const [c] = await db.select().from(configuracao).where(eq(configuracao.chave, 'marcador_simulador'));
  const v = c?.valor as { boaBp?: number; ressalvaBp?: number } | null | undefined;
  return v?.boaBp && v?.ressalvaBp ? { boaBp: v.boaBp, ressalvaBp: v.ressalvaBp } : MARCADOR_PADRAO;
}

/** Alíquota de imposto da Configuração. Sem alíquota: null (o imposto não é calculado). */
async function aliquotaImposto(db: Db): Promise<number | null> {
  const [c] = await db.select().from(configuracao).where(eq(configuracao.chave, 'aliquota_imposto'));
  const v = c?.valor as { aliquotaBp?: number | null } | null | undefined;
  return v?.aliquotaBp ?? null;
}

async function regimeDoArtista(db: Db, artistaId: string | null): Promise<import('@djboss/financeiro').RegimeTributario> {
  if (!artistaId) return null;
  const [p] = await db.select({ regime: pessoa.regimeTributario }).from(pessoa).where(and(eq(pessoa.id, artistaId), vivo(pessoa)));
  return regimeDoBanco(p?.regime ?? null);
}

export interface ContextoDeMargem {
  custoFixoCentavos: number;
  /** Despesa fixa sem valor no mês: o rateio fica menor do que deveria. */
  rateioIncompleto: boolean;
  /** Shows do mês (verdes e amarelos) já na agenda. */
  showsNoMes: number;
  aliquotaImpostoBp: number | null;
  /** Regime tributário do artista (quando conhecido). Null = usa alíquota da agência. */
  regimeTributario?: import('@djboss/financeiro').RegimeTributario | null;
  marcador: { boaBp: number; ressalvaBp: number };
}

/** O que o simulador precisa para a análise interna de um show ainda não marcado, no mês da data. */
export async function contextoDeMargem(db: Db, a: Acesso, data: string): Promise<ContextoDeMargem> {
  exigir(a, 'financeiro', 'ver');
  const mes = mesDe(data);
  const fixo = await custoFixoDoMes(db, a, mes);
  const [shows] = await db
    .select({ n: sql<string>`count(*)` })
    .from(evento)
    .where(and(ne(evento.status, 'cinza'), vivo(evento), sql`${evento.data} >= ${mes} and ${evento.data} < ${somarMeses(mes, 1)}`));
  return {
    custoFixoCentavos: fixo.totalCentavos,
    rateioIncompleto: fixo.semValor > 0,
    showsNoMes: Number(shows!.n),
    aliquotaImpostoBp: await aliquotaImposto(db),
    marcador: await marcador(db),
  };
}

export interface MargemDoEvento {
  cacheCentavos: number;
  comissaoCentavos: number;
  /** Pontos-base da Configuração; null = imposto não configurado. */
  aliquotaImpostoBp: number | null;
  impostoCentavos: number;
  custosCentavos: number;
  custoFixoCentavos: number;
  showsNoMes: number;
  rateioCentavos: number | null;
  liquidoCentavos: number;
  resultadoCentavos: number;
  margemBp: number;
  classe: ClasseMargem;
  /** Há despesa fixa sem valor no mês: o rateio está menor do que deveria. */
  rateioIncompleto: boolean;
  custos: { id: string; descricao: string; valorCentavos: number | null }[];
}

/** Margem do show. Sem cachê (reserva sem valor, cancelado sem cachê): null. */
export async function margemDoEvento(db: Db, a: Acesso, eventoId: string): Promise<MargemDoEvento | null> {
  exigir(a, 'financeiro', 'ver');
  const [e] = await db.select().from(evento).where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!e) throw new Error('Show não encontrado.');
  if (e.cacheCentavos == null) return null;

  // Custos diretos do show mais a parte dele nos gastos divididos (rateio). Gasto com rateio conta só pelas partes.
  const custos = (await gastosDoShowSemAcesso(db, eventoId)).map((g) => ({
    id: g.lancamentoId,
    descricao: g.origem === 'rateio' ? `${g.descricao} (parte do show)` : g.descricao,
    valorCentavos: g.valorCentavos,
  }));
  const custosCentavos = custos.reduce((s, c) => s + (c.valorCentavos ?? 0), 0);

  // Comissão gravada (somando as parcelas); sem lançamento, a calculada sobre o cachê artístico.
  const [comissaoGravada] = await db
    .select({ v: sql<string | null>`sum(${lancamento.valorCentavos})` })
    .from(lancamento)
    .where(and(eq(lancamento.eventoId, eventoId), eq(lancamento.origemEvento, 'comissao'), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
  const comissao =
    comissaoGravada?.v != null ? Number(comissaoGravada.v) : comissaoDoShow(e.cacheCentavos, e.ajudaCustoCentavos, e.comissaoBp);

  const mes = mesDe(e.data);
  const fixo = await custoFixoDoMes(db, a, mes);
  const [shows] = await db
    .select({ n: sql<string>`count(*)` })
    .from(evento)
    .where(and(ne(evento.status, 'cinza'), vivo(evento), sql`${evento.data} >= ${mes} and ${evento.data} < ${somarMeses(mes, 1)}`));
  const showsNoMes = Number(shows!.n);
  const rateioCentavos = ratear(fixo.totalCentavos, showsNoMes);
  const aliquotaImpostoBp = await aliquotaImposto(db);
  const regimeTributario = await regimeDoArtista(db, e.artistaId ?? null);
  // Imposto por regime do artista; sem regime, cai na alíquota da agência (fallback).
  const imp = calcularImposto(regimeTributario, { faturamentoCentavos: e.cacheCentavos, aliquotaAgenciaBp: aliquotaImpostoBp });
  const impostoCentavos = imp.impostoCentavos;
  const m = calcularMargem({ cacheCentavos: e.cacheCentavos, comissaoCentavos: comissao, custosCentavos, rateioCentavos, impostoCentavos });

  return {
    cacheCentavos: e.cacheCentavos,
    comissaoCentavos: comissao,
    aliquotaImpostoBp,
    impostoCentavos,
    custosCentavos,
    custoFixoCentavos: fixo.totalCentavos,
    showsNoMes,
    rateioCentavos,
    ...m,
    classe: classificarMargem(m.margemBp, await marcador(db)),
    rateioIncompleto: fixo.semValor > 0,
    custos,
  };
}
