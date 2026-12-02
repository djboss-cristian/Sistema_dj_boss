import { describe, expect, it } from 'vitest';
import {
  dividirEmParcelas,
  faturaDaCompra,
  formatarReais,
  ocorrenciasDoModelo,
  paraCentavos,
  somarMeses,
  statusExibido,
} from './regras';

describe('valores em centavos', () => {
  it('lê o valor como digitado no Brasil', () => {
    expect(paraCentavos('1.234,56')).toBe(123456);
    expect(paraCentavos('R$ 10')).toBe(1000);
    expect(paraCentavos('0,5')).toBe(50);
    expect(paraCentavos('3750')).toBe(375000);
    expect(paraCentavos(' 2.500,00 ')).toBe(250000);
  });

  it('recusa valor vazio, negativo, zero ou com mais de 2 casas', () => {
    for (const v of ['', 'abc', '-10', '0', '0,00', '10,555']) expect(() => paraCentavos(v)).toThrow(/valor/i);
  });

  it('mostra em reais sem usar float', () => {
    expect(formatarReais(123456)).toBe('R$ 1.234,56');
    expect(formatarReais(5)).toBe('R$ 0,05');
    expect(formatarReais(-250000)).toBe('-R$ 2.500,00');
  });
});

describe('parcelas', () => {
  it('somam exatamente o total, com a diferença nas primeiras', () => {
    expect(dividirEmParcelas(100000, 3)).toEqual([33334, 33333, 33333]);
    expect(dividirEmParcelas(1000, 10)).toEqual(Array(10).fill(100));
    const p = dividirEmParcelas(999999, 7);
    expect(p.reduce((a, b) => a + b, 0)).toBe(999999);
  });

  it('recusa número de parcelas inválido', () => {
    expect(() => dividirEmParcelas(1000, 0)).toThrow();
  });
});

describe('fatura da compra', () => {
  const cartao = { diaFechamento: 3, diaVencimento: 10 };

  it('compra antes do fechamento cai na fatura do mês', () => {
    expect(faturaDaCompra('2026-12-02', cartao)).toEqual({
      mesReferencia: '2026-12-01',
      fechamento: '2026-12-03',
      vencimento: '2026-12-10',
    });
  });

  it('compra no dia do fechamento ou depois vai para a fatura seguinte', () => {
    expect(faturaDaCompra('2026-12-03', cartao).mesReferencia).toBe('2027-01-01');
    expect(faturaDaCompra('2026-12-31', cartao)).toEqual({
      mesReferencia: '2027-01-01',
      fechamento: '2027-01-03',
      vencimento: '2027-01-10',
    });
  });

  it('vencimento antes do fechamento fica no mês seguinte', () => {
    expect(faturaDaCompra('2026-12-10', { diaFechamento: 20, diaVencimento: 5 })).toEqual({
      mesReferencia: '2026-12-01',
      fechamento: '2026-12-20',
      vencimento: '2027-01-05',
    });
  });

  it('dia 31 em mês curto vira o último dia do mês', () => {
    expect(faturaDaCompra('2027-02-15', { diaFechamento: 31, diaVencimento: 30 })).toEqual({
      mesReferencia: '2027-02-01',
      fechamento: '2027-02-28',
      vencimento: '2027-03-30',
    });
  });
});

describe('meses', () => {
  it('soma meses atravessando o ano', () => {
    expect(somarMeses('2026-11-01', 3)).toBe('2027-02-01');
    expect(somarMeses('2026-01-01', -1)).toBe('2025-12-01');
  });
});

describe('ocorrências de despesas recorrentes', () => {
  const base = { valorCentavos: 50000, diaVencimento: 10, mesVencimento: null, termino: null, numeroParcelas: null };

  it('fixa mensal gera um lançamento por mês até o horizonte', () => {
    const o = ocorrenciasDoModelo({ ...base, tipo: 'fixa_mensal', inicio: '2026-11-01' }, '2027-01-01');
    expect(o.map((x) => [x.competencia, x.vencimento, x.valorCentavos])).toEqual([
      ['2026-11-01', '2026-11-10', 50000],
      ['2026-12-01', '2026-12-10', 50000],
      ['2027-01-01', '2027-01-10', 50000],
    ]);
  });

  it('fixa sem valor gera lançamentos pendentes de valor', () => {
    const o = ocorrenciasDoModelo({ ...base, valorCentavos: null, tipo: 'fixa_mensal', inicio: '2026-12-01' }, '2026-12-01');
    expect(o).toEqual([{ competencia: '2026-12-01', vencimento: '2026-12-10', valorCentavos: null }]);
  });

  it('fixa com prazo para no término', () => {
    const o = ocorrenciasDoModelo({ ...base, tipo: 'fixa_prazo', inicio: '2026-11-01', termino: '2026-12-01' }, '2027-06-01');
    expect(o.map((x) => x.competencia)).toEqual(['2026-11-01', '2026-12-01']);
  });

  it('parcelada gera todas as parcelas, somando o total', () => {
    const o = ocorrenciasDoModelo(
      { ...base, tipo: 'parcelada', inicio: '2026-12-01', valorCentavos: 100000, numeroParcelas: 3 },
      '2026-12-01',
    );
    expect(o.map((x) => [x.competencia, x.valorCentavos, x.parcelaNumero, x.parcelaTotal])).toEqual([
      ['2026-12-01', 33334, 1, 3],
      ['2027-01-01', 33333, 2, 3],
      ['2027-02-01', 33333, 3, 3],
    ]);
  });

  it('balão anual em 10 vezes começa no mês do balão de cada ano', () => {
    const o = ocorrenciasDoModelo(
      { ...base, tipo: 'balao_anual', inicio: '2026-01-01', mesVencimento: 6, numeroParcelas: 10, valorCentavos: 1000000 },
      '2027-07-01',
    );
    expect(o[0]).toMatchObject({ competencia: '2026-06-01', valorCentavos: 100000, parcelaNumero: 1, parcelaTotal: 10 });
    expect(o[9]).toMatchObject({ competencia: '2027-03-01', parcelaNumero: 10 });
    expect(o[10]).toMatchObject({ competencia: '2027-06-01', parcelaNumero: 1 });
    expect(o).toHaveLength(12);
  });

  it('balão sem valor fica pendente de valor', () => {
    const o = ocorrenciasDoModelo(
      { ...base, tipo: 'balao_anual', inicio: '2026-01-01', mesVencimento: 6, numeroParcelas: 2, valorCentavos: null },
      '2026-12-01',
    );
    expect(o.map((x) => x.valorCentavos)).toEqual([null, null]);
  });
});

describe('status exibido', () => {
  const hoje = '2026-12-02';
  it('calcula atrasado e pendente de valor', () => {
    expect(statusExibido({ status: 'previsto', valorCentavos: 100, vencimento: '2026-12-01' }, hoje)).toBe('atrasado');
    expect(statusExibido({ status: 'previsto', valorCentavos: 100, vencimento: '2026-12-02' }, hoje)).toBe('previsto');
    expect(statusExibido({ status: 'previsto', valorCentavos: null, vencimento: '2026-11-01' }, hoje)).toBe('pendente_valor');
    expect(statusExibido({ status: 'pago', valorCentavos: 100, vencimento: '2026-11-01' }, hoje)).toBe('pago');
    expect(statusExibido({ status: 'cancelado', valorCentavos: null, vencimento: '2026-11-01' }, hoje)).toBe('cancelado');
  });
});
