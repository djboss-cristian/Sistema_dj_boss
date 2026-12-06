/**
 * Simulador de consórcio da van. Só cálculo: não cria lançamento nem dívida.
 *
 * Regras (padrão até o dono decidir, ver pendencias.md):
 * - parcela = (carta × (1 + taxa de administração + fundo de reserva) − lance) ÷ prazo, mais o seguro
 *   (percentual ao mês sobre a carta);
 * - o lance é pago à vista e reduz o valor das parcelas;
 * - o reajuste anual corrige a parcela a cada 12 meses (ano 2 = parcela × (1 + reajuste), e assim por diante);
 * - "cabe no caixa": parcela até 30% da sobra média do PJ; de 30% a 50% atenção; acima de 50% não cabe.
 */
import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { simulacaoConsorcio, usuario } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { doEscopo, somarMeses } from '@djboss/financeiro';
import { exigirRelatorioFinanceiro, linhas } from './financeiro';
import { ultimoDiaDoMes } from './periodos';

const pct = (m: string) => z.number(m).min(0, m).max(100, m);

export const esquemaConsorcio = z.object({
  cartaCentavos: z.number('Informe a carta de crédito.').int().positive('Informe a carta de crédito.'),
  prazoMeses: z.number('Informe o prazo.').int('Prazo em meses inteiros.').min(6, 'Prazo: de 6 a 240 meses.').max(240, 'Prazo: de 6 a 240 meses.'),
  /** Percentuais sobre a carta, no prazo todo. */
  taxaAdministracao: pct('Taxa de administração: de 0% a 100%.'),
  fundoReserva: pct('Fundo de reserva: de 0% a 100%.'),
  /** Percentual ao mês sobre a carta. */
  seguroMensal: pct('Seguro: de 0% a 100% ao mês.').default(0),
  reajusteAnual: pct('Reajuste anual: de 0% a 100%.').default(0),
  lanceCentavos: z.number().int().min(0, 'O lance não pode ser negativo.').default(0),
  /** Comparações. */
  jurosFinanciamentoMensal: pct('Juros do financiamento: de 0% a 100% ao mês.').default(0),
  rendimentoReservaMensal: pct('Rendimento da Reserva: de 0% a 100% ao mês.').default(0),
});
export type ParametrosConsorcio = z.input<typeof esquemaConsorcio>;
type Parametros = z.infer<typeof esquemaConsorcio>;

export interface ResultadoConsorcio {
  parametros: Parametros;
  parcelaInicialCentavos: number;
  parcelaFinalCentavos: number;
  /** Parcela de cada ano do prazo (ano 1, 2...). */
  porAno: { ano: number; parcelaCentavos: number; meses: number }[];
  /** Lance + todas as parcelas. */
  custoTotalCentavos: number;
  /** Quanto se paga além da carta. */
  custoAlemDaCartaCentavos: number;
  financiamento: { parcelaCentavos: number; custoTotalCentavos: number; custoAlemDaCartaCentavos: number };
  reserva: { depositoMensalCentavos: number; totalDepositadoCentavos: number; rendimentoCentavos: number };
}

function validar(p: unknown): Parametros {
  const r = esquemaConsorcio.safeParse(p);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  const d = r.data;
  const devido = Math.round(d.cartaCentavos * (1 + (d.taxaAdministracao + d.fundoReserva) / 100));
  if (d.lanceCentavos >= devido) throw new Error('O lance precisa ser menor que o total a pagar.');
  return d;
}

export function simularConsorcio(entrada: ParametrosConsorcio): ResultadoConsorcio {
  const p = validar(entrada);
  const n = p.prazoMeses;
  const devido = Math.round(p.cartaCentavos * (1 + (p.taxaAdministracao + p.fundoReserva) / 100)) - p.lanceCentavos;
  const base = devido / n + (p.cartaCentavos * p.seguroMensal) / 100;

  const porAno: ResultadoConsorcio['porAno'] = [];
  for (let ano = 1; (ano - 1) * 12 < n; ano++) {
    porAno.push({
      ano,
      parcelaCentavos: Math.round(base * (1 + p.reajusteAnual / 100) ** (ano - 1)),
      meses: Math.min(12, n - (ano - 1) * 12),
    });
  }
  const custoTotal = p.lanceCentavos + porAno.reduce((s, a) => s + a.parcelaCentavos * a.meses, 0);

  // Financiamento (tabela Price), com o lance como entrada.
  const financiado = p.cartaCentavos - Math.min(p.lanceCentavos, p.cartaCentavos);
  const i = p.jurosFinanciamentoMensal / 100;
  const pmt = Math.round(i === 0 ? financiado / n : (financiado * i) / (1 - (1 + i) ** -n));
  const custoFin = p.lanceCentavos + pmt * n;

  // Juntar na Reserva até ter a carta no fim do prazo.
  const j = p.rendimentoReservaMensal / 100;
  const deposito = Math.round(j === 0 ? p.cartaCentavos / n : (p.cartaCentavos * j) / ((1 + j) ** n - 1));

  return {
    parametros: p,
    parcelaInicialCentavos: porAno[0]!.parcelaCentavos,
    parcelaFinalCentavos: porAno.at(-1)!.parcelaCentavos,
    porAno,
    custoTotalCentavos: custoTotal,
    custoAlemDaCartaCentavos: custoTotal - p.cartaCentavos,
    financiamento: { parcelaCentavos: pmt, custoTotalCentavos: custoFin, custoAlemDaCartaCentavos: custoFin - p.cartaCentavos },
    reserva: {
      depositoMensalCentavos: deposito,
      totalDepositadoCentavos: deposito * n,
      rendimentoCentavos: p.cartaCentavos - deposito * n,
    },
  };
}

