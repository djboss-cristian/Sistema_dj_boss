export * from './adaptadores';
export * from './pluggy';
export * from './inter-pj';
export * from './sicredi-pj';
export * from '../conexoes';
export * from '../csv-extrato';
export * from '../importacao';
export * from '../ofx';
export * from '../sincronizacao';

import { interConfigurado } from './inter-pj';
import { pluggyConfigurada } from './pluggy';
import { sicrediConfigurado } from './sicredi-pj';

/** Quais integrações têm as chaves no ambiente (chave = provedor). OFX não precisa de chave. */
export function integracoesConfiguradas(env: Record<string, string | undefined> = process.env): Record<string, boolean> {
  return {
    pluggy: pluggyConfigurada(env),
    sicredi_pj: sicrediConfigurado(env),
    inter_pj: interConfigurado(env),
    ofx: true,
    csv: true,
  };
}
