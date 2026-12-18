/**
 * Organizações e participação das pessoas (multi-tenant, etapa 1).
 *
 * - Uma pessoa pode participar de várias organizações, com papel e perfil diferentes em cada uma.
 * - Ainda não muda a leitura de permissões (carregarAcesso continua pelo papel do usuário até a
 *   etapa 2); estas funções preparam a estrutura.
 * - Só o administrador cria organização ou associa alguém; a associação é auditada.
 * - Sair é desativar (nunca apagar), preservando o histórico.
 */
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { membroOrganizacao, organizacao } from '@djboss/db/schema';
import { exigirAdministrador, executarComo, type Acesso, type Papel } from './acesso';

export interface Organizacao {
  id: string;
  nome: string;
  ativo: boolean;
}

export interface Membro {
  organizacaoId: string;
  usuarioId: string;
  papel: Papel;
  perfilId: string | null;
  ativo: boolean;
}

export async function criarOrganizacao(db: Db, ator: Acesso, nome: string): Promise<string> {
  exigirAdministrador(ator);
  const n = nome.trim();
  if (!n) throw new Error('Informe o nome da organização.');
  return executarComo(db, ator.usuarioId, async (tx) => {
    const [o] = await tx.insert(organizacao).values({ nome: n }).returning({ id: organizacao.id });
    return o!.id;
  });
}

export async function listarOrganizacoes(db: Db, ator: Acesso): Promise<Organizacao[]> {
  exigirAdministrador(ator);
  const r = await db.select().from(organizacao).orderBy(asc(organizacao.nome));
  return r.map((o) => ({ id: o.id, nome: o.nome, ativo: o.ativo }));
}

/** Liga uma pessoa a uma organização com um papel (e perfil opcional). Religa quem tinha saído. */
export async function associarMembro(
  db: Db,
  ator: Acesso,
  dados: { organizacaoId: string; usuarioId: string; papel: Papel; perfilId?: string | null },
): Promise<void> {
  exigirAdministrador(ator);
  await executarComo(db, ator.usuarioId, async (tx) => {
    await tx
      .insert(membroOrganizacao)
      .values({
        organizacaoId: dados.organizacaoId,
        usuarioId: dados.usuarioId,
        papel: dados.papel,
        perfilId: dados.perfilId ?? null,
      })
      .onConflictDoUpdate({
        target: [membroOrganizacao.organizacaoId, membroOrganizacao.usuarioId],
        set: { papel: dados.papel, perfilId: dados.perfilId ?? null, ativo: true, saiuEm: null },
      });
  });
}

/** Desliga a participação sem apagar o histórico. */
export async function desligarMembro(db: Db, ator: Acesso, organizacaoId: string, usuarioId: string): Promise<void> {
  exigirAdministrador(ator);
  await executarComo(db, ator.usuarioId, (tx) =>
    tx
      .update(membroOrganizacao)
      .set({ ativo: false, saiuEm: new Date() })
      .where(and(eq(membroOrganizacao.organizacaoId, organizacaoId), eq(membroOrganizacao.usuarioId, usuarioId))),
  );
}

/** Organizações ativas de uma pessoa (para o seletor). */
export async function organizacoesDaPessoa(db: Db, usuarioId: string): Promise<Membro[]> {
  const r = await db
    .select()
    .from(membroOrganizacao)
    .where(and(eq(membroOrganizacao.usuarioId, usuarioId), eq(membroOrganizacao.ativo, true)));
  return r.map((m) => ({
    organizacaoId: m.organizacaoId,
    usuarioId: m.usuarioId,
    papel: m.papel,
    perfilId: m.perfilId,
    ativo: m.ativo,
  }));
}
