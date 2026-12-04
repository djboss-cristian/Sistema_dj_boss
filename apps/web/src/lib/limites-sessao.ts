import 'server-only';
import { CONFIG_INATIVIDADE_PADRAO, type ConfigInatividade } from '@djboss/core';
import { lerLimitesDeSessao } from '@djboss/financeiro';
import { db } from '@/lib/db';

/** Limites do tempo sem uso definidos na Configuração da empresa; sem valor válido, valem os de fábrica. */
export async function limitesDeSessao(): Promise<ConfigInatividade> {
  const l = await lerLimitesDeSessao(db());
  const ok = (n: number) => Number.isInteger(n) && n > 0;
  return {
    maxOutros: ok(l.maxOutros) ? l.maxOutros : CONFIG_INATIVIDADE_PADRAO.maxOutros,
    maxAdmin: ok(l.maxAdmin) ? l.maxAdmin : CONFIG_INATIVIDADE_PADRAO.maxAdmin,
  };
}
