/**
 * Relatórios financeiros: dia, semana ou mês com comparação, e os 12 meses lado a lado.
 *
 * Mesmos critérios do DRE, com a data de cada movimento:
 * - compra no cartão conta na data da compra (e já como realizada); o pagamento da fatura nunca entra;
 * - pago conta na data do pagamento; o resto (previsto, atrasado) na data de vencimento;
 * - transferência, cancelado e despesa sem valor não entram (os sem valor são contados à parte);
 * - PJ e PF sempre separados.
 * Exige Relatórios financeiros (ver) e Financeiro (ver): podeVerRelatorioFinanceiro.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { AcessoNegado, podeVerRelatorioFinanceiro, type Acesso } from '@djboss/core';
import { doEscopo, somarMeses, type Escopo } from '@djboss/financeiro';
import { intervaloDe, ultimoDiaDoMes, type Granularidade, type Intervalo, type IntervaloComparado } from './periodos';

export async function linhas<T>(db: Db, consulta: SQL): Promise<T[]> {
  const r = (await db.execute(consulta)) as unknown as T[] | { rows: T[] };
  return Array.isArray(r) ? r : r.rows;
}

export function exigirRelatorioFinanceiro(a: Acesso) {
  if (!podeVerRelatorioFinanceiro(a)) throw new AcessoNegado();
}

/** Data do movimento para os relatórios (ver o comentário do arquivo). */
const DATA_MOVIMENTO = sql`(case when l.cartao_id is not null then coalesce(l.data_compra, l.vencimento)
                                 when l.status = 'pago' then l.data_pagamento
                                 else l.vencimento end)`;
const REALIZADO = sql`(l.status = 'pago' or l.cartao_id is not null)`;
const VALE = sql`l.tipo in ('receita', 'despesa') and l.status <> 'cancelado' and l.apagado_em is null and l.valor_centavos is not null`;

export interface Totais {
  entradasCentavos: number;
  /** Parte das entradas que ainda não foi recebida. */
  entradasPrevistasCentavos: number;
  saidasCentavos: number;
  /** Parte das saídas que ainda não foi paga. */
  saidasPrevistasCentavos: number;
  resultadoCentavos: number;
}

export interface LinhaCategoria {
  categoriaId: string;
  nome: string;
  tipo: 'receita' | 'despesa';
  atualCentavos: number;
  anteriorCentavos: number;
  anoPassadoCentavos: number;
}

export interface RelatorioDoPeriodo {
  escopo: Escopo;
  granularidade: Granularidade;
  intervalo: IntervaloComparado;
  atual: Totais;
  anterior: Totais;
  anoPassado: Totais;
  categorias: LinhaCategoria[];
  /** Despesas sem valor no período: ficam fora dos totais. */
  semValor: number;
}

type Agrupado = { tipo: 'receita' | 'despesa'; categoria_id: string; nome: string; realizado: boolean; total: string | number };

async function agrupar(db: Db, escopo: Escopo, i: Intervalo): Promise<Agrupado[]> {
  return linhas<Agrupado>(
    db,
    sql`select l.tipo, l.categoria_id, c.nome, ${REALIZADO} as realizado, sum(l.valor_centavos) as total
        from lancamento l join categoria c on c.id = l.categoria_id
        where ${VALE} and ${DATA_MOVIMENTO} between ${i.de} and ${i.ate} ${doEscopo(escopo, sql`l.caixa_id`)}
        group by 1, 2, 3, 4`,
  );
}

export function totalizar(ls: { tipo: 'receita' | 'despesa'; realizado: boolean; total: number }[]): Totais {
  const soma = (tipo: 'receita' | 'despesa', previsto?: boolean) =>
    ls.filter((l) => l.tipo === tipo && (previsto == null || l.realizado === !previsto)).reduce((s, l) => s + l.total, 0);
  const entradas = soma('receita');
  const saidas = soma('despesa');
  return {
    entradasCentavos: entradas,
    entradasPrevistasCentavos: soma('receita', true),
    saidasCentavos: saidas,
    saidasPrevistasCentavos: soma('despesa', true),
    resultadoCentavos: entradas - saidas,
  };
}

const normalizar = (ls: Agrupado[]) => ls.map((l) => ({ ...l, realizado: l.realizado === true || String(l.realizado) === 't', total: Number(l.total) }));

