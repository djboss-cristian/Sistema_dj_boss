import { describe, expect, it } from 'vitest';
import { ehEntradaNoInicio, escopoInicial } from './tela-inicial';

const h = (c: Record<string, string> = {}) => new Headers(c);

describe('entrada no início (abrir "/" pelo navegador)', () => {
  it('endereço digitado, favorito, app instalado ou recarregar: é entrada', () => {
    expect(ehEntradaNoInicio('GET', '/', h({ 'sec-fetch-dest': 'document', 'sec-fetch-site': 'none' }))).toBe(true);
    // Navegador antigo, sem os cabeçalhos Sec-Fetch.
    expect(ehEntradaNoInicio('GET', '/', h())).toBe(true);
  });

  it('clicar em "Painel do dia" dentro do app não é entrada (o Painel continua acessível, sem volta em círculo)', () => {
    expect(ehEntradaNoInicio('GET', '/', h({ rsc: '1', 'sec-fetch-dest': 'empty' }))).toBe(false);
    expect(ehEntradaNoInicio('GET', '/', h({ rsc: '1', 'next-router-prefetch': '1' }))).toBe(false);
  });

  it('ação no Painel, outra tela ou recurso não é entrada', () => {
    expect(ehEntradaNoInicio('POST', '/', h({ 'next-action': 'abc' }))).toBe(false);
    expect(ehEntradaNoInicio('GET', '/eventos', h({ 'sec-fetch-dest': 'document' }))).toBe(false);
    expect(ehEntradaNoInicio('GET', '/', h({ 'sec-fetch-dest': 'image' }))).toBe(false);
  });
});

describe('caixa inicial do Financeiro', () => {
  it('sem caixa escolhido nesta sessão, vale a preferência; com escolha, vale a escolha', () => {
    expect(escopoInicial(undefined, 'pf')).toBe('pf');
    expect(escopoInicial(undefined, 'pj')).toBe('pj');
    expect(escopoInicial('pj', 'pf')).toBe('pj');
    expect(escopoInicial('pf', 'pj')).toBe('pf');
    expect(escopoInicial('lixo', 'pf')).toBe('pf');
  });
});
