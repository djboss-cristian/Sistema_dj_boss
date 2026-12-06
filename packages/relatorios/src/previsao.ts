/**
 * Previsão de caixa dos próximos 6 meses (a partir do mês atual), PJ e PF separados.
 *
 * Regra (padrão; ver pendencias.md):
 * - Lançado: o que já está lançado e não foi pago, pelo vencimento (atrasado conta no mês atual),
 *   mais as faturas de cartão em aberto. Pendente de valor não entra.
 * - Histórico: média do mesmo mês nos anos anteriores (até 3). Sem esse mês no histórico, média dos
 *   últimos 3 meses fechados que tiveram movimento. No mês atual, desconta o que já entrou ou saiu.
 * - Provável: o maior entre lançado e histórico, separado para entradas e para saídas.
 * - Faixa: entradas 20% abaixo e 20% acima (as saídas ficam iguais).
 * - Saldo: parte do saldo de hoje dos caixas do escopo.
 * Transferência entre caixas do mesmo escopo não conta; entre PJ e PF, conta.
 * Exige Relatórios (ver) e Financeiro (ver).
 */
import { sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import type { Acesso } from '@djboss/core';
import { mesDe, saldosPorCaixa, somarMeses, tiposDoEscopo, type Escopo } from '@djboss/financeiro';
import { exigirRelatorioFinanceiro } from './financeiro';

export const MESES_DA_PREVISAO = 6;
const FAIXA = 0.2;

export interface EntradasSaidas {
  entradasCentavos: number;
  saidasCentavos: number;
}

export interface MesPrevisto {
  mes: string;
  lancado: EntradasSaidas;
  historico: EntradasSaidas & { base: 'ano_passado' | 'ultimos_meses' | 'sem_historico' };
  provavel: EntradasSaidas;
  saldoFinalCentavos: number;
  saldoMinimoCentavos: number;
  saldoMaximoCentavos: number;
}

export interface PrevisaoDeCaixa {
  escopo: Escopo;
  saldoInicialCentavos: number;
  meses: MesPrevisto[];
}

async function linhas<T>(db: Db, consulta: ReturnType<typeof sql>): Promise<T[]> {
  const r = (await db.execute(consulta)) as unknown as T[] | { rows: T[] };
  return Array.isArray(r) ? r : r.rows;
}

type Mov = { status: 'previsto' | 'pago'; mes: string; entrada: string | number; saida: string | number };

const media = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : 0);

