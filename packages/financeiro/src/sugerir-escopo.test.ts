import { describe, expect, it } from 'vitest';
import { CATEGORIAS_PADRAO, sugerirEscopo } from './index';

describe('sugerirEscopo', () => {
  it('sugere PF para gastos claramente pessoais', () => {
    for (const nome of ['Moradia', 'Mercado e alimentação', 'Saúde', 'Luz', 'Escola do filho', 'Academia']) {
      expect(sugerirEscopo(nome, 'despesa')).toBe('pf');
    }
  });

  it('sugere PJ para o que é do negócio', () => {
    for (const nome of ['Shows', 'Equipe', 'Logística', 'Administrativo', 'Imóvel', 'Equipamento', 'Impostos']) {
      expect(sugerirEscopo(nome, 'despesa')).toBe('pj');
    }
  });

  it('receita pessoal (salário, pró-labore recebido) é PF; cachê é PJ', () => {
    expect(sugerirEscopo('Salário', 'receita')).toBe('pf');
    expect(sugerirEscopo('Pró-labore recebido', 'receita')).toBe('pf');
    expect(sugerirEscopo('Cachê', 'receita')).toBe('pj');
  });

  it('não liga para maiúscula nem acento', () => {
    expect(sugerirEscopo('SAÚDE', 'despesa')).toBe('pf');
    expect(sugerirEscopo('saude', 'despesa')).toBe('pf');
  });

  it('nome desconhecido fica no PJ (como antes)', () => {
    expect(sugerirEscopo('Categoria nova', 'despesa')).toBe('pj');
  });

  it('concorda com o caixa já definido nas categorias padrão', () => {
    for (const c of CATEGORIAS_PADRAO) {
      if (c.escopo === 'pf') expect(sugerirEscopo(c.nome, c.tipo)).toBe('pf');
    }
  });
});
