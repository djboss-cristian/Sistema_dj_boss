import { describe, expect, it } from 'vitest';
import { usaDebitoDoCartao } from './debito-logica';

describe('usaDebitoDoCartao', () => {
  it('despesa no débito com cartão escolhido usa o débito do cartão', () => {
    expect(usaDebitoDoCartao({ modo: 'despesa', formaPagamento: 'cartao_debito', cartaoId: 'abc' })).toBe(true);
  });
  it('sem cartão escolhido, segue o caminho comum', () => {
    expect(usaDebitoDoCartao({ modo: 'despesa', formaPagamento: 'cartao_debito', cartaoId: '' })).toBe(false);
  });
  it('outras formas e receitas não usam', () => {
    expect(usaDebitoDoCartao({ modo: 'despesa', formaPagamento: 'pix', cartaoId: 'abc' })).toBe(false);
    expect(usaDebitoDoCartao({ modo: 'despesa', formaPagamento: 'cartao_credito', cartaoId: 'abc' })).toBe(false);
    expect(usaDebitoDoCartao({ modo: 'receita', formaPagamento: 'cartao_debito', cartaoId: 'abc' })).toBe(false);
  });
});
