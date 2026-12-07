/**
 * Minhas vendas e comissões: cada show vendido (verde) da carteira do vendedor, com o valor vendido
 * e a comissão dele. A regra padrão (percentual ou valor fixo por show) é do dono, em Usuários; o
 * vendedor pode ajustar a regra de uma venda específica. Nada aqui toca o Financeiro do dono.
 */
import { and, asc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { cliente, comissaoVenda, comissaoVendedor, evento, lancamento } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigir, type Acesso } from '@djboss/core';
import { cacheArtistico } from '@djboss/eventos';
import { menosMeses } from './localizacao';

export type FormaComissao = 'percentual' | 'fixo';
/** Percentual: pontos-base (10% = 1000). Fixo: centavos por show. */
export interface RegraComissao {
  forma: FormaComissao;
  valor: number;
}

/** Sobre o que a comissão incide: cachê artístico (padrão) ou valor total do show. */
export type BaseComissao = 'artistico' | 'total';
export const BASE_PADRAO: BaseComissao = 'artistico';

/**
 * Valor sobre o qual a comissão do vendedor incide. 'artistico' = valor total − ajuda de custo;
 * 'total' = o valor total da data. Toda comissão de vendedor passa por aqui.
 */
export function baseDaComissao(totalCentavos: number, ajudaCentavos: number, base: BaseComissao): number {
  return base === 'total' ? totalCentavos : cacheArtistico(totalCentavos, ajudaCentavos);
}

/** Comissão de uma venda: valor × % (arredondado ao centavo) ou o valor fixo por show. */
export function calcularComissao(regra: RegraComissao, valorVendidoCentavos: number): number {
  if (regra.forma === 'fixo') return regra.valor;
  return Math.round((valorVendidoCentavos * regra.valor) / 10_000);
}

const esquemaRegra = z
  .object({
    forma: z.enum(['percentual', 'fixo'], 'Escolha percentual ou valor fixo.'),
    valor: z.number('Informe o valor da comissão.').int('Valor da comissão inválido.').min(0, 'A comissão não pode ser negativa.'),
  })
  .refine((r) => r.forma === 'fixo' || r.valor <= 10_000, 'O percentual vai de 0% a 100%.');

function validarRegra(dados: unknown): RegraComissao {
  const r = esquemaRegra.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  return r.data;
}

export const REGRA_SEM_DEFINICAO: RegraComissao = { forma: 'percentual', valor: 0 };

export interface ComissaoPadrao extends RegraComissao {
  verPagamentos: boolean;
}

/** Regra padrão de um vendedor (sem cadastro: 0% e status de pagamento desligado). */
export async function comissaoPadrao(db: Db, usuarioId: string): Promise<ComissaoPadrao> {
  const [p] = await db.select().from(comissaoVendedor).where(eq(comissaoVendedor.usuarioId, usuarioId));
  return p ? { forma: p.forma, valor: p.valor, verPagamentos: p.verPagamentos } : { ...REGRA_SEM_DEFINICAO, verPagamentos: false };
}

/** Só o dono define a regra padrão de cada vendedor e se ele vê o status de pagamento das parcelas. */
export async function definirComissaoPadrao(
  db: Db,
  a: Acesso,
  usuarioId: string,
  dados: { forma: FormaComissao; valor: number; verPagamentos?: boolean },
): Promise<void> {
  if (!ehAdministrador(a)) throw new AcessoNegado('Só o dono define a comissão dos vendedores.');
  const regra = validarRegra(dados);
  const verPagamentos = dados.verPagamentos === true;
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .insert(comissaoVendedor)
      .values({ usuarioId, ...regra, verPagamentos, atualizadoPor: a.usuarioId })
      .onConflictDoUpdate({
        target: comissaoVendedor.usuarioId,
        set: { ...regra, verPagamentos, atualizadoPor: a.usuarioId, atualizadoEm: sql`now()` },
      }),
  );
}

/** Regras padrão de todos, para a tela Usuários (só o dono). */
export async function comissoesPadrao(db: Db, a: Acesso): Promise<Record<string, ComissaoPadrao>> {
  if (!ehAdministrador(a)) throw new AcessoNegado('Só o dono vê a comissão dos vendedores.');
  const linhas = await db.select().from(comissaoVendedor);
  return Object.fromEntries(linhas.map((l) => [l.usuarioId, { forma: l.forma, valor: l.valor, verPagamentos: l.verPagamentos }]));
}

