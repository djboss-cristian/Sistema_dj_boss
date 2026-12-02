export const FUSO = 'America/Sao_Paulo';

const partes = (data: Date, opcoes: Intl.DateTimeFormatOptions) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, ...opcoes }).formatToParts(data).map((p) => [p.type, p.value]),
  ) as Record<string, string>;

/** 05/12 */
export function dataCurta(data: Date): string {
  const p = partes(data, { day: '2-digit', month: '2-digit' });
  return `${p.day}/${p.month}`;
}

/** 05/12/2026 23:00 */
export function dataHora(data: Date): string {
  const p = partes(data, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Formato padrão de listas e cards: 05/12 - Nome do show */
export function rotuloShow(data: Date, nome: string): string {
  return `${dataCurta(data)} - ${nome}`;
}
