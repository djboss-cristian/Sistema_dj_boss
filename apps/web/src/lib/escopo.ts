import 'server-only';
import { cookies } from 'next/headers';
import { lerMinhasPreferencias } from '@djboss/core';
import type { Escopo } from '@djboss/financeiro';
import { db } from './db';
import { obterAcesso } from './sessao';
import { escopoInicial } from './tela-inicial';

export const COOKIE_ESCOPO = 'fin_escopo';

/**
 * Caixa escolhido no Financeiro: PJ ou PF. Cada aba mostra só o caixa escolhido.
 * Sem escolha nesta sessão, o Financeiro abre no "Caixa inicial" de Minhas configurações.
 */
export async function escopoAtual(): Promise<Escopo> {
  const v = (await cookies()).get(COOKIE_ESCOPO)?.value;
  if (v === 'pj' || v === 'pf') return v;
  const prefs = await lerMinhasPreferencias(db(), await obterAcesso());
  return escopoInicial(v, prefs.escopo_inicial);
}