/** Show vendido da própria carteira: cliente na carteira de quem pede, ou sem cliente e vendido por ele. */
const daMinhaCarteira = (usuarioId: string) =>
  or(eq(cliente.carteiraVendedorId, usuarioId), and(isNull(evento.clienteId), eq(evento.vendedorId, usuarioId)));

const esquemaBase = z.enum(['artistico', 'total'], 'Escolha a base da comissão: cachê artístico ou valor total.').optional();

export interface AjusteDaVenda {
  /** Regra própria desta venda (forma e valor juntos). Sem eles, a regra gravada não muda. */
  forma?: FormaComissao;
  valor?: number;
  /** Base desta venda. Sem ela, a base gravada não muda (numa venda sem ajuste, fica o cachê artístico). */
  base?: BaseComissao;
  /** Apaga a regra própria: a venda volta a seguir o padrão atual do vendedor (a base fica). */
  voltarAoPadrao?: boolean;
}

/**
 * Ajusta a regra e/ou a base da comissão de uma venda. A regra vale para o dono da carteira do show (ou o dono);
 * a base, só para o administrador.
 * Mudar só a base não congela a regra: forma e valor ficam nulos e a venda segue o padrão do vendedor.
 */
export async function ajustarComissaoDaVenda(db: Db, a: Acesso, eventoId: string, dados: AjusteDaVenda): Promise<void> {
  exigir(a, 'crm', 'editar');
  const [r] = await db
    .select({ id: evento.id, status: evento.status })
    .from(evento)
    .leftJoin(cliente, eq(cliente.id, evento.clienteId))
    .where(and(eq(evento.id, eventoId), vivo(evento), ehAdministrador(a) ? undefined : daMinhaCarteira(a.usuarioId)));
  if (!r) throw new AcessoNegado('Esta venda não está na sua carteira.');
  if (r.status !== 'verde') throw new Error('Só shows confirmados têm comissão.');
  // A base (artístico ou total) é decisão do dono: o vendedor vê, mas não muda.
  if (dados.base !== undefined && !ehAdministrador(a)) throw new AcessoNegado('Só o dono muda a base da comissão.');
  const b = esquemaBase.safeParse(dados.base);
  if (!b.success) throw new Error(b.error.issues.map((i) => i.message).join(' '));
  const base = b.data ? { base: b.data } : {};
  let regra: { forma: FormaComissao | null; valor: number | null } | null = null;
  if (dados.voltarAoPadrao) regra = { forma: null, valor: null };
  else if (dados.forma !== undefined || dados.valor !== undefined) regra = validarRegra({ forma: dados.forma, valor: dados.valor });
  if (!regra && !b.data) throw new Error('Nada para ajustar: informe a regra ou a base da comissão.');
  const mudanca = { ...(regra ?? {}), ...base };
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .insert(comissaoVenda)
      .values({ eventoId, forma: null, valor: null, ...mudanca, definidoPor: a.usuarioId })
      .onConflictDoUpdate({ target: comissaoVenda.eventoId, set: { ...mudanca, definidoPor: a.usuarioId, definidoEm: sql`now()` } }),
  );
}

/** Base da comissão do vendedor nesta venda, para o administrador mudar na página do show. */
export async function baseDaVendaDoShow(db: Db, a: Acesso, eventoId: string): Promise<BaseComissao> {
  if (!ehAdministrador(a)) throw new AcessoNegado('Só o dono muda a base da comissão.');
  const [r] = await db.select({ base: comissaoVenda.base }).from(comissaoVenda).where(eq(comissaoVenda.eventoId, eventoId));
  return r?.base ?? BASE_PADRAO;
}

export type PeriodoVendas = '3m' | '6m' | 'tudo';

export interface MinhaVenda {
  eventoId: string;
  data: string;
  nome: string;
  cidade: string;
  /** Valor total da data (o cachê do show, com a ajuda de custo). */
  valorCentavos: number;
  /** Ajuda de custo dentro do valor total (o vendedor já vê, é parte da venda). */
  ajudaCentavos: number;
  /** Sobre o que a comissão incide nesta venda. */
  base: BaseComissao;
  /** Valor sobre o qual a comissão foi calculada (artístico ou total). */
  baseCentavos: number;
  regra: RegraComissao;
  /** A regra veio de um ajuste nesta venda (e não do padrão). Mudar só a base não conta. */
  ajustada: boolean;
  comissaoCentavos: number;
  /** Só quando o dono liga "ver status de pagamento" para este vendedor. */
  parcelas: { pagas: number; total: number } | null;
}

export interface Totais {
  shows: number;
  vendidoCentavos: number;
  comissaoCentavos: number;
}

