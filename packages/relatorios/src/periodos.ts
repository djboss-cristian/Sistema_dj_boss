/**
 * Períodos dos relatórios: dia, semana (segunda a domingo) e mês, com o período anterior e o
 * mesmo período do ano passado. Datas em texto aaaa-mm-dd, já no fuso de São Paulo.
 */
import { mesDe, somarDias, somarMeses } from '@djboss/financeiro';

export type Granularidade = 'dia' | 'semana' | 'mes';

export interface Intervalo {
  de: string;
  ate: string;
}

export interface IntervaloComparado extends Intervalo {
  anterior: Intervalo;
  anoPassado: Intervalo;
}

const diaDaSemana = (data: string) => {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a!, m! - 1, d!)).getUTCDay(); // 0 = domingo
};

export const ultimoDiaDoMes = (mes: string) => somarDias(somarMeses(mesDe(mes), 1), -1);

export function inicioDaSemana(data: string): string {
  const dia = diaDaSemana(data);
  return somarDias(data, dia === 0 ? -6 : 1 - dia);
}

/** Intervalo que contém a data de referência, com o anterior e o do ano passado. */
export function intervaloDe(g: Granularidade, referencia: string): IntervaloComparado {
  if (g === 'dia') {
    // Ano passado: 364 dias antes, para cair no mesmo dia da semana.
    return {
      de: referencia,
      ate: referencia,
      anterior: { de: somarDias(referencia, -1), ate: somarDias(referencia, -1) },
      anoPassado: { de: somarDias(referencia, -364), ate: somarDias(referencia, -364) },
    };
  }
  if (g === 'semana') {
    const de = inicioDaSemana(referencia);
    const ate = somarDias(de, 6);
    return {
      de,
      ate,
      anterior: { de: somarDias(de, -7), ate: somarDias(ate, -7) },
      anoPassado: { de: somarDias(de, -364), ate: somarDias(ate, -364) },
    };
  }
  const de = mesDe(referencia);
  const anterior = somarMeses(de, -1);
  const anoPassado = somarMeses(de, -12);
  return {
    de,
    ate: ultimoDiaDoMes(de),
    anterior: { de: anterior, ate: ultimoDiaDoMes(anterior) },
    anoPassado: { de: anoPassado, ate: ultimoDiaDoMes(anoPassado) },
  };
}

/** Referência do período seguinte ou anterior (para as setas da tela). */
export function deslocar(g: Granularidade, referencia: string, n: number): string {
  if (g === 'dia') return somarDias(referencia, n);
  if (g === 'semana') return somarDias(inicioDaSemana(referencia), 7 * n);
  return somarMeses(mesDe(referencia), n);
}

const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
export const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const brCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
export const mesCurtoBr = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]!.slice(0, 3).toLowerCase()}/${mes.slice(2, 4)}`;

export function rotuloDoIntervalo(g: Granularidade, referencia: string): string {
  const i = intervaloDe(g, referencia);
  if (g === 'dia') return `${DIAS[diaDaSemana(referencia)]}, ${br(referencia)}`;
  if (g === 'semana') return `Semana de ${brCurto(i.de)} a ${br(i.ate)}`;
  return nomeDoMes(i.de);
}

export function rotuloCurto(i: Intervalo): string {
  return i.de === i.ate ? br(i.de) : `${brCurto(i.de)} a ${br(i.ate)}`;
}
