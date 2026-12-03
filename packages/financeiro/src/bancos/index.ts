/** Clientes das APIs de banco. Só no servidor (usam node:https e variáveis de ambiente). */
export * from './pluggy';
export * from './inter-pj';
export * from './sicredi-pj';

import { interConfigurado } from './inter-pj';
import { pluggyConfigurada } from './pluggy';
import { sicrediConfigurado } from './sicredi-pj';

/** Quais integrações têm as chaves nas variáveis de ambiente (nunca mostra os valores). */
export function integracoesConfiguradas(env: Record<string, string | undefined> = process.env) {
  return { pluggy: pluggyConfigurada(env), inter_pj: interConfigurado(env), sicredi_pj: sicrediConfigurado(env), ofx: true };
}
