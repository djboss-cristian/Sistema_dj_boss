/**
 * Períodos dos filtros de data: um mês, os últimos 3 ou 6 meses, o histórico completo
 * ou um período digitado ("mar 2026", "03/2026", "jan a mar 2026", "2026").
 * Meses sempre como AAAA-MM-01. Histórico completo: de e até vazios.
 */
import { mesDe, somarMeses } from './regras';

export interface Periodo {
  /** Primeiro mês (AAAA-MM-01) ou null no histórico completo. */
  de: string | null;
  ate: string | null;
}

const NOMES: Record<string, number> = {
  jan: 1, janeiro: 1, fev: 2, fevereiro: 2, mar: 3, marco: 3, abr: 4, abril: 4, mai: 5, maio: 5, jun: 6, junho: 6,
  jul: 7, julho: 7, ago: 8, agosto: 8, set: 9, setembro: 9, out: 10, outubro: 10, nov: 11, novembro: 11, dez: 12, dezembro: 12,
};

const mes = (ano: number, m: number) => `${ano}-${String(m).padStart(2, '0')}-01`;
const ano2 = (a: number) => (a < 100 ? 2000 + a : a);
const limpar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+de\s+/g, ' ')
    .trim();

/** Um mês digitado: "mar 2026", "março/26", "03/2026", "3-2026", "2026-03". Sem ano: ano de hoje. */
function umMes(t: string, hoje: string): string | null {
  const s = limpar(t);
  let r = s.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (r) return validar(Number(r[1]), Number(r[2]));
  r = s.match(/^(\d{1,2})[-/. ](\d{2}|\d{4})$/);
  if (r) return validar(ano2(Number(r[2])), Number(r[1]));
  r = s.match(/^([a-z]+)[-/. ]*(\d{2}|\d{4})?$/);
  if (r && NOMES[r[1]!] != null) return validar(r[2] ? ano2(Number(r[2])) : Number(hoje.slice(0, 4)), NOMES[r[1]!]!);
  return null;
}
const validar = (a: number, m: number) => (m >= 1 && m <= 12 && a >= 1990 && a <= 2200 ? mes(a, m) : null);

/**
 * Entende o que a pessoa digitou. Devolve null quando não dá para entender.
 * Aceita um mês, um ano inteiro ou um intervalo com "a", "até" ou "-" entre dois meses.
 */
export function interpretarPeriodo(texto: string, hoje: string): Periodo | null {
  const s = limpar(texto);
  if (!s) return null;
  if (/^(tudo|todos|historico( completo)?|sempre)$/.test(s)) return { de: null, ate: null };
  const ano = s.match(/^(\d{4})$/);
  if (ano) return { de: mes(Number(ano[1]), 1), ate: mes(Number(ano[1]), 12) };
  const um = umMes(s, hoje);
  if (um) return { de: um, ate: um };
  const partes = s.split(/\s+(?:a|ate)\s+|\s+-\s+/);
  if (partes.length === 2) {
    // "jan a mar 2026": o ano do fim vale para o começo.
    const anoFim = partes[1]!.match(/(\d{4}|\d{2})$/)?.[1];
    let de = umMes(partes[0]!, hoje);
    if (de && anoFim && !/\d/.test(partes[0]!)) de = umMes(`${partes[0]} ${anoFim}`, hoje);
    const ate = umMes(partes[1]!, hoje);
    if (de && ate) return de <= ate ? { de, ate } : { de: ate, ate: de };
  }
  return null;
}

export type Atalho = '3m' | '6m' | 'tudo';

/** "Últimos 3 meses" = o mês atual e os dois anteriores. */
export function periodoDoAtalho(a: Atalho, hoje: string): Periodo {
  const atual = mesDe(hoje);
  if (a === 'tudo') return { de: null, ate: null };
  return { de: somarMeses(atual, a === '3m' ? -2 : -5), ate: atual };
}

/**
 * Lê o período da URL: ?mes=2026-03, ?de=2026-01&ate=2026-03, ?periodo=3m|6m|tudo ou ?mes=todos.
 * Sem nada: o mês atual.
 */
export function periodoDaUrl(
  p: Record<string, string | string[] | undefined>,
  hoje: string,
): Periodo & { atalho: Atalho | null; naoEntendido?: string } {
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
  // Período digitado (?p=mar 2026): tem prioridade; se não der para entender, avisa e usa o resto.
  const digitado = um(p.p).trim().slice(0, 40);
  if (digitado) {
    const r = interpretarPeriodo(digitado, hoje);
    if (r) return { ...r, atalho: r.de == null ? 'tudo' : null };
    const { p: _p, ...resto } = p;
    return { ...periodoDaUrl(resto, hoje), naoEntendido: digitado };
  }
  const periodo = um(p.periodo);
  if (periodo === '3m' || periodo === '6m' || periodo === 'tudo') return { ...periodoDoAtalho(periodo, hoje), atalho: periodo };
  if (um(p.mes) === 'todos') return { de: null, ate: null, atalho: 'tudo' };
  const de = um(p.de);
  const ate = um(p.ate);
  if (/^\d{4}-\d{2}$/.test(de) && /^\d{4}-\d{2}$/.test(ate)) {
    const a = `${de}-01`;
    const b = `${ate}-01`;
    return { de: a <= b ? a : b, ate: a <= b ? b : a, atalho: null };
  }
  const m = um(p.mes);
  const atual = /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : mesDe(hoje);
  return { de: atual, ate: atual, atalho: null };
}

/** Parâmetros de URL de um período. */
export function parametrosDoPeriodo(p: Periodo): Record<string, string> {
  if (!p.de || !p.ate) return { periodo: 'tudo' };
  if (p.de === p.ate) return { mes: p.de.slice(0, 7) };
  return { de: p.de.slice(0, 7), ate: p.ate.slice(0, 7) };
}

/** É um mês só? */
export const ehMesUnico = (p: Periodo) => p.de != null && p.de === p.ate;
