/** Despesa no débito com cartão escolhido: o lançamento sai pago, na conta do débito do cartão. */
export function usaDebitoDoCartao(p: { modo: string; formaPagamento: string; cartaoId: string }): boolean {
  return p.modo === 'despesa' && p.formaPagamento === 'cartao_debito' && Boolean(p.cartaoId);
}
