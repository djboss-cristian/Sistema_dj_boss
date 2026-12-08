import { alertaOrcamentoBp } from './configuracao';
import { eq, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { categoria, orcamento } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { tiposDoEscopo, type Escopo } from './escopo';
import { mesDe, somarDias, somarMeses } from './regras';
import { validar } from './validar';

/** db.execute devolve linhas em formatos diferentes no PGlite e no postgres-js. */
async function linhas<T>(db: Db, consulta: SQL): Promise<T[]> {
  const r = (await db.execute(consulta)) as unknown as T[] | { rows: T[] };
  return Array.isArray(r) ? r : r.rows;
}

/** Só os lançamentos dos caixas do escopo (PJ ou PF). Sem escopo: todos. */
export const doEscopo = (escopo: Escopo | undefined, coluna: SQL) =>
  escopo
    ? sql` and ${coluna} in (select id from caixa where tipo::text in (${sql.join(tiposDoEscopo(escopo).map((t) => sql`${t}`), sql`, `)}))`
    : sql``;

/**
 * Efeito de cada lançamento no caixa. Regra da fatura: compra no cartão não mexe no caixa;
 * quem tira o dinheiro é o pagamento da fatura. Pendente de valor e cancelado não contam.
 * O que foi pago antes da data de início do controle também não: já está no saldo de abertura.
 * Adiantamento de viagem: a entrega e o acerto (devolução ou complemento) mexem no caixa; os gastos feitos
 * com ele não (o dinheiro já tinha saído na entrega).
 */
export const movimentosSql = (): SQL => sql`
  select caixa_id, status, data_pagamento, vencimento,
    case
      when tipo = 'receita' then valor_centavos
      when tipo = 'despesa' and cartao_id is null then -valor_centavos
      when tipo in ('pagamento_fatura', 'transferencia') then -valor_centavos
      else 0
    end as valor
  from lancamento
  where status <> 'cancelado' and valor_centavos is not null and not antes_do_controle and apagado_em is null
    and adiantamento_id is null
  union all
  select caixa_destino_id, status, data_pagamento, vencimento, valor_centavos
  from lancamento
  where tipo = 'transferencia' and status <> 'cancelado' and not antes_do_controle and apagado_em is null
  union all
  select caixa_id, 'pago', data, data, -valor_centavos
  from adiantamento
  where apagado_em is null
  union all
  select caixa_id, 'pago', acerto_data, acerto_data,
    case acerto_tipo when 'devolucao' then acerto_valor_centavos when 'complemento' then -acerto_valor_centavos else 0 end
  from adiantamento
  where apagado_em is null and acertado_em is not null
`;

/** Saldo de abertura de cada conta, com o caixa dela (entra no saldo a partir da data). */
export const aberturasSql = (): SQL => sql`
  select ct.caixa_id, sa.data, sa.valor_centavos as valor
  from saldo_abertura sa join conta ct on ct.id = sa.conta_id
`;

export interface SaldoCaixa {
  caixaId: string;
  nome: string;
  tipo: 'operacional_pj' | 'pessoal_pf' | 'reserva';
  saldoCentavos: number;
}

/** Saldo realizado de cada caixa: saldo de abertura das contas mais o que foi pago ou recebido. */
export async function saldosPorCaixa(db: Db, acesso: Acesso, escopo?: Escopo): Promise<SaldoCaixa[]> {
  exigir(acesso, 'financeiro', 'ver');
  const r = await linhas<{ id: string; nome: string; tipo: SaldoCaixa['tipo']; saldo: string | number }>(
    db,
    sql`select c.id, c.nome, c.tipo,
          coalesce(sum(m.valor) filter (where m.status = 'pago'), 0)
            + coalesce((select sum(a.valor) from (${aberturasSql()}) a where a.caixa_id = c.id), 0) as saldo
        from caixa c left join (${movimentosSql()}) m on m.caixa_id = c.id
        where c.ativo ${doEscopo(escopo, sql`c.id`)}
        group by c.id, c.nome, c.tipo, c.criado_em
        order by c.criado_em`,
  );
  return r.map((x) => ({ caixaId: x.id, nome: x.nome, tipo: x.tipo, saldoCentavos: Number(x.saldo) }));
}

export interface CustoMensal {
  mes: string;
  totalCentavos: number;
  pendentesDeValor: number;
  porCategoria: { categoriaId: string; nome: string; totalCentavos: number; pendentes: number }[];
}

/**
 * Custo do mês por competência: todas as despesas, inclusive as compras no cartão.
 * Pagamento de fatura e transferência nunca são despesa. Pendente de valor só é contado à parte.
 */
export async function custoMensal(db: Db, acesso: Acesso, mes: string, escopo?: Escopo): Promise<CustoMensal> {
  exigir(acesso, 'financeiro', 'ver');
  const m = mesDe(mes);
  const r = await linhas<{ categoria_id: string; nome: string; total: string | number; pendentes: string | number }>(
    db,
    sql`select l.categoria_id, c.nome,
          coalesce(sum(l.valor_centavos), 0) as total,
          count(*) filter (where l.valor_centavos is null) as pendentes
        from lancamento l join categoria c on c.id = l.categoria_id
        where l.tipo = 'despesa' and l.status <> 'cancelado' and l.apagado_em is null and l.competencia = ${m} ${doEscopo(escopo, sql`l.caixa_id`)}
        group by l.categoria_id, c.nome
        order by total desc, c.nome`,
  );
  const porCategoria = r.map((x) => ({
    categoriaId: x.categoria_id,
    nome: x.nome,
    totalCentavos: Number(x.total),
    pendentes: Number(x.pendentes),
  }));
  return {
    mes: m,
    totalCentavos: porCategoria.reduce((s, c) => s + c.totalCentavos, 0),
    pendentesDeValor: porCategoria.reduce((s, c) => s + c.pendentes, 0),
    porCategoria,
  };
}

export interface CustoPeriodo extends Omit<CustoMensal, 'mes'> {
  de: string | null;
  ate: string | null;
  /** Quantos meses o período cobre (no histórico completo: do primeiro lançamento até o último). */
  meses: number;
  /** Primeiro e último mês efetivos (no histórico completo, os dos lançamentos). */
  primeiroMes: string | null;
  ultimoMes: string | null;
}

/** O mesmo custo do mês, para um período (vários meses ou o histórico completo). */
export async function custoNoPeriodo(
  db: Db,
  acesso: Acesso,
  o: { de: string | null; ate: string | null; escopo?: Escopo },
): Promise<CustoPeriodo> {
  exigir(acesso, 'financeiro', 'ver');
  const filtro = sql`${o.de ? sql` and l.competencia >= ${mesDe(o.de)}` : sql``}${o.ate ? sql` and l.competencia <= ${mesDe(o.ate)}` : sql``}`;
  const r = await linhas<{ categoria_id: string; nome: string; total: string | number; pendentes: string | number }>(
    db,
    sql`select l.categoria_id, c.nome,
          coalesce(sum(l.valor_centavos), 0) as total,
          count(*) filter (where l.valor_centavos is null) as pendentes
        from lancamento l join categoria c on c.id = l.categoria_id
        where l.tipo = 'despesa' and l.status <> 'cancelado' and l.apagado_em is null ${filtro} ${doEscopo(o.escopo, sql`l.caixa_id`)}
        group by l.categoria_id, c.nome
        order by total desc, c.nome`,
  );
  let de = o.de;
  let ate = o.ate;
  if (!de || !ate) {
    const [lim] = await linhas<{ min: string | null; max: string | null }>(
      db,
      sql`select min(l.competencia)::text as min, max(l.competencia)::text as max from lancamento l
          where l.tipo = 'despesa' and l.status <> 'cancelado' and l.apagado_em is null ${doEscopo(o.escopo, sql`l.caixa_id`)}`,
    );
    de = de ?? lim?.min ?? null;
    ate = ate ?? lim?.max ?? null;
  }
  const meses =
    de && ate ? (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7)) + 1 : 1;
  const porCategoria = r.map((x) => ({
    categoriaId: x.categoria_id,
    nome: x.nome,
    totalCentavos: Number(x.total),
    pendentes: Number(x.pendentes),
  }));
  return {
    de: o.de,
    ate: o.ate,
    primeiroMes: de,
    ultimoMes: ate,
    meses: Math.max(1, meses),
    totalCentavos: porCategoria.reduce((s, c) => s + c.totalCentavos, 0),
    pendentesDeValor: porCategoria.reduce((s, c) => s + c.pendentes, 0),
    porCategoria,
  };
}

