import { mesDe, somarDias, somarMeses } from '@djboss/financeiro';

export type Vista = 'mes' | 'semana' | 'dia' | 'cascata';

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
export function periodo(vista: Exclude<Vista, 'cascata'>, ancora: string) {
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

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "2026-12" vira "Dezembro de 2026". */
export const tituloDoMes = (mes: string) => {
  const nome = MESES[Number(mes.slice(5, 7)) - 1] ?? '';
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${mes.slice(0, 4)}`;
};

/** Agrupa por mês (AAAA-MM), em ordem de data; dentro do dia mantém a ordem recebida. */
export function agruparPorMes<T extends { data: string }>(itens: T[]): { mes: string; titulo: string; itens: T[] }[] {
  const ordenados = [...itens].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  const grupos: { mes: string; titulo: string; itens: T[] }[] = [];
  for (const item of ordenados) {
    const mes = item.data.slice(0, 7);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.mes === mes) ultimo.itens.push(item);
    else grupos.push({ mes, titulo: tituloDoMes(mes), itens: [item] });
  }
  return grupos;
}

/** Status que vale ao trocar de vista: cruzar a fronteira da cascata (entrar ou sair) descarta o filtro. */
export function statusAoTrocarDeVista<S extends string>(de: Vista, para: Vista, status: S | undefined): S | undefined {
  return (de === 'cascata') !== (para === 'cascata') ? undefined : status;
}
