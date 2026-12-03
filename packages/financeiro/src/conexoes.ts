/** Conexões com bancos. Guardam só identificadores; chaves e segredos ficam nas variáveis de ambiente. */
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { conexaoBancaria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';
import { validar } from './validar';

export type Conexao = typeof conexaoBancaria.$inferSelect;

/** Bancos combinados com o dono e por onde cada um entra. */
export const BANCOS_PLANEJADOS = [
  { banco: 'Sicredi', escopo: 'pf', provedor: 'pluggy', como: 'Open Finance pela Pluggy' },
  { banco: 'Nubank', escopo: 'pf', provedor: 'pluggy', como: 'Open Finance pela Pluggy' },
  { banco: 'Inter', escopo: 'pf', provedor: 'pluggy', como: 'Open Finance pela Pluggy' },
  { banco: 'Sicredi Empresas', escopo: 'pj', provedor: 'sicredi_pj', como: 'API direta do Sicredi (PJ)' },
  { banco: 'Inter Empresas', escopo: 'pj', provedor: 'inter_pj', como: 'API direta do Inter Empresas' },
  { banco: 'Viacredi', escopo: 'pj', provedor: 'ofx', como: 'Arquivo OFX exportado do internet banking' },
] as const;

const esquema = z.object({
  provedor: z.enum(['pluggy', 'sicredi_pj', 'inter_pj', 'ofx'], 'Escolha o tipo de conexão.'),
  escopo: z.enum(['pj', 'pf'], 'Escolha PJ ou PF.'),
  nome: z.string().trim().min(1, 'Dê um nome para a conexão.').max(80),
  idExterno: z.string().trim().max(200).nullish(),
  contaId: z.uuid().nullish(),
});

export async function criarConexao(db: Db, acesso: Acesso, dados: z.input<typeof esquema>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquema, dados);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [c] = await tx
      .insert(conexaoBancaria)
      .values({ ...d, idExterno: d.idExterno ?? null, contaId: d.contaId ?? null, criadoPor: acesso.usuarioId })
      .returning({ id: conexaoBancaria.id });
    return c!.id;
  });
}

export async function listarConexoes(db: Db, acesso: Acesso, escopo?: Escopo): Promise<Conexao[]> {
  exigir(acesso, 'financeiro', 'ver');
  const r = await db.select().from(conexaoBancaria).orderBy(asc(conexaoBancaria.criadoEm));
  return r.filter((c) => c.ativo && (!escopo || c.escopo === escopo));
}

export async function obterConexao(db: Db, acesso: Acesso, id: string): Promise<Conexao> {
  exigir(acesso, 'financeiro', 'ver');
  const [c] = await db.select().from(conexaoBancaria).where(eq(conexaoBancaria.id, id));
  if (!c) throw new Error('Conexão não encontrada.');
  return c;
}

export async function registrarSincronizacao(db: Db, acesso: Acesso, id: string, erro: string | null): Promise<void> {
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx
      .update(conexaoBancaria)
      .set(erro ? { ultimoErro: erro.slice(0, 500) } : { ultimaSincronizacao: new Date(), ultimoErro: null })
      .where(eq(conexaoBancaria.id, id)),
  );
}

export async function desligarConexao(db: Db, acesso: Acesso, id: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(conexaoBancaria).set({ ativo: false }).where(eq(conexaoBancaria.id, id)));
}
