/**
 * DRE (demonstração do resultado) de um caixa, PJ ou PF, por competência.
 * Receitas − custos dos shows = resultado bruto; − despesas = resultado do período.
 * Custos: despesas ligadas a um show (ou lançadas "por evento"). Despesas: as demais.
 * Compra no cartão entra na competência dela; pagamento de fatura e transferência nunca entram.
 * Pendente de valor e cancelado não entram (os sem valor são contados à parte).
 */
import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { exigir, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';
import { somarMeses } from './regras';
import { doEscopo } from './visoes';

async function linhas<T>(db: Db, consulta: SQL): Promise<T[]> {
  const r = (await db.execute(consulta)) as unknown as T[] | { rows: T[] };
  return Array.isArray(r) ? r : r.rows;
}

export type GrupoDre = 'receita' | 'custo' | 'despesa';

export interface LinhaDre {
  categoriaId: string;
  nome: string;
  totalCentavos: number;
}

export interface MesDre {
  mes: string;
  receitasCentavos: number;
  custosCentavos: number;
  despesasCentavos: number;
  resultadoCentavos: number;
}

export interface Dre {
  escopo: Escopo;
  de: string | null;
  ate: string | null;
  receitas: LinhaDre[];
  custos: LinhaDre[];
  despesas: LinhaDre[];
  receitasCentavos: number;
  custosCentavos: number;
  resultadoBrutoCentavos: number;
  despesasCentavos: number;
  resultadoCentavos: number;
  /** Resultado ÷ receitas, em pontos-base. Sem receita: null. */
  margemBp: number | null;
  semValor: number;
  meses: MesDre[];
}

/** Totais puros a partir das linhas agrupadas (testável sem banco). */
export function montarDre(
  escopo: Escopo,
  de: string | null,
  ate: string | null,
  agrupado: { grupo: GrupoDre; categoriaId: string; nome: string; mes: string; total: number }[],
  semValor: number,
): Dre {
  const porCategoria = (g: GrupoDre): LinhaDre[] => {
    const mapa = new Map<string, LinhaDre>();
    for (const l of agrupado.filter((x) => x.grupo === g)) {
      const atual = mapa.get(l.categoriaId) ?? { categoriaId: l.categoriaId, nome: l.nome, totalCentavos: 0 };
      atual.totalCentavos += l.total;
      mapa.set(l.categoriaId, atual);
    }
    return [...mapa.values()].sort((a, b) => b.totalCentavos - a.totalCentavos || a.nome.localeCompare(b.nome, 'pt-BR'));
  };
  const soma = (ls: LinhaDre[]) => ls.reduce((s, l) => s + l.totalCentavos, 0);
  const receitas = porCategoria('receita');
  const custos = porCategoria('custo');
  const despesas = porCategoria('despesa');
  const receitasCentavos = soma(receitas);
  const custosCentavos = soma(custos);
  const despesasCentavos = soma(despesas);
  const resultadoCentavos = receitasCentavos - custosCentavos - despesasCentavos;

  const mesesComDado = [...new Set(agrupado.map((x) => x.mes))].sort();
  const inicio = de ?? mesesComDado[0] ?? null;
  const fim = ate ?? mesesComDado.at(-1) ?? null;
  const meses: MesDre[] = [];
  if (inicio && fim) {
    for (let m = inicio; m <= fim; m = somarMeses(m, 1)) {
      const doMes = (g: GrupoDre) => agrupado.filter((x) => x.mes === m && x.grupo === g).reduce((s, x) => s + x.total, 0);
      const r = doMes('receita');
      const c = doMes('custo');
      const d = doMes('despesa');
      meses.push({ mes: m, receitasCentavos: r, custosCentavos: c, despesasCentavos: d, resultadoCentavos: r - c - d });
      if (meses.length > 240) break;
    }
  }
  return {
    escopo,
    de,
    ate,
    receitas,
    custos,
    despesas,
    receitasCentavos,
    custosCentavos,
    resultadoBrutoCentavos: receitasCentavos - custosCentavos,
    despesasCentavos,
    resultadoCentavos,
    margemBp: receitasCentavos > 0 ? Math.trunc((resultadoCentavos * 10_000) / receitasCentavos) : null,
    semValor,
    meses,
  };
}

export async function dre(db: Db, acesso: Acesso, o: { escopo: Escopo; de: string | null; ate: string | null }): Promise<Dre> {
  exigir(acesso, 'financeiro', 'ver');
  const periodo = sql`${o.de ? sql` and l.competencia >= ${o.de}` : sql``}${o.ate ? sql` and l.competencia <= ${o.ate}` : sql``}`;
  const agrupado = await linhas<{ grupo: GrupoDre; categoria_id: string; nome: string; mes: string; total: string | number }>(
    db,
    sql`select
          case when l.tipo = 'receita' then 'receita'
               when l.evento_id is not null or l.tipo_despesa = 'por_evento' then 'custo'
               else 'despesa' end as grupo,
          l.categoria_id, c.nome, l.competencia::text as mes, sum(l.valor_centavos) as total
        from lancamento l join categoria c on c.id = l.categoria_id
        where l.tipo in ('receita', 'despesa') and l.status <> 'cancelado' and l.apagado_em is null and l.valor_centavos is not null
          ${periodo} ${doEscopo(o.escopo, sql`l.caixa_id`)}
        group by 1, l.categoria_id, c.nome, l.competencia`,
  );
  const [sv] = await linhas<{ n: string | number }>(
    db,
    sql`select count(*) as n from lancamento l
        where l.tipo = 'despesa' and l.status <> 'cancelado' and l.apagado_em is null and l.valor_centavos is null ${periodo} ${doEscopo(o.escopo, sql`l.caixa_id`)}`,
  );
  return montarDre(
    o.escopo,
    o.de,
    o.ate,
    agrupado.map((x) => ({ grupo: x.grupo, categoriaId: x.categoria_id, nome: x.nome, mes: x.mes, total: Number(x.total) })),
    Number(sv?.n ?? 0),
  );
}