// ---------------------------------------------------------------------------
// Fluxo de caixa
// ---------------------------------------------------------------------------

/** Faturas de cartão ainda sem pagamento: o total delas sai do caixa no vencimento. */
export const faturasAbertasSql = (): SQL => sql`
  select f.id, k.caixa_id, k.apelido, f.mes_referencia, f.vencimento, sum(l.valor_centavos) as total
  from fatura f
  join cartao k on k.id = f.cartao_id
  join lancamento l on l.fatura_id = f.id and l.status <> 'cancelado' and l.apagado_em is null
  where not exists (
    select 1 from lancamento p where p.fatura_paga_id = f.id and p.status <> 'cancelado' and p.apagado_em is null
  )
  group by f.id, k.caixa_id, k.apelido, f.mes_referencia, f.vencimento
`;

export interface MesFluxo {
  mes: string;
  entradasRealizadas: number;
  saidasRealizadas: number;
  entradasPrevistas: number;
  saidasPrevistas: number;
  /** Saldo de abertura das contas que começa neste mês (não é entrada nem saída). */
  aberturaCentavos: number;
  saldoFinal: number;
}

export interface FluxoDeCaixa {
  caixaId: string;
  saldoInicialCentavos: number;
  meses: MesFluxo[];
}

/**
 * Fluxo de caixa mês a mês: realizado (pela data de pagamento) e projetado (pelo vencimento).
 * O que está atrasado entra na projeção do mês atual. Pendente de valor não entra.
 * O saldo de abertura das contas entra no mês da data dele.
 */
