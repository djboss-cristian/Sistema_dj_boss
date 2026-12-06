import { and, eq, ilike, type SQL } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { cliente, transferenciaCarteira, usuario } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigir, exigirAdministrador, type Acesso } from './acesso';

export type Cliente = typeof cliente.$inferSelect;

/** Filtro de carteira aplicado no servidor: o administrador vê tudo; os demais, só a própria carteira. */
function filtroCarteira(acesso: Acesso): SQL | undefined {
  return ehAdministrador(acesso) ? undefined : eq(cliente.carteiraVendedorId, acesso.usuarioId);
}

export async function listarClientes(db: Db, acesso: Acesso): Promise<Cliente[]> {
  exigir(acesso, 'crm', 'ver');
  return db.select().from(cliente).where(and(vivo(cliente), filtroCarteira(acesso))).orderBy(cliente.nome);
}

export async function buscarClientes(db: Db, acesso: Acesso, termo: string): Promise<Cliente[]> {
  exigir(acesso, 'crm', 'ver');
  const padrao = `%${termo.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return db
    .select()
    .from(cliente)
    .where(and(vivo(cliente), filtroCarteira(acesso), ilike(cliente.nome, padrao)))
    .orderBy(cliente.nome);
}

/** Devolve null se o cliente não existe ou não é da carteira de quem pede. */
export async function obterCliente(db: Db, acesso: Acesso, id: string): Promise<Cliente | null> {
  exigir(acesso, 'crm', 'ver');
  const [c] = await db.select().from(cliente).where(and(eq(cliente.id, id), vivo(cliente), filtroCarteira(acesso)));
  return c ?? null;
}

export async function criarCliente(db: Db, acesso: Acesso, dados: { nome: string }): Promise<string> {
  exigir(acesso, 'crm', 'editar');
  const nome = dados.nome.trim();
  if (!nome) throw new Error('Informe o nome do cliente.');
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [c] = await tx
      .insert(cliente)
      .values({ nome, carteiraVendedorId: acesso.usuarioId, cadastradoPor: acesso.usuarioId })
      .returning({ id: cliente.id });
    return c!.id;
  });
}

export async function transferirCliente(
  db: Db,
  acesso: Acesso,
  clienteId: string,
  paraVendedorId: string,
  motivo: string,
): Promise<void> {
  exigirAdministrador(acesso);
  if (!motivo.trim()) throw new Error('Informe o motivo da transferência.');

  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [c] = await tx.select().from(cliente).where(and(eq(cliente.id, clienteId), vivo(cliente)));
    if (!c) throw new Error('Cliente não encontrado.');
    const [destino] = await tx.select().from(usuario).where(eq(usuario.id, paraVendedorId));
    if (!destino?.ativo) throw new AcessoNegado('O vendedor de destino não está ativo.');

    await tx.update(cliente).set({ carteiraVendedorId: paraVendedorId }).where(eq(cliente.id, clienteId));
    await tx.insert(transferenciaCarteira).values({
      clienteId,
      deVendedorId: c.carteiraVendedorId,
      paraVendedorId,
      transferidoPor: acesso.usuarioId,
      motivo: motivo.trim(),
    });
  });
}
