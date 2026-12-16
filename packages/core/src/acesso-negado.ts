import { and, count, eq, gte, sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { auditoria } from '@djboss/db/schema';
import { exigirAdministrador, executarComo, type Acesso } from './acesso';

/**
 * Registro de negação de acesso (somente leitura de quem foi negado).
 * Grava na auditoria imutável com tabela='acesso_negado' e acao='NEGADO'.
 * O payload guarda só motivo/recurso/nível — nunca valores, segredos ou PII além do id do ator.
 * Falha ao gravar não deve liberar nem bloquear o acesso: quem chama decide tratar o erro.
 */
export type MotivoNegacao = 'sem_modulo' | 'sem_relatorio_financeiro' | 'sem_admin' | 'inativo' | 'aparelho';

export interface NegacaoRegistrada {
  usuarioId: string | null;
  motivo: MotivoNegacao;
  recurso: string;
  nivel?: string | null;
}

export function montarRegistroNegacao(n: NegacaoRegistrada): {
  usuarioId: string | null;
  tabela: string;
  registroId: string;
  acao: string;
  depois: Record<string, unknown>;
} {
  return {
    usuarioId: n.usuarioId,
    tabela: 'acesso_negado',
    registroId: n.recurso,
    acao: 'NEGADO',
    depois: {
      motivo: n.motivo,
      recurso: n.recurso,
      nivel: n.nivel ?? null,
    },
  };
}

export async function registrarNegacao(db: Db, n: NegacaoRegistrada): Promise<void> {
  const registro = montarRegistroNegacao(n);
  if (registro.usuarioId) {
    await executarComo(db, registro.usuarioId, (tx) => tx.insert(auditoria).values(registro));
  } else {
    await db.insert(auditoria).values(registro);
  }
}

/** Registra sem nunca lançar: negação de acesso já aconteceu; logar não pode virar 500. */
export async function registrarNegacaoSegura(db: Db, n: NegacaoRegistrada): Promise<void> {
  try {
    await registrarNegacao(db, n);
  } catch {
    // Intencional: a negação continua valendo mesmo se o log falhar.
  }
}

export interface NegacaoPorMotivo {
  motivo: string;
  quantidade: number;
}

export interface ResumoNegacoes {
  total: number;
  porMotivo: NegacaoPorMotivo[];
}

/**
 * Tentativas de acesso negado nos últimos `dias` (só administrador).
 * Lê da auditoria e devolve apenas contagens por motivo: nenhum dado de quem foi negado.
 */
export async function contarNegacoesRecentes(db: Db, a: Acesso, opcoes: { dias?: number } = {}): Promise<ResumoNegacoes> {
  exigirAdministrador(a);
  const dias = Math.min(Math.max(opcoes.dias ?? 7, 1), 365);
  const desde = sql`now() - (${dias}::int * interval '1 day')`;

  const linhas = await db
    .select({
      motivo: sql<string>`coalesce(${auditoria.depois} ->> 'motivo', 'outro')`,
      quantidade: count(),
    })
    .from(auditoria)
    .where(and(eq(auditoria.tabela, 'acesso_negado'), gte(auditoria.ocorridoEm, desde)))
    .groupBy(sql`coalesce(${auditoria.depois} ->> 'motivo', 'outro')`);

  return {
    total: linhas.reduce((s, l) => s + Number(l.quantidade), 0),
    porMotivo: linhas.map((l) => ({ motivo: l.motivo, quantidade: Number(l.quantidade) })),
  };
}
