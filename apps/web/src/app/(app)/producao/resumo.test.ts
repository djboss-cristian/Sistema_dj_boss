import { describe, expect, it } from 'vitest';
import { mesValido, plural, resumosPorMes, textoDoProgresso } from './resumo';

const c = (data: string, pct: number, statusFicha = 'em_edicao') => ({ data, statusFicha, progresso: { pct, faltam: 0 } });

describe('resumosPorMes', () => {
  it('conta o mês inteiro, de todos os status; pronto = 100%', () => {
    const r = resumosPorMes([
      c('2026-12-05', 100, 'pronta'),
      c('2026-12-10', 40, 'sem_ficha'),
      c('2026-12-20', 100, 'em_edicao'),
      c('2026-12-28', 0, 'sem_ficha'),
      c('2027-01-03', 90),
    ]);
    expect(r.map((x) => x.texto)).toEqual(['Dezembro de 2026 · 4 shows · 2 prontos', 'Janeiro de 2027 · 1 show · 0 prontos']);
  });

  it('singular e plural', () => {
    expect(resumosPorMes([c('2026-12-05', 100)])[0]!.texto).toBe('Dezembro de 2026 · 1 show · 1 pronto');
    expect(plural(0, 'pronto', 'prontos')).toBe('0 prontos');
    expect(plural(1, 'show', 'shows')).toBe('1 show');
  });

  it('sem shows, sem resumo', () => {
    expect(resumosPorMes([])).toEqual([]);
  });
});

describe('textoDoProgresso', () => {
  it('abaixo de 100 diz quanto falta; em 100 diz Pronto', () => {
    expect(textoDoProgresso({ pct: 80, faltam: 2 })).toBe('80% · faltam 2');
    expect(textoDoProgresso({ pct: 100, faltam: 0 })).toBe('100% · Pronto');
  });
});

describe('mesValido', () => {
  it('só aceita texto AAAA-MM; repetido (lista) ou lixo é ignorado', () => {
    expect(mesValido('2026-12')).toBe('2026-12');
    expect(mesValido(['2026-12', '2027-01'])).toBeUndefined();
    expect(mesValido('2026-13')).toBeUndefined();
    expect(mesValido('2026-1')).toBeUndefined();
    expect(mesValido(undefined)).toBeUndefined();
  });
});
