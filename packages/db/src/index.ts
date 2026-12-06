import { isNull, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

export type { Db } from './cliente';
export * as schema from './schema';

/** Filtro da lixeira: só o que não foi apagado. Use em toda consulta de lancamento, evento, cliente, negociacao, pessoa e despesa_modelo. */
export function vivo(t: { apagadoEm: AnyPgColumn }): SQL {
  return isNull(t.apagadoEm);
}
