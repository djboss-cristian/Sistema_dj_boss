import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Confere "Authorization: Bearer <CRON_SECRET>" das rotinas agendadas em tempo constante.
 * Compara os resumos SHA-256 (mesmo tamanho sempre), então cabeçalho de tamanho diferente não
 * quebra o timingSafeEqual nem revela o tamanho do segredo. Sem segredo configurado: recusa.
 */
export function autorizacaoConfere(cabecalho: string | null, segredo: string | undefined): boolean {
  if (!segredo || !cabecalho) return false;
  const resumo = (texto: string) => createHash('sha256').update(texto, 'utf8').digest();
  return timingSafeEqual(resumo(cabecalho), resumo(`Bearer ${segredo}`));
}
