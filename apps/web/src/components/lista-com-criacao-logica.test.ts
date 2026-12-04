import { describe, expect, it } from 'vitest';
import { deveMostrarCriar, filtrarItens, moverIndice, normalizar } from './lista-com-criacao-logica';

const itens = [
  { id: '1', nome: 'Pedágio' },
  { id: '2', nome: 'Combustível' },
  { id: '3', nome: 'Alimentação' },
];

describe('lista com criação: lógica', () => {
  it('normaliza ignorando caixa, acento e espaços nas pontas', () => {
    expect(normalizar('  PEDÁGIO ')).toBe('pedagio');
  });

  it('"pedagio" encontra "Pedágio"', () => {
    expect(filtrarItens(itens, 'pedagio').map((i) => i.id)).toEqual(['1']);
    expect(filtrarItens(itens, 'ALIMENT').map((i) => i.id)).toEqual(['3']);
  });

  it('texto vazio mostra todos e não oferece Criar', () => {
    expect(filtrarItens(itens, '  ')).toHaveLength(3);
    expect(deveMostrarCriar(itens, '')).toBe(false);
    expect(deveMostrarCriar(itens, '   ')).toBe(false);
  });

  it('nome exato (sem caixa/acento) esconde Criar; nome novo ou parcial mostra', () => {
    expect(deveMostrarCriar(itens, 'pedagio')).toBe(false);
    expect(deveMostrarCriar(itens, 'COMBUSTIVEL')).toBe(false);
    expect(deveMostrarCriar(itens, 'Pedá')).toBe(true);
    expect(deveMostrarCriar(itens, 'Hospedagem')).toBe(true);
  });

  it('ArrowDown dá a volta no fim e ArrowUp no início', () => {
    expect(moverIndice(-1, 1, 3)).toBe(0);
    expect(moverIndice(2, 1, 3)).toBe(0);
    expect(moverIndice(0, -1, 3)).toBe(2);
    expect(moverIndice(-1, -1, 3)).toBe(2);
    expect(moverIndice(1, 1, 3)).toBe(2);
  });

  it('sem opções o índice fica em -1', () => {
    expect(moverIndice(-1, 1, 0)).toBe(-1);
  });
});