export interface MinhasVendas {
  padrao: RegraComissao;
  verPagamentos: boolean;
  vendas: MinhaVenda[];
  totaisMes: Totais;
  totaisAno: Totais;
}

const somar = (vs: MinhaVenda[]): Totais => ({
  shows: vs.length,
  vendidoCentavos: vs.reduce((s, v) => s + v.valorCentavos, 0),
  comissaoCentavos: vs.reduce((s, v) => s + v.comissaoCentavos, 0),
});

/** Vendas (shows confirmados) da carteira de quem está logado, com a comissão de cada uma. */
export async function vendasDaCarteira(db: Db, a: Acesso, desde: string | null): Promise<{ padrao: ComissaoPadrao; vendas: MinhaVenda[] }> {
  exigir(a, 'crm', 'ver');
  const padrao = await comissaoPadrao(db, a.usuarioId);
  const linhas = await db
    .select({ e: evento, ajuste: comissaoVenda })
    .from(evento)
    .leftJoin(cliente, eq(cliente.id, evento.clienteId))
    .leftJoin(comissaoVenda, eq(comissaoVenda.eventoId, evento.id))
    .where(
      and(
        daMinhaCarteira(a.usuarioId),
        eq(evento.status, 'verde'),
        eq(evento.semFinanceiro, false),
        vivo(evento),
        desde ? gte(evento.data, desde) : undefined,
      ),
    )
    .orderBy(asc(evento.data), asc(evento.nome));

  let pagamentos = new Map<string, { pagas: number; total: number }>();
  if (padrao.verPagamentos && linhas.length) {
    const ps = await db
      .select({
        eventoId: lancamento.eventoId,
        total: sql<number>`count(*)::int`,
        pagas: sql<number>`count(*) filter (where ${lancamento.status} = 'pago')::int`,
      })
      .from(lancamento)
      .where(
        and(
          inArray(lancamento.eventoId, linhas.map((l) => l.e.id)),
          eq(lancamento.origemEvento, 'cache'),
          sql`${lancamento.status} <> 'cancelado'`,
          vivo(lancamento),
        ),
      )
      .groupBy(lancamento.eventoId);
    pagamentos = new Map(ps.map((p) => [p.eventoId!, { pagas: p.pagas, total: p.total }]));
  }

  const vendas = linhas.map(({ e, ajuste }) => {
    const propria = ajuste?.forma != null && ajuste.valor != null;
    const regra: RegraComissao = propria ? { forma: ajuste.forma!, valor: ajuste.valor! } : { forma: padrao.forma, valor: padrao.valor };
    const valorCentavos = e.cacheCentavos ?? 0;
    const base = ajuste?.base ?? BASE_PADRAO;
    const ajudaCentavos = e.cacheCentavos == null ? 0 : e.ajudaCustoCentavos;
    const baseCentavos = baseDaComissao(valorCentavos, ajudaCentavos, base);
    return {
      eventoId: e.id,
      data: e.data,
      nome: e.nome,
      cidade: e.cidade,
      valorCentavos,
      ajudaCentavos,
      base,
      baseCentavos,
      regra,
      ajustada: propria,
      comissaoCentavos: calcularComissao(regra, baseCentavos),
      parcelas: padrao.verPagamentos ? (pagamentos.get(e.id) ?? { pagas: 0, total: 0 }) : null,
    };
  });
  return { padrao, vendas };
}

/**
 * Painel "Minhas vendas e comissões": lista do período (3 meses, 6 meses ou todo o histórico,
 * contando pela data do show, do primeiro dia do mês) e os totais do mês e do ano corrente.
 */
export async function minhasVendas(db: Db, a: Acesso, opcoes: { periodo: PeriodoVendas; hoje: string }): Promise<MinhasVendas> {
  const { periodo, hoje } = opcoes;
  const { padrao, vendas: todas } = await vendasDaCarteira(db, a, null);
  const inicioMes = `${hoje.slice(0, 7)}-01`;
  const desde = periodo === 'tudo' ? null : menosMeses(inicioMes, periodo === '3m' ? 2 : 5);
  const mes = hoje.slice(0, 7);
  const ano = hoje.slice(0, 4);
  return {
    padrao: { forma: padrao.forma, valor: padrao.valor },
    verPagamentos: padrao.verPagamentos,
    vendas: desde ? todas.filter((v) => v.data >= desde) : todas,
    totaisMes: somar(todas.filter((v) => v.data.startsWith(mes))),
    totaisAno: somar(todas.filter((v) => v.data.startsWith(ano))),
  };
}
