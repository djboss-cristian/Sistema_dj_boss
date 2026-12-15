import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { lancamento, transacaoBancaria, cupom } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import { caixasDoEscopo, type Escopo } from './escopo';
import { listarTransacoes } from './importacao';

export interface PendenciaItem {
  id: string;
  descricao: string;
  detalhe?: string;
  href?: string;
  valorCentavos?: number | null;
}

export interface PendenciasFinanceiro {
  semValor: PendenciaItem[];
  semCategoria: PendenciaItem[];
  naoConciliados: PendenciaItem[];
  cuponsParaConfirmar: PendenciaItem[];
  totais: { semValor: number; semCategoria: number; naoConciliados: number; cupons: number };
}

export async function pendenciasFinanceiro(
  db: Db,
  acesso: Acesso,
  o: { escopo: Escopo },
): Promise<PendenciasFinanceiro> {
  exigir(acesso, 'financeiro', 'ver');
  const caixas = await caixasDoEscopo(db, o.escopo);
  const inCaixas = caixas.length ? inArray(lancamento.caixaId, caixas) : sql`false`;

  // 1. Sem valor
  const semValorRows = await db
    .select({ id: lancamento.id, descricao: lancamento.descricao, competencia: lancamento.competencia, vencimento: lancamento.vencimento })
    .from(lancamento)
    .where(and(inCaixas, eq(lancamento.tipo, 'despesa'), eq(lancamento.status, 'previsto'), vivo(lancamento), isNull(lancamento.valorCentavos)))
    .orderBy(asc(lancamento.vencimento))
    .limit(50);
  const semValor = semValorRows.map((r) => ({ id: r.id, descricao: r.descricao, detalhe: `Vence ${r.vencimento}`, href: `/financeiro/lancamentos/${r.id}`, valorCentavos: null }));

  // 2. Sem categoria (receita/despesa ativos sem categoriaId)
  const semCatRows = await db
    .select({ id: lancamento.id, descricao: lancamento.descricao, tipo: lancamento.tipo, vencimento: lancamento.vencimento })
    .from(lancamento)
    .where(and(inCaixas, vivo(lancamento), isNull(lancamento.categoriaId), sql`${lancamento.tipo} in ('receita','despesa')`))
    .orderBy(asc(lancamento.vencimento))
    .limit(50);
  const semCategoria = semCatRows.map((r) => ({ id: r.id, descricao: r.descricao, detalhe: `${r.tipo} · vence ${r.vencimento}`, href: `/financeiro/lancamentos/${r.id}` }));

  // 3. Não conciliados: movimentos do banco pendentes sem lançamento ligado
  const movs = (await listarTransacoes(db, acesso, { escopo: o.escopo, classe: 'pendente', abertas: true })).filter((t) => !t.cartaoId && !t.finalCartao);
  const naoConciliados = movs.slice(0, 50).map((t) => ({ id: t.id, descricao: t.descricao, detalhe: `${t.data} · ${t.classe}`, href: '/financeiro/conciliacao', valorCentavos: t.valorCentavos }));

  // 4. Cupons para confirmar
  const cupons = await db
    .select({ id: cupom.id, estabelecimento: sql<string | null>`${cupom.leitura} ->> 'estabelecimento'`, criadoEm: cupom.criadoEm })
    .from(cupom)
    .where(eq(cupom.situacao, 'para_confirmar'))
    .orderBy(asc(cupom.criadoEm))
    .limit(50);
  const cuponsParaConfirmar = cupons.map((c) => ({ id: c.id, descricao: c.estabelecimento ?? 'Cupom sem estabelecimento', detalhe: 'Aguardando confirmação', href: `/financeiro/cupons/${c.id}` }));

  // Contagens completas (sem o limit de 50)
  const [c1] = await db.select({ n: sql<number>`count(*)::int` }).from(lancamento).where(and(inCaixas, eq(lancamento.tipo, 'despesa'), eq(lancamento.status, 'previsto'), vivo(lancamento), isNull(lancamento.valorCentavos)));
  const [c2] = await db.select({ n: sql<number>`count(*)::int` }).from(lancamento).where(and(inCaixas, vivo(lancamento), isNull(lancamento.categoriaId), sql`${lancamento.tipo} in ('receita','despesa')`));
  const [c3] = await db.select({ n: sql<number>`count(*)::int` }).from(cupom).where(eq(cupom.situacao, 'para_confirmar'));
  return {
    semValor,
    semCategoria,
    naoConciliados,
    cuponsParaConfirmar,
    totais: {
      semValor: Number(c1?.n ?? 0),
      semCategoria: Number(c2?.n ?? 0),
      naoConciliados: movs.length,
      cupons: Number(c3?.n ?? 0),
    },
  };
}