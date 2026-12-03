import { describe, expect, it } from 'vitest';
import { intervaloDe, rotuloDoIntervalo } from './periodos';

describe('períodos dos relatórios', () => {
  it('semana vai de segunda a domingo', () => {
    // 03/12/2026 é quinta-feira.
    expect(intervaloDe('semana', '2026-12-03')).toMatchObject({ de: '2026-11-30', ate: '2026-12-06' });
    // Domingo pertence à semana que começou na segunda anterior.
    expect(intervaloDe('semana', '2026-12-06')).toMatchObject({ de: '2026-11-30', ate: '2026-12-06' });
    // Segunda começa uma semana nova.
    expect(intervaloDe('semana', '2026-12-07')).toMatchObject({ de: '2026-12-07', ate: '2026-12-13' });
  });

  it('semana anterior e mesma semana do ano passado (52 semanas antes, também de segunda a domingo)', () => {
    const s = intervaloDe('semana', '2026-12-03');
    expect(s.anterior).toEqual({ de: '2026-11-23', ate: '2026-11-29' });
    expect(s.anoPassado).toEqual({ de: '2025-12-01', ate: '2025-12-07' });
  });

  it('mês: anterior e mesmo mês do ano passado, com fevereiro e virada de ano certos', () => {
    const m = intervaloDe('mes', '2027-03-15');
    expect(m).toMatchObject({ de: '2027-03-01', ate: '2027-03-31' });
    expect(m.anterior).toEqual({ de: '2027-02-01', ate: '2027-02-28' });
    expect(m.anoPassado).toEqual({ de: '2026-03-01', ate: '2026-03-31' });
    expect(intervaloDe('mes', '2027-01-10').anterior).toEqual({ de: '2026-12-01', ate: '2026-12-31' });
  });

  it('dia: ontem e o mesmo dia da semana do ano passado', () => {
    const d = intervaloDe('dia', '2026-12-03');
    expect(d).toMatchObject({ de: '2026-12-03', ate: '2026-12-03' });
    expect(d.anterior).toEqual({ de: '2026-12-02', ate: '2026-12-02' });
    expect(d.anoPassado).toEqual({ de: '2025-12-04', ate: '2025-12-04' });
  });

  it('rótulos em português', () => {
    expect(rotuloDoIntervalo('dia', '2026-12-03')).toBe('Quinta-feira, 03/12/2026');
    expect(rotuloDoIntervalo('semana', '2026-12-03')).toBe('Semana de 30/11 a 06/12/2026');
    expect(rotuloDoIntervalo('mes', '2026-12-03')).toBe('Dezembro de 2026');
  });
});
