/**
 * Solicitação de conexões bancárias adicionais (comando mestre, seção 14).
 *
 * - O titular pede conexões extras (com justificativa) além da política de 1 PF + 1 PJ.
 * - O administrador decide no painel autenticado: aprova (com quantidade e validade),
 *   recusa, ou revoga uma liberação.
 * - O e-mail é só aviso: nada é aprovado por link.
 * - Toda decisão fica na linha (situação, quem decidiu, quando, motivo, validade) e na auditoria imutável.
 */
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { conexaoBancaria, solicitacaoConexao } from '@djboss/db/schema';
import { executarComo, ehAdministrador, exigir, type Acesso } from '@djboss/core';
import { validar } from './validar';
import { usoDoTitular, type LimitesDoTitular } from './politica-conexoes';

export type SolicitacaoConexao = typeof solicitacaoConexao.$inferSelect;

export const MAXIMO_SOLICITADO = 10;
export const VALIDADE_MAXIMA_DIAS = 730;

const esquemaPedido = z.object({
  escopo: z.enum(['pj', 'pf'], 'Escolha PJ ou PF.'),
  quantidade: z.coerce.number().int().min(1, 'Peça pelo menos uma conexão.').max(MAXIMO_SOLICITADO, `No máximo ${MAXIMO_SOLICITADO} conexões por pedido.`),
  justificativa: z.string().trim().min(10, 'Explique por que precisa da conexão (pelo menos 10 letras).').max(1000),
  titularId: z.uuid().nullish(),
});

/** O titular pede conexões adicionais. Fica pendente até o administrador decidir. */
export async function solicitarConexaoAdicional(db: Db, acesso: Acesso, dados: z.input<typeof esquemaPedido>): Promise<string> {
  exigir(acesso, 'financeiro', 'ver');
  const d = validar(esquemaPedido, dados);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [s] = await tx
      .insert(solicitacaoConexao)
      .values({
        solicitanteId: acesso.usuarioId,
        titularId: d.titularId ?? acesso.usuarioId,
        escopo: d.escopo,
        quantidade: d.quantidade,
        justificativa: d.justificativa,
      })
      .returning({ id: solicitacaoConexao.id });
    return s!.id;
  });
}

/** Lista as solicitações do titular (ou todas, para o administrador). */
export async function listarSolicitacoes(db: Db, acesso: Acesso, opcoes: { titularId?: string } = {}): Promise<SolicitacaoConexao[]> {
  exigir(acesso, 'financeiro', 'ver');
  const titular = opcoes.titularId ?? acesso.usuarioId;
  const linhas = await db.select().from(solicitacaoConexao).orderBy(desc(solicitacaoConexao.criadoEm));
  if (ehAdministrador(acesso)) return linhas;
  return linhas.filter((l) => l.solicitanteId === acesso.usuarioId || l.titularId === titular);
}

const esquemaDecisao = z.object({
  motivo: z.string().trim().max(500).nullish(),
  quantidade: z.coerce.number().int().min(1).max(MAXIMO_SOLICITADO).nullish(),
  validadeDias: z.coerce.number().int().min(1).max(VALIDADE_MAXIMA_DIAS).nullish(),
});

/** Aprova (libera conexões extras) ou recusa. Só o administrador, e só se ainda estiver pendente. */
export async function decidirSolicitacao(
  db: Db,
  acesso: Acesso,
  id: string,
  decisao: 'aprovada' | 'recusada',
  dados: z.input<typeof esquemaDecisao> = {},
): Promise<void> {
  if (!ehAdministrador(acesso)) throw new Error('Somente o administrador pode decidir.');
  const d = validar(esquemaDecisao, dados);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [s] = await tx.select().from(solicitacaoConexao).where(eq(solicitacaoConexao.id, id));
    if (!s) throw new Error('Solicitação não encontrada.');
    if (s.situacao !== 'pendente') throw new Error('Esta solicitação já foi decidida.');
    if (s.solicitanteId === acesso.usuarioId && decisao === 'aprovada') {
      throw new Error('Você não pode aprovar a sua própria solicitação.');
    }
    await tx
      .update(solicitacaoConexao)
      .set({
        situacao: decisao,
        decididoPor: acesso.usuarioId,
        decididoEm: new Date(),
        motivoDecisao: d.motivo ?? null,
        quantidade: decisao === 'aprovada' ? (d.quantidade ?? s.quantidade) : s.quantidade,
        validadeDias: decisao === 'aprovada' ? (d.validadeDias ?? null) : null,
      })
      .where(eq(solicitacaoConexao.id, id));
  });
}

/** Revoga uma liberação já aprovada. O histórico da aprovação continua na auditoria. */
export async function revogarSolicitacao(db: Db, acesso: Acesso, id: string, motivo?: string): Promise<void> {
  if (!ehAdministrador(acesso)) throw new Error('Somente o administrador pode revogar.');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [s] = await tx.select().from(solicitacaoConexao).where(eq(solicitacaoConexao.id, id));
    if (!s) throw new Error('Solicitação não encontrada.');
    if (s.situacao !== 'aprovada') throw new Error('Só uma liberação aprovada pode ser revogada.');
    await tx
      .update(solicitacaoConexao)
      .set({ situacao: 'revogada', decididoEm: new Date(), motivoDecisao: motivo?.trim() || s.motivoDecisao })
      .where(eq(solicitacaoConexao.id, id));
  });
}

/**
 * Quantas conexões extras o titular tem liberadas agora, por escopo.
 * Conta só aprovações válidas: não revogadas e dentro da validade (se houver prazo).
 * A quantidade liberada é a maior entre aprovações válidas do escopo, não a soma
 * (evita inflar com pedidos repetidos do mesmo titular).
 */
export async function limitesLiberados(
  db: Db,
  titularId: string,
  opcoes: { hoje?: Date } = {},
): Promise<LimitesDoTitular & { usadasExtras: { pf: number; pj: number } }> {
  const hoje = opcoes.hoje ?? new Date();
  const aprovadas = await db
    .select()
    .from(solicitacaoConexao)
    .where(and(eq(solicitacaoConexao.titularId, titularId), eq(solicitacaoConexao.situacao, 'aprovada')));
  const validas = aprovadas.filter((s) => {
    if (!s.validadeDias || !s.decididoEm) return true;
    return new Date(s.decididoEm).getTime() + s.validadeDias * 86_400_000 >= hoje.getTime();
  });
  const maior = (escopo: 'pf' | 'pj') =>
    validas.filter((s) => s.escopo === escopo).reduce((m, s) => Math.max(m, s.quantidade), 0);
  const conexoes = await db.select().from(conexaoBancaria).where(eq(conexaoBancaria.titularId, titularId));
  const uso = usoDoTitular(conexoes, titularId);
  return {
    extrasPf: maior('pf'),
    extrasPj: maior('pj'),
    usadasExtras: { pf: Math.max(0, uso.pf - 1), pj: Math.max(0, uso.pj - 1) },
  };
}