export async function fluxoDeCaixa(
  db: Db,
  acesso: Acesso,
  opcoes: { caixaId: string; de: string; ate: string; hoje: string },
): Promise<FluxoDeCaixa> {
  exigir(acesso, 'financeiro', 'ver');
  const de = mesDe(opcoes.de);
  const ate = mesDe(opcoes.ate);
  const mesAtual = mesDe(opcoes.hoje);

  const movimentos = await linhas<{ status: string; data_pagamento: string | null; vencimento: string; valor: string | number }>(
    db,
    sql`select status, data_pagamento::text, vencimento::text, valor from (${movimentosSql()}) m
        where m.caixa_id = ${opcoes.caixaId} and m.valor <> 0`,
  );
  const aberturas = (
    await linhas<{ data: string; valor: string | number }>(
      db,
      sql`select data::text, valor from (${aberturasSql()}) a where a.caixa_id = ${opcoes.caixaId}`,
    )
  ).map((a) => ({ mes: mesDe(a.data), valor: Number(a.valor) }));
  const faturas = await linhas<{ vencimento: string; total: string | number }>(
    db,
    sql`select vencimento::text, total from (${faturasAbertasSql()}) f where f.caixa_id = ${opcoes.caixaId}`,
  );

  const realizados = movimentos
    .filter((m) => m.status === 'pago' && m.data_pagamento)
    .map((m) => ({ mes: mesDe(m.data_pagamento!), valor: Number(m.valor) }));
  const mesEfetivo = (vencimento: string) => (mesDe(vencimento) < mesAtual ? mesAtual : mesDe(vencimento));
  const previstos = [
    ...movimentos.filter((m) => m.status === 'previsto').map((m) => ({ mes: mesEfetivo(m.vencimento), valor: Number(m.valor) })),
    ...faturas.map((f) => ({ mes: mesEfetivo(f.vencimento), valor: -Number(f.total) })),
  ];

  const soma = (lista: { mes: string; valor: number }[], filtro: (m: string) => boolean, sinal: 1 | -1) =>
    lista.filter((x) => filtro(x.mes) && Math.sign(x.valor) === sinal).reduce((s, x) => s + Math.abs(x.valor), 0);

  const saldoInicialCentavos =
    realizados.filter((x) => x.mes < de).reduce((s, x) => s + x.valor, 0) +
    previstos.filter((x) => x.mes < de).reduce((s, x) => s + x.valor, 0) +
    aberturas.filter((x) => x.mes < de).reduce((s, x) => s + x.valor, 0);

  const meses: MesFluxo[] = [];
  let saldo = saldoInicialCentavos;
  for (let m = de; m <= ate; m = somarMeses(m, 1)) {
    const noMes = (x: string) => x === m;
    const linha = {
      mes: m,
      entradasRealizadas: soma(realizados, noMes, 1),
      saidasRealizadas: soma(realizados, noMes, -1),
      entradasPrevistas: soma(previstos, noMes, 1),
      saidasPrevistas: soma(previstos, noMes, -1),
      aberturaCentavos: aberturas.filter((x) => noMes(x.mes)).reduce((s, x) => s + x.valor, 0),
    };
    saldo +=
      linha.aberturaCentavos + linha.entradasRealizadas - linha.saidasRealizadas + linha.entradasPrevistas - linha.saidasPrevistas;
    meses.push({ ...linha, saldoFinal: saldo });
  }
  return { caixaId: opcoes.caixaId, saldoInicialCentavos, meses };
}