export async function relatorioDoPeriodo(
  db: Db,
  a: Acesso,
  o: { escopo: Escopo; granularidade: Granularidade; referencia: string },
): Promise<RelatorioDoPeriodo> {
  exigirRelatorioFinanceiro(a);
  const intervalo = intervaloDe(o.granularidade, o.referencia);
  const [atual, anterior, anoPassado] = (
    await Promise.all([agrupar(db, o.escopo, intervalo), agrupar(db, o.escopo, intervalo.anterior), agrupar(db, o.escopo, intervalo.anoPassado)])
  ).map(normalizar);

  const categorias = new Map<string, LinhaCategoria>();
  const somar = (ls: typeof atual, campo: 'atualCentavos' | 'anteriorCentavos' | 'anoPassadoCentavos') => {
    for (const l of ls!) {
      const chave = `${l.tipo}:${l.categoria_id}`;
      const linha = categorias.get(chave) ?? {
        categoriaId: l.categoria_id,
        nome: l.nome,
        tipo: l.tipo,
        atualCentavos: 0,
        anteriorCentavos: 0,
        anoPassadoCentavos: 0,
      };
      linha[campo] += l.total;
      categorias.set(chave, linha);
    }
  };
  somar(atual, 'atualCentavos');
  somar(anterior, 'anteriorCentavos');
  somar(anoPassado, 'anoPassadoCentavos');

  const [sv] = await linhas<{ n: string | number }>(
    db,
    sql`select count(*) as n from lancamento l
        where l.tipo = 'despesa' and l.status <> 'cancelado' and l.apagado_em is null and l.valor_centavos is null
          and l.vencimento between ${intervalo.de} and ${intervalo.ate} ${doEscopo(o.escopo, sql`l.caixa_id`)}`,
  );

  return {
    escopo: o.escopo,
    granularidade: o.granularidade,
    intervalo,
    atual: totalizar(atual!),
    anterior: totalizar(anterior!),
    anoPassado: totalizar(anoPassado!),
    categorias: [...categorias.values()].sort(
      (x, y) => (x.tipo === y.tipo ? 0 : x.tipo === 'receita' ? -1 : 1) || y.atualCentavos - x.atualCentavos || x.nome.localeCompare(y.nome, 'pt-BR'),
    ),
    semValor: Number(sv?.n ?? 0),
  };
}

export interface MesResumido {
  mes: string;
  entradasCentavos: number;
  saidasCentavos: number;
  resultadoCentavos: number;
}

export interface MesAMes {
  escopo: Escopo;
  meses: MesResumido[];
  /** Uma linha por categoria, com um valor para cada mês (na mesma ordem de `meses`). */
  categorias: { categoriaId: string; nome: string; tipo: 'receita' | 'despesa'; valores: number[]; totalCentavos: number }[];
}

/** Os últimos `quantidade` meses terminando em `ate` (primeiro dia do mês). */
export async function mesAMes(db: Db, a: Acesso, o: { escopo: Escopo; ate: string; quantidade?: number }): Promise<MesAMes> {
  exigirRelatorioFinanceiro(a);
  const n = Math.min(Math.max(o.quantidade ?? 12, 1), 36);
  const meses = Array.from({ length: n }, (_, i) => somarMeses(o.ate, i - n + 1));
  const ls = await linhas<{ mes: string; tipo: 'receita' | 'despesa'; categoria_id: string; nome: string; total: string | number }>(
    db,
    sql`select to_char(${DATA_MOVIMENTO}, 'YYYY-MM-01') as mes, l.tipo, l.categoria_id, c.nome, sum(l.valor_centavos) as total
        from lancamento l join categoria c on c.id = l.categoria_id
        where ${VALE} and ${DATA_MOVIMENTO} between ${meses[0]!} and ${ultimoDiaDoMes(o.ate)} ${doEscopo(o.escopo, sql`l.caixa_id`)}
        group by 1, 2, 3, 4`,
  );
  const indice = new Map(meses.map((m, i) => [m, i]));
  const resumo: MesResumido[] = meses.map((mes) => ({ mes, entradasCentavos: 0, saidasCentavos: 0, resultadoCentavos: 0 }));
  const categorias = new Map<string, MesAMes['categorias'][number]>();
  for (const l of ls) {
    const i = indice.get(l.mes);
    if (i == null) continue;
    const v = Number(l.total);
    if (l.tipo === 'receita') resumo[i]!.entradasCentavos += v;
    else resumo[i]!.saidasCentavos += v;
    const chave = `${l.tipo}:${l.categoria_id}`;
    const linha = categorias.get(chave) ?? { categoriaId: l.categoria_id, nome: l.nome, tipo: l.tipo, valores: meses.map(() => 0), totalCentavos: 0 };
    linha.valores[i]! += v;
    linha.totalCentavos += v;
    categorias.set(chave, linha);
  }
  for (const m of resumo) m.resultadoCentavos = m.entradasCentavos - m.saidasCentavos;
  return {
    escopo: o.escopo,
    meses: resumo,
    categorias: [...categorias.values()].sort(
      (x, y) => (x.tipo === y.tipo ? 0 : x.tipo === 'receita' ? -1 : 1) || y.totalCentavos - x.totalCentavos || x.nome.localeCompare(y.nome, 'pt-BR'),
    ),
  };
}
