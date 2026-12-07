import type { Modo, Repeticao } from './tipos';

export type Atalho = 'receita' | 'despesa' | 'cartao' | 'transferencia';
export interface EstadoAtalho {
  modo: Modo;
  forma: string;
  repeticao: Repeticao;
}

/**
 * Efeito de tocar num atalho. A categoria só é limpa quando o tipo muda (despesa <-> receita <-> transferência):
 * tocar de novo em Despesa, ou ir entre Despesa e Compra no cartão, mantém o que a pessoa escolheu.
 */
export function aplicarAtalho(e: EstadoAtalho, atalho: Atalho): EstadoAtalho & { limparCategoria: boolean } {
  const modo: Modo = atalho === 'cartao' ? 'despesa' : atalho;
  const mudouModo = modo !== e.modo;
  let forma = e.forma;
  let repeticao = e.repeticao;
  if (atalho === 'cartao') {
    forma = 'cartao_credito';
    repeticao = 'unica';
  } else if (atalho === 'despesa') {
    if (mudouModo || forma === 'cartao_credito') forma = 'pix';
  } else if (forma === 'cartao_credito') {
    forma = 'pix';
  }
  return { modo, forma, repeticao, limparCategoria: mudouModo };
}
