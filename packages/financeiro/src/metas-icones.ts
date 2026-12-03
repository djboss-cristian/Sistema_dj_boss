/** Ícones que a pessoa escolhe para cada meta (sem dependências: pode ir para o navegador). */
export const ICONES_META = [
  { valor: 'alvo', texto: 'Alvo', simbolo: '🎯' },
  { valor: 'cofre', texto: 'Cofre', simbolo: '💰' },
  { valor: 'casa', texto: 'Casa', simbolo: '🏠' },
  { valor: 'carro', texto: 'Carro', simbolo: '🚗' },
  { valor: 'aviao', texto: 'Viagem', simbolo: '✈️' },
  { valor: 'som', texto: 'Equipamento', simbolo: '🎧' },
  { valor: 'palco', texto: 'Palco', simbolo: '🎤' },
  { valor: 'trofeu', texto: 'Troféu', simbolo: '🏆' },
  { valor: 'escudo', texto: 'Reserva', simbolo: '🛡️' },
  { valor: 'grafico', texto: 'Crescimento', simbolo: '📈' },
  { valor: 'estrela', texto: 'Estrela', simbolo: '⭐' },
  { valor: 'cavalo', texto: 'Rodeio', simbolo: '🐎' },
] as const;
export type IconeMeta = (typeof ICONES_META)[number]['valor'];
export const simboloDoIcone = (i: string) => ICONES_META.find((x) => x.valor === i)?.simbolo ?? '🎯';
