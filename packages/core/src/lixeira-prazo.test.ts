import { describe, expect, it } from 'vitest';
import { diasRestantesNaLixeira } from './lixeira';

describe('prazo da lixeira', () => {
  it('conta os dias que faltam pelo dia de São Paulo', () => {
    // 2026-12-03 23:30 em São Paulo = 2026-12-04 02:30 UTC.
    const noite = new Date('2026-12-04T02:30:00Z');
    expect(diasRestantesNaLixeira(noite, '2026-12-03', 30)).toBe(30);
    expect(diasRestantesNaLixeira(noite, '2026-12-06', 30)).toBe(27);
    expect(diasRestantesNaLixeira(noite, '2027-01-01', 30)).toBe(1);
  });

  it('no último dia sobra 0 e depois do prazo nunca fica negativo', () => {
    const d = new Date('2026-12-03T15:00:00Z');
    expect(diasRestantesNaLixeira(d, '2027-01-02', 30)).toBe(0);
    expect(diasRestantesNaLixeira(d, '2027-03-01', 30)).toBe(0);
  });
});
