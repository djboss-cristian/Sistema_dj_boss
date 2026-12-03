import 'server-only';
import { cookies } from 'next/headers';
import type { Escopo } from '@djboss/financeiro';

export const COOKIE_ESCOPO = 'fin_escopo';

/** Caixa escolhido no Financeiro: PJ ou PF. Cada aba mostra só o caixa escolhido. */
export async function escopoAtual(): Promise<Escopo> {
  const v = (await cookies()).get(COOKIE_ESCOPO)?.value;
  return v === 'pf' ? 'pf' : 'pj';
}
