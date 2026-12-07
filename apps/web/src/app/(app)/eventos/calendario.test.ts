import { describe, expect, it } from 'vitest';
import { agruparPorMes, statusAoTrocarDeVista } from './calendario';

describe('agruparPorMes', () => {
  it('lista vazia devolve []', () => {
    expect(agruparPorMes([])).toEqual([]);
  });

  it('agrupa por mês, em ordem de data, com título em pt-BR', () => {
    const itens = [
      { data: '2027-01-02', id: 'c' },
      { data: '2026-12-20', id: 'b' },
      { data: '2026-12-05', id: 'a' },
    ];
    const r = agruparPorMes(itens);
    expect(r.map((g) => g.mes)).toEqual(['2026-12', '2027-01']);
    expect(r.map((g) => g.titulo)).toEqual(['Dezembro de 2026', 'Janeiro de 2027']);
    expect(r[0]!.itens.map((i) => i.id)).toEqual(['a', 'b']);
    expect(r[1]!.itens.map((i) => i.id)).toEqual(['c']);
  });

  it('mantém a ordem original entre shows do mesmo dia', () => {
    const r = agruparPorMes([
      { data: '2026-12-05', id: 'x' },
      { data: '2026-12-05', id: 'y' },
    ]);
    expect(r[0]!.itens.map((i) => i.id)).toEqual(['x', 'y']);
  });
});

describe('statusAoTrocarDeVista', () => {
  it('entrar na cascata ou sair dela descarta o status', () => {
    expect(statusAoTrocarDeVista('cascata', 'mes', 'verde')).toBeUndefined();
    expect(statusAoTrocarDeVista('cascata', 'semana', 'todos')).toBeUndefined();
    expect(statusAoTrocarDeVista('mes', 'cascata', 'amarelo')).toBeUndefined();
    expect(statusAoTrocarDeVista('dia', 'cascata', undefined)).toBeUndefined();
  });
  it('entre mês, semana e dia mantém o status; dentro da cascata também', () => {
    expect(statusAoTrocarDeVista('mes', 'semana', 'cinza')).toBe('cinza');
    expect(statusAoTrocarDeVista('dia', 'mes', undefined)).toBeUndefined();
    expect(statusAoTrocarDeVista('cascata', 'cascata', 'todos')).toBe('todos');
  });
});
