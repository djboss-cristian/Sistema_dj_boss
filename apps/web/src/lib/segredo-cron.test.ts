import { describe, expect, it } from 'vitest';
import { autorizacaoConfere } from './segredo-cron';

describe('Authorization das rotinas agendadas', () => {
  const segredo = 'segredo-ficticio-de-teste-123';

  it('aceita só "Bearer <segredo>" exato', () => {
    expect(autorizacaoConfere(`Bearer ${segredo}`, segredo)).toBe(true);
    expect(autorizacaoConfere(`Bearer ${segredo}x`, segredo)).toBe(false);
    expect(autorizacaoConfere(`Bearer ${segredo.slice(0, -1)}`, segredo)).toBe(false);
    expect(autorizacaoConfere(`bearer ${segredo}`, segredo)).toBe(false);
    expect(autorizacaoConfere(segredo, segredo)).toBe(false);
  });

  it('sem cabeçalho ou sem segredo configurado: recusa', () => {
    expect(autorizacaoConfere(null, segredo)).toBe(false);
    expect(autorizacaoConfere('', segredo)).toBe(false);
    expect(autorizacaoConfere('Bearer ', undefined)).toBe(false);
    expect(autorizacaoConfere('Bearer ', '')).toBe(false);
  });

  it('tamanhos diferentes e caracteres fora do ASCII não quebram a comparação', () => {
    expect(autorizacaoConfere('Bearer é', 'e')).toBe(false);
    expect(autorizacaoConfere(`Bearer ${'a'.repeat(5000)}`, segredo)).toBe(false);
  });
});
