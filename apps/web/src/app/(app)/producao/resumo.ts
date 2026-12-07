import { agruparPorMes } from '../eventos/calendario';

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "80% · faltam 2" ou "100% · Pronto". */
export function textoDoProgresso(p: { pct: number; faltam: number }): string {
  return p.pct >= 100 ? '100% · Pronto' : `${p.pct}% · faltam ${p.faltam}`;
}

/** Aceita só texto AAAA-MM. Repetido (lista), vazio ou fora do formato vira undefined. */
export function mesValido(v: string | string[] | undefined): string | undefined {
  return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : undefined;
}

/** Um resumo por mês, sobre o quadro inteiro (todos os status): "Dezembro de 2026 · 4 shows · 1 pronto". Pronto = barra em 100%. */
export function resumosPorMes<T extends { data: string; progresso: { pct: number } }>(cartoes: T[]) {
  return agruparPorMes(cartoes).map((g) => {
    const prontos = g.itens.filter((c) => c.progresso.pct >= 100).length;
    return { mes: g.mes, titulo: g.titulo, shows: g.itens.length, prontos, texto: `${g.titulo} · ${plural(g.itens.length, 'show', 'shows')} · ${plural(prontos, 'pronto', 'prontos')}` };
  });
}