export async function previsaoDeCaixa(db: Db, a: Acesso, o: { escopo: Escopo; hoje: string }): Promise<PrevisaoDeCaixa> {
  exigirRelatorioFinanceiro(a);
  const mesAtual = mesDe(o.hoje);
  const tipos = sql.join(tiposDoEscopo(o.escopo).map((t) => sql`${t}`), sql`, `);

  // Efeito de cada lançamento no caixa do escopo (mesma regra do saldo: compra no cartão não mexe
  // no caixa; quem tira o dinheiro é a fatura).
  const movimentos = await linhas<Mov>(
    db,
    sql`with m as (
          select l.status, l.tipo, l.cartao_id, l.valor_centavos as v,
                 case when l.status = 'pago' then l.data_pagamento else l.vencimento end as data,
                 co.tipo::text in (${tipos}) as origem_no,
                 coalesce(cd.tipo::text in (${tipos}), false) as destino_no
            from lancamento l
            join caixa co on co.id = l.caixa_id
            left join caixa cd on cd.id = l.caixa_destino_id
           where l.status <> 'cancelado' and l.valor_centavos is not null and not l.antes_do_controle and l.apagado_em is null
        )
        select status::text as status, to_char(data, 'YYYY-MM-01') as mes,
               sum(case when tipo = 'receita' and origem_no then v
                        when tipo = 'transferencia' and destino_no and not origem_no then v else 0 end) as entrada,
               sum(case when tipo = 'despesa' and cartao_id is null and origem_no then v
                        when tipo = 'pagamento_fatura' and origem_no then v
                        when tipo = 'transferencia' and origem_no and not destino_no then v else 0 end) as saida
          from m
         group by 1, 2
        union all
        select 'previsto', to_char(f.vencimento, 'YYYY-MM-01'), 0, sum(l.valor_centavos)
          from fatura f
          join cartao k on k.id = f.cartao_id
          join caixa ck on ck.id = k.caixa_id
          join lancamento l on l.fatura_id = f.id and l.status <> 'cancelado' and l.apagado_em is null and l.valor_centavos is not null
         where ck.tipo::text in (${tipos})
           and not exists (select 1 from lancamento p where p.fatura_paga_id = f.id and p.status <> 'cancelado' and p.apagado_em is null)
         group by 1, 2`,
  );

  const realizado = new Map<string, EntradasSaidas>();
  const lancado = new Map<string, EntradasSaidas>();
  const somar = (mapa: Map<string, EntradasSaidas>, mes: string, e: number, s: number) => {
    const x = mapa.get(mes) ?? { entradasCentavos: 0, saidasCentavos: 0 };
    x.entradasCentavos += e;
    x.saidasCentavos += s;
    mapa.set(mes, x);
  };
  for (const m of movimentos) {
    const e = Number(m.entrada);
    const s = Number(m.saida);
    if (e === 0 && s === 0) continue;
    if (m.status === 'pago') somar(realizado, m.mes, e, s);
    else somar(lancado, m.mes < mesAtual ? mesAtual : m.mes, e, s);
  }

  // Histórico: só meses fechados (antes do mês atual) que tiveram movimento.
  const fechados = (mes: string) => (mes < mesAtual ? realizado.get(mes) : undefined);
  const recentes = [1, 2, 3].map((n) => fechados(somarMeses(mesAtual, -n))).filter((x): x is EntradasSaidas => !!x);
  const historicoDe = (mes: string): MesPrevisto['historico'] => {
    const anos = [1, 2, 3].map((n) => fechados(somarMeses(mes, -12 * n))).filter((x): x is EntradasSaidas => !!x);
    const base = anos.length ? anos : recentes;
    if (!base.length) return { entradasCentavos: 0, saidasCentavos: 0, base: 'sem_historico' };
    return {
      entradasCentavos: media(base.map((x) => x.entradasCentavos)),
      saidasCentavos: media(base.map((x) => x.saidasCentavos)),
      base: anos.length ? 'ano_passado' : 'ultimos_meses',
    };
  };

  const saldoInicialCentavos = (await saldosPorCaixa(db, a, o.escopo)).reduce((s, c) => s + c.saldoCentavos, 0);
  let saldo = saldoInicialCentavos;
  let minimo = saldoInicialCentavos;
  let maximo = saldoInicialCentavos;
  const meses: MesPrevisto[] = [];
  for (let i = 0; i < MESES_DA_PREVISAO; i++) {
    const mes = somarMeses(mesAtual, i);
    const l = lancado.get(mes) ?? { entradasCentavos: 0, saidasCentavos: 0 };
    const h = historicoDe(mes);
    // No mês atual, o histórico vale só para o que ainda falta entrar ou sair.
    const jaFeito = i === 0 ? (realizado.get(mes) ?? { entradasCentavos: 0, saidasCentavos: 0 }) : { entradasCentavos: 0, saidasCentavos: 0 };
    const provavel = {
      entradasCentavos: Math.max(l.entradasCentavos, Math.max(0, h.entradasCentavos - jaFeito.entradasCentavos)),
      saidasCentavos: Math.max(l.saidasCentavos, Math.max(0, h.saidasCentavos - jaFeito.saidasCentavos)),
    };
    saldo += provavel.entradasCentavos - provavel.saidasCentavos;
    minimo += Math.round(provavel.entradasCentavos * (1 - FAIXA)) - provavel.saidasCentavos;
    maximo += Math.round(provavel.entradasCentavos * (1 + FAIXA)) - provavel.saidasCentavos;
    meses.push({ mes, lancado: l, historico: h, provavel, saldoFinalCentavos: saldo, saldoMinimoCentavos: minimo, saldoMaximoCentavos: maximo });
  }
  return { escopo: o.escopo, saldoInicialCentavos, meses };
}
