import type { Db } from '@djboss/db';
import { auditoria } from '@djboss/db/schema';
import { executarComo } from './acesso';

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
