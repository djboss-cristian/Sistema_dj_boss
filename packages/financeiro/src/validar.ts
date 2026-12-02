import type { z } from 'zod';

/** Converte erro de validação em mensagem simples, em português. */
export function validar<T>(esquema: z.ZodType<T>, dados: unknown): T {
  const r = esquema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  return r.data;
}
