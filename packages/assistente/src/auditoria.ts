import type { Db } from '@djboss/db';
import { assistenteRegistro, usuario } from '@djboss/db/schema';
import { and, desc, eq, gte } from 'drizzle-orm';
import { executarComo, exigirAdministrador, type Acesso } from '@djboss/core';

export interface RegistroAssistente {
  id: string;
  usuarioId: string;
  usuarioNome: string;
  pergunta: string;
  modulo: string;
  filtrosEntendidos: string;
  oQueFicouDeFora: string | null;
  tokensUsados: number;
  criadoEm: Date;
}

/** Guarda o registro da pergunta feita ao assistente. */
export async function registrarPergunta(
  db: Db,
  acesso: Acesso,
  dados: {
    pergunta: string;
    modulo: 'crm' | 'eventos' | 'financeiro';
    filtrosEntendidos: string;
    oQueFicouDeFora: string | null;
    tokensUsados: number;
  }
): Promise<string> {
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [r] = await tx
      .insert(assistenteRegistro)
      .values({
        usuarioId: acesso.usuarioId,
        pergunta: dados.pergunta,
        modulo: dados.modulo,
        filtrosEntendidos: dados.filtrosEntendidos,
        oQueFicouDeFora: dados.oQueFicouDeFora,
        tokensUsados: dados.tokensUsados,
      })
      .returning({ id: assistenteRegistro.id });
    return r!.id;
  });
}

/** Lista o histórico de perguntas dos últimos 12 meses (somente admin). */
export async function listarHistorico(
  db: Db,
  acesso: Acesso,
  opcoes: { limite?: number; usuarioId?: string } = {}
): Promise<RegistroAssistente[]> {
  exigirAdministrador(acesso);
  const limite = Math.min(Math.max(opcoes.limite ?? 200, 1), 1000);
  const corte = new Date();
  corte.setMonth(corte.getMonth() - 12);

  const conds = [gte(assistenteRegistro.criadoEm, corte)];
  if (opcoes.usuarioId) conds.push(eq(assistenteRegistro.usuarioId, opcoes.usuarioId));

  const linhas = await db
    .select({
      id: assistenteRegistro.id,
      usuarioId: assistenteRegistro.usuarioId,
      usuarioNome: usuario.nome,
      pergunta: assistenteRegistro.pergunta,
      modulo: assistenteRegistro.modulo,
      filtrosEntendidos: assistenteRegistro.filtrosEntendidos,
      oQueFicouDeFora: assistenteRegistro.oQueFicouDeFora,
      tokensUsados: assistenteRegistro.tokensUsados,
      criadoEm: assistenteRegistro.criadoEm,
    })
    .from(assistenteRegistro)
    .innerJoin(usuario, eq(usuario.id, assistenteRegistro.usuarioId))
    .where(and(...conds))
    .orderBy(desc(assistenteRegistro.criadoEm))
    .limit(limite);

  return linhas;
}