// ---------------------------------------------------------------------------
// Orçamento
// ---------------------------------------------------------------------------

/** Define o limite mensal da categoria. Sem valor, a categoria fica sem orçamento. */
export async function definirOrcamento(db: Db, acesso: Acesso, categoriaId: string, limiteCentavos: number | null): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const limite = validar(z.number().int().positive('Informe um limite maior que zero.').nullable(), limiteCentavos);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [cat] = await tx.select().from(categoria).where(eq(categoria.id, categoriaId));
    if (!cat || cat.tipo !== 'despesa') throw new Error('Orçamento só vale para categoria de despesa.');
    if (limite == null) {
      await tx.delete(orcamento).where(eq(orcamento.categoriaId, categoriaId));
      return;
    }
    await tx
      .insert(orcamento)
      .values({ categoriaId, limiteMensalCentavos: limite, atualizadoPor: acesso.usuarioId })
      .onConflictDoUpdate({
        target: orcamento.categoriaId,
        set: { limiteMensalCentavos: limite, atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() },
      });
  });
}

export interface AlertaOrcamento {
  categoriaId: string;
  nome: string;
  limiteCentavos: number;
  gastoCentavos: number;
  /** Percentual inteiro do limite já gasto. */
  percentual: number;
  atingido: boolean;
  /** Passou do percentual de alerta (padrão 80%), mas ainda não atingiu o limite. */
  alerta: boolean;
}

/** Gasto do mês de cada categoria com orçamento. Atingido quando o gasto chega ao limite. */
export async function alertasDeOrcamento(
  db: Db,
  acesso: Acesso,
  mes: string,
  escopo?: Escopo,
  alertaBp?: number,
): Promise<AlertaOrcamento[]> {
  exigir(acesso, 'financeiro', 'ver');
  const m = mesDe(mes);
  const limiteBp = alertaBp ?? (await alertaOrcamentoBp(db));
  const r = await linhas<{ categoria_id: string; nome: string; limite: string | number; gasto: string | number }>(
    db,
    sql`select o.categoria_id, c.nome, o.limite_mensal_centavos as limite,
          coalesce((select sum(l.valor_centavos) from lancamento l
                    where l.categoria_id = o.categoria_id and l.tipo = 'despesa'
                      and l.status <> 'cancelado' and l.apagado_em is null and l.competencia = ${m}), 0) as gasto
        from orcamento o join categoria c on c.id = o.categoria_id
        where c.ativo ${escopo ? sql`and c.escopo = ${escopo}` : sql``}`,
  );
  return r
    .map((x) => {
      const limiteCentavos = Number(x.limite);
      const gastoCentavos = Number(x.gasto);
      const atingido = gastoCentavos >= limiteCentavos;
      return {
        categoriaId: x.categoria_id,
        nome: x.nome,
        limiteCentavos,
        gastoCentavos,
        percentual: Math.floor((gastoCentavos * 100) / limiteCentavos),
        atingido,
        alerta: !atingido && gastoCentavos * 10000 >= limiteCentavos * limiteBp,
      };
    })
    .sort((a, b) => b.percentual - a.percentual || a.nome.localeCompare(b.nome));
}

