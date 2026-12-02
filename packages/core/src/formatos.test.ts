import { describe, expect, it } from 'vitest';
import { dataCurta, dataHora, rotuloShow } from './index';

describe('formatos de data (America/Sao_Paulo)', () => {
  it('rótulo de show é DD/MM - Nome do show', () => {
    expect(rotuloShow(new Date('2026-12-05T23:00:00-03:00'), 'Festa Exemplo')).toBe('05/12 - Festa Exemplo');
  });

  it('usa o dia de São Paulo, não o de UTC', () => {
    // 02:30 UTC do dia 6 ainda é dia 5 em São Paulo.
    expect(rotuloShow(new Date('2026-12-06T02:30:00Z'), 'Show Exemplo')).toBe('05/12 - Show Exemplo');
  });

  it('data curta e data com hora', () => {
    const d = new Date('2026-01-09T13:05:00-03:00');
    expect(dataCurta(d)).toBe('09/01');
    expect(dataHora(d)).toBe('09/01/2026 13:05');
  });
});
