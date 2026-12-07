import { describe, expect, it } from 'vitest';
import { calcularPartes, centavosDoTexto, destinosDoRateio, pontosBaseDoTexto, type LinhaRateio } from './rateio-logica';

const linha = (eventoId: string, cacheCentavos: number | null, quantidade = '', marcado = true): LinhaRateio => ({
  eventoId,
  rotulo: eventoId,
  cacheCentavos,
  marcado,
  quantidade,
});

describe('Dividir entre shows (tela)', () => {
  it('lê valor e percentual como digitados', () => {
    expect(centavosDoTexto('1.234,56')).toBe(123456);
    expect(centavosDoTexto('300')).toBe(30000);
    expect(centavosDoTexto('abc')).toBeNull();
    expect(pontosBaseDoTexto('33,34')).toBe(3334);
    expect(pontosBaseDoTexto('101')).toBeNull();
  });

  it('partes iguais: só as linhas marcadas, sobra no primeiro', () => {
    const r = calcularPartes(10000, [linha('a', 1), linha('b', 1), linha('c', 1), linha('d', 1, '', false)], 'igual', 'valor');
    expect(r).toEqual({ valores: [3334, 3333, 3333], aviso: '' });
  });

  it('pelo cachê: pesos 9.000 e 6.000', () => {
    expect(calcularPartes(100000, [linha('a', 900000), linha('b', 600000)], 'cache', 'valor').valores).toEqual([60000, 40000]);
    expect(calcularPartes(100000, [linha('a', 900000), linha('b', null)], 'cache', 'valor').aviso).toMatch(/sem cachê/);
  });

  it('manual: mostra quanto falta ou passou', () => {
    expect(calcularPartes(90000, [linha('a', 1, '300,00'), linha('b', 1, '500,00')], 'manual', 'valor').aviso).toMatch(/Faltam R\$\s?100,00/);
    expect(calcularPartes(90000, [linha('a', 1, '50'), linha('b', 1, '50')], 'manual', 'percentual')).toEqual({ valores: [45000, 45000], aviso: '' });
    expect(calcularPartes(90000, [linha('a', 1, '50'), linha('b', 1, '40')], 'manual', 'percentual').aviso).toMatch(/Faltam 10%/);
  });

  it('sem valor, avisa', () => {
    expect(calcularPartes(null, [linha('a', 1)], 'igual', 'valor').aviso).toMatch(/Informe o valor/);
  });

  it('monta os destinos para o servidor', () => {
    expect(destinosDoRateio({ modo: 'igual', tipoManual: 'valor', destinos: [{ eventoId: 'a', quantidade: '' }] })).toEqual([{ eventoId: 'a' }]);
    expect(destinosDoRateio({ modo: 'manual', tipoManual: 'percentual', destinos: [{ eventoId: 'a', quantidade: '100' }] })).toEqual([
      { eventoId: 'a', percentualBp: 10000 },
    ]);
    expect(() => destinosDoRateio({ modo: 'manual', tipoManual: 'valor', destinos: [{ eventoId: 'a', quantidade: '' }] })).toThrow();
  });
});