// ---------------------------------------------------------------------------
// Painel do dia
// ---------------------------------------------------------------------------

export interface ItemAPagar {
  id: string;
  tipo: 'lancamento' | 'fatura';
  descricao: string;
  vencimento: string;
  valorCentavos: number;
}

export interface ResumoPainel {
  pagarAtrasadas: ItemAPagar[];
  pagarProximas: ItemAPagar[];
  receberAtrasadas: ItemAPagar[];
  receberProximas: ItemAPagar[];
  itensSemValor: number;
  orcamentosAtingidos: AlertaOrcamento[];
}

const ordenar = (a: ItemAPagar, b: ItemAPagar) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao);

/** O que o painel do dia mostra: contas atrasadas e dos próximos 7 dias, itens sem valor e orçamento. */
export async function resumoDoPainel(db: Db, acesso: Acesso, hoje: string, escopo?: Escopo, dias = 7): Promise<ResumoPainel> {
  exigir(acesso, 'financeiro', 'ver');
  const limite = somarDias(hoje, dias);
  const abertos = await linhas<{ id: string; tipo: string; descricao: string; vencimento: string; valor: string | number }>(
    db,
    // Despesa paga por outra pessoa não é conta a pagar: aparece em "A reembolsar".
    sql`select id, tipo, descricao, vencimento::text, valor_centavos as valor from lancamento
        where status = 'previsto' and valor_centavos is not null and cartao_id is null and apagado_em is null
          and pago_por_pessoa_id is null
          and tipo in ('receita', 'despesa') and vencimento <= ${limite} ${doEscopo(escopo, sql`caixa_id`)}`,
  );
  const faturas = await linhas<{ id: string; apelido: string; mes_referencia: string; vencimento: string; total: string | number }>(
    db,
    sql`select id, apelido, mes_referencia::text, vencimento::text, total from (${faturasAbertasSql()}) f
        where f.vencimento <= ${limite} ${doEscopo(escopo, sql`f.caixa_id`)}`,
  );
  const [semValor] = await linhas<{ n: string | number }>(
    db,
    sql`select count(*) as n from lancamento
        where tipo = 'despesa' and status <> 'cancelado' and apagado_em is null and valor_centavos is null and competencia <= ${mesDe(hoje)}
        ${doEscopo(escopo, sql`caixa_id`)}`,
  );

  const itens: (ItemAPagar & { receber: boolean })[] = [
    ...abertos.map((l) => ({
      id: l.id,
      tipo: 'lancamento' as const,
      descricao: l.descricao,
      vencimento: l.vencimento,
      valorCentavos: Number(l.valor),
      receber: l.tipo === 'receita',
    })),
    ...faturas.map((f) => ({
      id: f.id,
      tipo: 'fatura' as const,
      descricao: `Fatura ${f.apelido} ${f.mes_referencia.slice(5, 7)}/${f.mes_referencia.slice(0, 4)}`,
      vencimento: f.vencimento,
      valorCentavos: Number(f.total),
      receber: false,
    })),
  ];
  const sem = ({ receber: _r, ...i }: ItemAPagar & { receber: boolean }): ItemAPagar => i;
  const atrasado = (i: ItemAPagar) => i.vencimento < hoje;

  return {
    pagarAtrasadas: itens.filter((i) => !i.receber && atrasado(i)).map(sem).sort(ordenar),
    pagarProximas: itens.filter((i) => !i.receber && !atrasado(i)).map(sem).sort(ordenar),
    receberAtrasadas: itens.filter((i) => i.receber && atrasado(i)).map(sem).sort(ordenar),
    receberProximas: itens.filter((i) => i.receber && !atrasado(i)).map(sem).sort(ordenar),
    itensSemValor: Number(semValor?.n ?? 0),
    orcamentosAtingidos: (await alertasDeOrcamento(db, acesso, hoje, escopo)).filter((a) => a.atingido),
  };
}