export const LIMITE_CABE = 30;
export const LIMITE_ATENCAO = 50;
export type Encaixe = 'cabe' | 'atencao' | 'nao_cabe';

export function encaixeNoCaixa(parcelaCentavos: number, sobraMediaCentavos: number): { percentual: number | null; folgaCentavos: number; encaixe: Encaixe } {
  const folga = sobraMediaCentavos - parcelaCentavos;
  if (sobraMediaCentavos <= 0) return { percentual: null, folgaCentavos: folga, encaixe: 'nao_cabe' };
  const percentual = Math.round((parcelaCentavos / sobraMediaCentavos) * 1000) / 10;
  return { percentual, folgaCentavos: folga, encaixe: percentual <= LIMITE_CABE ? 'cabe' : percentual <= LIMITE_ATENCAO ? 'atencao' : 'nao_cabe' };
}

export const MESES_SOBRA = 6;

/**
 * Sobra média real do caixa PJ: resultado realizado (recebido − pago, compra no cartão na data da compra)
 * dos últimos 6 meses fechados, antes do mês de `hoje`. O que foi pago antes do início do controle não entra.
 */
export async function sobraMediaDoPj(db: Db, a: Acesso, hoje: string): Promise<{ meses: { mes: string; resultadoCentavos: number }[]; mediaCentavos: number }> {
  exigirRelatorioFinanceiro(a);
  const ultimo = somarMeses(`${hoje.slice(0, 7)}-01`, -1);
  const meses = Array.from({ length: MESES_SOBRA }, (_, i) => somarMeses(ultimo, i - MESES_SOBRA + 1));
  const ls = await linhas<{ mes: string; resultado: string | number }>(
    db,
    sql`select to_char(case when l.cartao_id is not null then coalesce(l.data_compra, l.vencimento) else l.data_pagamento end, 'YYYY-MM-01') as mes,
               sum(case when l.tipo = 'receita' then l.valor_centavos else -l.valor_centavos end) as resultado
        from lancamento l
        where l.tipo in ('receita', 'despesa') and l.status <> 'cancelado' and l.apagado_em is null and l.valor_centavos is not null
          and not l.antes_do_controle
          and (l.status = 'pago' or l.cartao_id is not null)
          and (case when l.cartao_id is not null then coalesce(l.data_compra, l.vencimento) else l.data_pagamento end) between ${meses[0]!} and ${ultimoDiaDoMes(ultimo)}
          ${doEscopo('pj', sql`l.caixa_id`)}
        group by 1`,
  );
  const porMes = new Map(ls.map((l) => [l.mes, Number(l.resultado)]));
  const lista = meses.map((mes) => ({ mes, resultadoCentavos: porMes.get(mes) ?? 0 }));
  return { meses: lista, mediaCentavos: Math.round(lista.reduce((s, m) => s + m.resultadoCentavos, 0) / MESES_SOBRA) };
}

export interface SimulacaoSalva {
  id: string;
  nome: string;
  parametros: Parametros;
  criadoPorNome: string;
  criadoEm: Date;
}

export async function salvarSimulacaoConsorcio(db: Db, a: Acesso, nome: string, parametros: ParametrosConsorcio): Promise<string> {
  exigirRelatorioFinanceiro(a);
  exigir(a, 'financeiro', 'editar');
  const n = nome.trim();
  if (!n) throw new Error('Dê um nome para a simulação.');
  if (n.length > 80) throw new Error('Nome: no máximo 80 caracteres.');
  const p = validar(parametros);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [r] = await tx.insert(simulacaoConsorcio).values({ nome: n, parametros: p, criadoPor: a.usuarioId }).returning({ id: simulacaoConsorcio.id });
    return r!.id;
  });
}

export async function listarSimulacoesConsorcio(db: Db, a: Acesso): Promise<SimulacaoSalva[]> {
  exigirRelatorioFinanceiro(a);
  const ls = await db
    .select({ s: simulacaoConsorcio, criadoPorNome: usuario.nome })
    .from(simulacaoConsorcio)
    .innerJoin(usuario, eq(usuario.id, simulacaoConsorcio.criadoPor))
    .where(eq(simulacaoConsorcio.ativo, true))
    .orderBy(desc(simulacaoConsorcio.criadoEm));
  return ls.map(({ s, criadoPorNome }) => ({
    id: s.id,
    nome: s.nome,
    parametros: esquemaConsorcio.parse(s.parametros),
    criadoPorNome,
    criadoEm: s.criadoEm,
  }));
}

export async function removerSimulacaoConsorcio(db: Db, a: Acesso, id: string): Promise<void> {
  exigirRelatorioFinanceiro(a);
  exigir(a, 'financeiro', 'editar');
  await executarComo(db, a.usuarioId, (tx) => tx.update(simulacaoConsorcio).set({ ativo: false }).where(eq(simulacaoConsorcio.id, id)));
}
