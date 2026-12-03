/**
 * Metas do vendedor: o dono cria (valor vendido, comissão ou número de shows; mensal ou anual);
 * o vendedor vê só as dele, com o progresso calculado das próprias vendas.
 */
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { metaVendedor, usuario } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigir, type Acesso } from '@djboss/core';
import { vendasDaCarteira, type MinhaVenda } from './comissoes';

export type TipoMeta = 'valor_vendido' | 'comissao' | 'shows';
export type PeriodoMeta = 'mensal' | 'anual';

const esquemaMeta = z.object({
  vendedorId: z.uuid('Escolha o vendedor.'),
  tipo: z.enum(['valor_vendido', 'comissao', 'shows'], 'Escolha o tipo da meta.'),
  alvo: z.number('Informe o alvo da meta.').int('Alvo inválido.').positive('O alvo precisa ser maior que zero.'),
  periodo: z.enum(['mensal', 'anual'], 'Escolha mensal ou anual.'),
  /** Qualquer dia do mês (mensal) ou do ano (anual): guarda o primeiro dia. */
  referencia: z.string().regex(/^\d{4}(-(0[1-9]|1[0-2])(-\d{2})?)?$/, 'Informe o mês ou o ano da meta.'),
}).refine((d) => d.periodo === 'anual' || d.referencia.length >= 7, { message: 'Informe o mês da meta.' });
export type DadosMeta = z.input<typeof esquemaMeta>;

export async function criarMetaVendedor(db: Db, a: Acesso, dados: DadosMeta): Promise<string> {
  if (!ehAdministrador(a)) throw new AcessoNegado('Só o dono cria metas.');
  const r = esquemaMeta.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  const d = r.data;
  const [v] = await db.select({ ativo: usuario.ativo }).from(usuario).where(eq(usuario.id, d.vendedorId));
  if (!v?.ativo) throw new Error('Vendedor não encontrado.');
  const referencia = d.periodo === 'anual' ? `${d.referencia.slice(0, 4)}-01-01` : `${d.referencia.slice(0, 7)}-01`;
  return executarComo(db, a.usuarioId, async (tx) => {
    const [m] = await tx
      .insert(metaVendedor)
      .values({ vendedorId: d.vendedorId, tipo: d.tipo, alvo: d.alvo, periodo: d.periodo, referencia, criadoPor: a.usuarioId })
      .returning({ id: metaVendedor.id });
    return m!.id;
  });
}

export async function desativarMetaVendedor(db: Db, a: Acesso, metaId: string): Promise<void> {
  if (!ehAdministrador(a)) throw new AcessoNegado('Só o dono remove metas.');
  await executarComo(db, a.usuarioId, (tx) => tx.update(metaVendedor).set({ ativo: false }).where(eq(metaVendedor.id, metaId)));
}

export interface MetaCadastrada {
  id: string;
  vendedorId: string;
  tipo: TipoMeta;
  alvo: number;
  periodo: PeriodoMeta;
  referencia: string;
  concluida: boolean;
}

/** Metas de todos os vendedores, para a tela Usuários (só o dono). */
export async function metasDosVendedores(db: Db, a: Acesso): Promise<MetaCadastrada[]> {
  if (!ehAdministrador(a)) throw new AcessoNegado('Só o dono vê as metas de todos.');
  const linhas = await db.select().from(metaVendedor).where(eq(metaVendedor.ativo, true)).orderBy(desc(metaVendedor.referencia));
  return linhas.map((m) => ({
    id: m.id,
    vendedorId: m.vendedorId,
    tipo: m.tipo,
    alvo: m.alvo,
    periodo: m.periodo,
    referencia: m.referencia,
    concluida: !!m.concluidaEm,
  }));
}

export interface MinhaMeta extends Omit<MetaCadastrada, 'vendedorId'> {
  progresso: number;
  /** 0 a 100, para a barra. */
  percentual: number;
  /** O mês ou o ano da meta já terminou. */
  encerrada: boolean;
  /** Acabou de ser atingida e o vendedor ainda não viu a comemoração. */
  comemorar: boolean;
}

/** Quanto a meta já andou, só com as vendas do período dela. */
export function progressoDaMeta(meta: { tipo: TipoMeta; periodo: PeriodoMeta; referencia: string }, vendas: MinhaVenda[]): number {
  const prefixo = meta.periodo === 'anual' ? meta.referencia.slice(0, 4) : meta.referencia.slice(0, 7);
  const doPeriodo = vendas.filter((v) => v.data.startsWith(prefixo));
  if (meta.tipo === 'shows') return doPeriodo.length;
  if (meta.tipo === 'comissao') return doPeriodo.reduce((s, v) => s + v.comissaoCentavos, 0);
  return doPeriodo.reduce((s, v) => s + v.valorCentavos, 0);
}

/** Metas de quem está logado: as em andamento e, à parte, as concluídas. */
export async function minhasMetas(db: Db, a: Acesso, hoje: string): Promise<{ ativas: MinhaMeta[]; concluidas: MinhaMeta[] }> {
  exigir(a, 'crm', 'ver');
  const metas = await db
    .select()
    .from(metaVendedor)
    .where(and(eq(metaVendedor.vendedorId, a.usuarioId), eq(metaVendedor.ativo, true)))
    .orderBy(asc(metaVendedor.referencia));
  if (!metas.length) return { ativas: [], concluidas: [] };
  const { vendas } = await vendasDaCarteira(db, a, null);

  const atingidasAgora: string[] = [];
  const lista: MinhaMeta[] = metas.map((m) => {
    const progresso = progressoDaMeta(m, vendas);
    const concluida = !!m.concluidaEm || progresso >= m.alvo;
    if (concluida && !m.concluidaEm) atingidasAgora.push(m.id);
    const fim = m.periodo === 'anual' ? `${m.referencia.slice(0, 4)}-12-31` : `${m.referencia.slice(0, 7)}-31`;
    return {
      id: m.id,
      tipo: m.tipo,
      alvo: m.alvo,
      periodo: m.periodo,
      referencia: m.referencia,
      concluida,
      progresso,
      percentual: Math.min(100, Math.floor((progresso / m.alvo) * 100)),
      encerrada: hoje > fim,
      comemorar: concluida && !m.comemoradaEm,
    };
  });
  // Uma meta atingida fica concluída, mesmo que uma venda seja cancelada depois.
  if (atingidasAgora.length) {
    await executarComo(db, a.usuarioId, async (tx) => {
      for (const id of atingidasAgora) {
        await tx.update(metaVendedor).set({ concluidaEm: new Date() }).where(and(eq(metaVendedor.id, id), isNull(metaVendedor.concluidaEm)));
      }
    });
  }
  return { ativas: lista.filter((m) => !m.concluida), concluidas: lista.filter((m) => m.concluida).reverse() };
}

/** A comemoração aparece uma vez só. */
export async function marcarMetaComemorada(db: Db, a: Acesso, metaId: string): Promise<void> {
  exigir(a, 'crm', 'ver');
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .update(metaVendedor)
      .set({ comemoradaEm: new Date() })
      .where(and(eq(metaVendedor.id, metaId), eq(metaVendedor.vendedorId, a.usuarioId), isNull(metaVendedor.comemoradaEm))),
  );
}
