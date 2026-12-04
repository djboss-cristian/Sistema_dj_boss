/**
 * Gravação de permissões dentro de uma transação já aberta (uso interno de acesso.ts e perfis.ts).
 * Não é exportado pelo index: quem chama já conferiu que o ator é o administrador.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { delegacao, permissaoModulo, usuario } from '@djboss/db/schema';
import { MODULOS, type Modulo, type Nivel, type Papel } from './acesso';

/** Grava um nível e, se mudou, registra a delegação (quem concedeu, de quanto para quanto). */
export async function gravarPermissao(tx: Db, concedidoPor: string, usuarioId: string, modulo: Modulo, nivel: Nivel): Promise<boolean> {
  const [atual] = await tx
    .select()
    .from(permissaoModulo)
    .where(and(eq(permissaoModulo.usuarioId, usuarioId), eq(permissaoModulo.modulo, modulo)));
  const anterior: Nivel = atual?.nivel ?? 'nenhum';
  if (anterior === nivel) return false;

  await tx
    .insert(permissaoModulo)
    .values({ usuarioId, modulo, nivel, concedidoPor })
    .onConflictDoUpdate({
      target: [permissaoModulo.usuarioId, permissaoModulo.modulo],
      set: { nivel, concedidoPor, concedidoEm: sql`now()` },
    });
  await tx.insert(delegacao).values({
    usuarioId,
    modulo,
    nivelAnterior: anterior,
    nivelNovo: nivel,
    concedidoPor,
  });
  return true;
}

/**
 * Aplica um perfil a uma pessoa: o papel passa a ser a base do perfil e todas as áreas recebem o nível do perfil
 * (área ausente = sem acesso). Zera "permissões ajustadas". A ordem respeita os gatilhos do banco: virar vendedor
 * só depois de tirar o Financeiro; deixar de ser vendedor antes de receber o Financeiro.
 */
export async function aplicarNiveisDoPerfil(
  tx: Db,
  concedidoPor: string,
  usuarioId: string,
  perfil: {
    id: string;
    base: Exclude<Papel, 'dono'>;
    niveis: Partial<Record<Modulo, Nivel>>;
  },
): Promise<void> {
  const gravarTudo = async () => {
    for (const m of MODULOS) await gravarPermissao(tx, concedidoPor, usuarioId, m, perfil.niveis[m] ?? 'nenhum');
  };
  const trocarPapel = () =>
    tx
      .update(usuario)
      .set({
        papel: perfil.base,
        perfilId: perfil.id,
        permissoesAjustadas: false,
      })
      .where(eq(usuario.id, usuarioId));
  if (perfil.base === 'vendedor') {
    await gravarTudo();
    await trocarPapel();
  } else {
    await trocarPapel();
    await gravarTudo();
  }
}
