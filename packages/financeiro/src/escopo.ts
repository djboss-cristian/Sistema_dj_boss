/**
 * PJ e PF são caixas totalmente independentes: cada um com suas categorias, lançamentos e telas.
 * Os valores dos dois nunca são somados. Só a tela principal mostra os dois, lado a lado.
 */
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { caixa } from '@djboss/db/schema';

export type Escopo = 'pj' | 'pf';
export const ESCOPOS: { valor: Escopo; texto: string; longo: string }[] = [
  { valor: 'pj', texto: 'PJ', longo: 'Empresa (PJ)' },
  { valor: 'pf', texto: 'PF', longo: 'Pessoal (PF)' },
];
export const nomeDoEscopo = (e: Escopo) => ESCOPOS.find((x) => x.valor === e)!.longo;
export const ehEscopo = (v: unknown): v is Escopo => v === 'pj' || v === 'pf';

type TipoCaixa = 'operacional_pj' | 'pessoal_pf' | 'reserva';

/** A reserva empresarial pertence à empresa. */
export const escopoDoTipoCaixa = (tipo: TipoCaixa): Escopo => (tipo === 'pessoal_pf' ? 'pf' : 'pj');
export const tiposDoEscopo = (e: Escopo): TipoCaixa[] => (e === 'pf' ? ['pessoal_pf'] : ['operacional_pj', 'reserva']);

/** Caixas (ativos e inativos) que pertencem ao escopo. */
export async function caixasDoEscopo(db: Db, e: Escopo): Promise<string[]> {
  const r = await db.select({ id: caixa.id }).from(caixa).where(inArray(caixa.tipo, tiposDoEscopo(e)));
  return r.map((c) => c.id);
}

export async function escopoDoCaixa(db: Db, caixaId: string): Promise<Escopo | null> {
  const [c] = await db.select({ tipo: caixa.tipo }).from(caixa).where(eq(caixa.id, caixaId));
  return c ? escopoDoTipoCaixa(c.tipo) : null;
}
