/**
 * Conta do rateio, sem banco: serve ao servidor e à tela (valores ao vivo no "Dividir entre shows").
 */

/** Como dividir um gasto: partes iguais, proporcional ao cachê de cada show ou manual (valor ou %). */
export type ModoRateio = 'igual' | 'cache' | 'manual';

export const MODOS_RATEIO: readonly ModoRateio[] = ['igual', 'cache', 'manual'];

export const NOMES_MODO_RATEIO: Record<ModoRateio, string> = {
  igual: 'Partes iguais',
  cache: 'Pelo cachê',
  manual: 'Manual',
};

const ZERO = BigInt(0);

/**
 * Divide um valor em centavos em `partes`, iguais ou proporcionais aos `pesos`.
 * Cada parte é arredondada para baixo; a sobra dos centavos vai para a primeira. A soma sempre bate.
 */
export function dividirValor(totalCentavos: number, partes: number, pesos?: number[]): number[] {
  if (!Number.isInteger(totalCentavos) || totalCentavos < 0) throw new Error('Valor inválido para dividir.');
  if (!Number.isInteger(partes) || partes < 1) throw new Error('Escolha ao menos um destino para dividir.');
  const p = pesos ?? Array.from({ length: partes }, () => 1);
  if (p.length !== partes) throw new Error('Cada parte precisa de um peso.');
  if (p.some((x) => !Number.isFinite(x) || x < 0)) throw new Error('Peso inválido para dividir.');
  // BigInt: valor × peso pode passar do inteiro seguro do JavaScript.
  const pesosInt = p.map((x) => BigInt(Math.round(x)));
  const soma = pesosInt.reduce((s, x) => s + x, ZERO);
  if (soma <= ZERO) throw new Error('Os pesos somam zero: não dá para dividir.');
  const total = BigInt(totalCentavos);
  const valores = pesosInt.map((x) => (total * x) / soma);
  const sobra = total - valores.reduce((s, x) => s + x, ZERO);
  valores[0] = valores[0]! + sobra;
  return valores.map((x) => Number(x));
}
