export type Item = { id: string; nome: string };

/** Minúsculas, sem acento e sem espaço nas pontas: "Pedágio " vira "pedagio". */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

/** Itens cujo nome contém o texto digitado. Texto vazio devolve todos. */
export function filtrarItens<T extends Item>(itens: T[], texto: string): T[] {
  const busca = normalizar(texto);
  if (!busca) return itens;
  return itens.filter((i) => normalizar(i.nome).includes(busca));
}

/** Mostra `+ Criar "texto"` só quando há texto e nenhum item com exatamente esse nome. */
export function deveMostrarCriar(itens: Item[], texto: string): boolean {
  const busca = normalizar(texto);
  if (!busca) return false;
  return !itens.some((i) => normalizar(i.nome) === busca);
}

/** Move o destaque com as setas, dando a volta nas pontas. -1 = nada destacado. */
export function moverIndice(atual: number, delta: 1 | -1, total: number): number {
  if (total <= 0) return -1;
  if (atual < 0) return delta === 1 ? 0 : total - 1;
  return (atual + delta + total) % total;
}
