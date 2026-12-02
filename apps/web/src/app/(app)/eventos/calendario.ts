import { mesDe, somarDias, somarMeses } from '@djboss/financeiro';

export type Vista = 'mes' | 'semana' | 'dia';

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** 0 = domingo ... 6 = sábado. */
export function diaDaSemana(data: string): number {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a!, m! - 1, d!)).getUTCDay();
}

export const nomeDiaSemana = (data: string) => SEMANA[diaDaSemana(data)]!;

/** Segunda-feira da semana da data (a agenda começa na segunda). */
export const segundaDaSemana = (data: string) => somarDias(data, -((diaDaSemana(data) + 6) % 7));

export function diasEntre(de: string, ate: string): string[] {
  const dias: string[] = [];
  for (let d = de; d <= ate; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/** Período visível e para onde vão os botões anterior/próximo. */
export function periodo(vista: Vista, ancora: string) {
  if (vista === 'dia') {
    return { de: ancora, ate: ancora, anterior: somarDias(ancora, -1), proximo: somarDias(ancora, 1) };
  }
  if (vista === 'semana') {
    const de = segundaDaSemana(ancora);
    return { de, ate: somarDias(de, 6), anterior: somarDias(de, -7), proximo: somarDias(de, 7) };
  }
  const inicio = mesDe(ancora);
  const fim = somarDias(somarMeses(inicio, 1), -1);
  // A grade do mês vai da segunda antes do dia 1 até o domingo depois do último dia.
  const de = segundaDaSemana(inicio);
  const ate = somarDias(segundaDaSemana(fim), 6);
  return { de, ate, inicioMes: inicio, fimMes: fim, anterior: somarMeses(inicio, -1), proximo: somarMeses(inicio, 1) };
}
