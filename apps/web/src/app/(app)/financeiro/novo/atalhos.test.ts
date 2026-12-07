import { describe, expect, it } from 'vitest';
import { aplicarAtalho } from './atalhos';

const desp = { modo: 'despesa' as const, forma: 'boleto', repeticao: 'unica' as const };

describe('aplicarAtalho', () => {
  it('Despesa de novo na despesa não limpa a categoria nem mexe na forma', () => {
    expect(aplicarAtalho(desp, 'despesa')).toEqual({ ...desp, limparCategoria: false });
  });
  it('de Compra no cartão para Despesa mantém a categoria e volta a forma para Pix', () => {
    expect(aplicarAtalho({ ...desp, forma: 'cartao_credito' }, 'despesa')).toEqual({ ...desp, forma: 'pix', limparCategoria: false });
  });
  it('de Despesa para Compra no cartão mantém a categoria', () => {
    expect(aplicarAtalho({ ...desp, repeticao: 'fixa_mensal' }, 'cartao')).toEqual({
      modo: 'despesa',
      forma: 'cartao_credito',
      repeticao: 'unica',
      limparCategoria: false,
    });
  });
  it('mudar o tipo limpa a categoria', () => {
    expect(aplicarAtalho(desp, 'receita').limparCategoria).toBe(true);
    expect(aplicarAtalho({ ...desp, modo: 'receita' }, 'cartao')).toMatchObject({ modo: 'despesa', forma: 'cartao_credito', limparCategoria: true });
    expect(aplicarAtalho({ ...desp, forma: 'cartao_credito' }, 'transferencia')).toMatchObject({ modo: 'transferencia', forma: 'pix', limparCategoria: true });
  });
});
