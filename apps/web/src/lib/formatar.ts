/** Formatação de datas guardadas como texto AAAA-MM-DD (sem fuso horário). */

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** 10/12/2026 */
export const dataBR = (data: string | null | undefined) =>
  data ? `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}` : '';

/** 10/12 */
export const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** Dezembro de 2026 */
export function mesPorExtenso(mes: string): string {
  const nome = MESES[Number(mes.slice(5, 7)) - 1] ?? '';
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${mes.slice(0, 4)}`;
}

/** dez/26 */
export const mesCurto = (mes: string) => `${(MESES[Number(mes.slice(5, 7)) - 1] ?? '').slice(0, 3)}/${mes.slice(2, 4)}`;

/** Lê ?mes=2026-12 da URL; sem valor, usa o mês de hoje. */
export function mesDaUrl(valor: string | string[] | undefined, hoje: string): string {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return v && /^\d{4}-\d{2}$/.test(v) ? `${v}-01` : `${hoje.slice(0, 7)}-01`;
}

/** Centavos para o texto do campo de valor: 123456 → "1.234,56". */
export function valorParaCampo(centavos: number | null | undefined): string {
  if (centavos == null) return '';
  const reais = Math.trunc(centavos / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${reais},${String(centavos % 100).padStart(2, '0')}`;
}
