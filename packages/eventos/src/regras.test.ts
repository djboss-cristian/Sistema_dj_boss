import { describe, expect, it } from 'vitest';
import {
  alertasDoDia,
  bpDePercentual,
  cacheArtistico,
  calcularMargem,
  comissaoDoShow,
  comissaoPorParcela,
  fatiasDoShow,
  percentualDeBp,
  classificarMargem,
  comissaoCentavos,
  esperadoDoRepasse,
  quartaDoRepasse,
  ratear,
  rotuloEvento,
} from './regras';

describe('quarta do repasse', () => {
  it('é a quarta-feira seguinte ao show', () => {
    expect(quartaDoRepasse('2026-12-05')).toBe('2026-12-09'); // sábado -> quarta seguinte
    expect(quartaDoRepasse('2026-12-06')).toBe('2026-12-09'); // domingo
    expect(quartaDoRepasse('2026-12-08')).toBe('2026-12-09'); // terça -> dia seguinte
    expect(quartaDoRepasse('2026-12-31')).toBe('2027-01-06'); // virada de ano
  });
  it('show numa quarta vai para a quarta da semana seguinte', () => {
    expect(quartaDoRepasse('2026-12-02')).toBe('2026-12-09');
  });
});

describe('comissão de 20%', () => {
  it('calcula em centavos inteiros', () => {
    expect(comissaoCentavos(800000, 2000)).toBe(160000);
  });
  it('arredonda centavos ímpares e a soma fecha com o cachê', () => {
    expect(comissaoCentavos(100001, 2000)).toBe(20000); // 20000,2
    expect(comissaoCentavos(100003, 2000)).toBe(20001); // 20000,6
    expect(comissaoCentavos(12345, 2000)).toBe(2469);
    expect(esperadoDoRepasse(100003, 0, 2000)).toBe(80002);
    expect(esperadoDoRepasse(100003, 0, 2000) + comissaoCentavos(100003, 2000)).toBe(100003);
  });
});

describe('cachê artístico × ajuda de custo', () => {
  it('a comissão vale só sobre o cachê artístico; o repasse é o total menos a comissão', () => {
    expect(cacheArtistico(900000, 180000)).toBe(720000);
    expect(comissaoDoShow(900000, 180000, 2000)).toBe(144000);
    expect(esperadoDoRepasse(900000, 180000, 2000)).toBe(756000);
  });

  it('comissão editável: 10% dá 72000', () => {
    expect(comissaoDoShow(900000, 180000, 1000)).toBe(72000);
    expect(esperadoDoRepasse(900000, 180000, 1000)).toBe(828000);
  });

  it('a ajuda vai inteira na última parcela', () => {
    expect(fatiasDoShow([300000, 300000, 300000], 180000)).toEqual([
      { artistico: 300000, ajuda: 0 },
      { artistico: 300000, ajuda: 0 },
      { artistico: 120000, ajuda: 180000 },
    ]);
    expect(fatiasDoShow([900000], 180000)).toEqual([{ artistico: 720000, ajuda: 180000 }]);
  });

  it('ajuda maior ou igual à última parcela dá erro', () => {
    expect(() => fatiasDoShow([300000, 300000, 300000], 350000)).toThrow('A última parcela precisa ser maior que a ajuda de custo');
    expect(() => fatiasDoShow([300000, 300000, 300000], 300000)).toThrow('A última parcela precisa ser maior que a ajuda de custo');
  });

  it('show antigo (ajuda 0) dá exatamente os mesmos valores de antes', () => {
    for (const total of [100001, 100003, 12345, 800000, 1000000, 999999]) {
      for (const bp of [0, 1000, 1250, 2000, 10000]) {
        const comissaoAntes = comissaoCentavos(total, bp);
        expect(cacheArtistico(total, 0)).toBe(total);
        expect(comissaoDoShow(total, 0, bp)).toBe(comissaoAntes);
        expect(esperadoDoRepasse(total, 0, bp)).toBe(total - comissaoAntes);
      }
    }
    const parcelas = [333334, 333333, 333333];
    expect(fatiasDoShow(parcelas, 0).map((f) => f.artistico)).toEqual(parcelas);
    expect(comissaoPorParcela(1000000, 2000, fatiasDoShow(parcelas, 0).map((f) => f.artistico))).toEqual([66666, 66666, 66668]);
  });
});

describe('percentual digitado', () => {
  it('converte para pontos-base, com vírgula ou ponto', () => {
    expect(bpDePercentual('20')).toBe(2000);
    expect(bpDePercentual('10')).toBe(1000);
    expect(bpDePercentual('12,5')).toBe(1250);
    expect(bpDePercentual(' 6.25 % ')).toBe(625);
    expect(bpDePercentual('0')).toBe(0);
    expect(bpDePercentual('')).toBeNull();
  });
  it('recusa texto que não é número', () => {
    expect(() => bpDePercentual('dez')).toThrow(/percentual/i);
    expect(() => bpDePercentual('1,234')).toThrow(/percentual/i);
  });
  it('mostra pontos-base como percentual', () => {
    expect(percentualDeBp(2000)).toBe('20');
    expect(percentualDeBp(1250)).toBe('12,5');
    expect(percentualDeBp(625)).toBe('6,25');
  });
});

describe('margem e rateio', () => {
  it('rateia o custo fixo pelos shows do mês', () => {
    expect(ratear(1000000, 4)).toBe(250000);
    expect(ratear(1000001, 3)).toBe(333334);
    expect(ratear(500000, 0)).toBeNull();
  });
  it('margem = (cachê − comissão − custos − rateio) ÷ cachê', () => {
    const m = calcularMargem({ cacheCentavos: 1000000, comissaoCentavos: 200000, custosCentavos: 50000, rateioCentavos: 150000 });
    expect(m.liquidoCentavos).toBe(750000);
    expect(m.resultadoCentavos).toBe(600000);
    expect(m.margemBp).toBe(6000);
  });
  it('sem rateio (nenhum show no mês) a margem não desconta custo fixo', () => {
    const m = calcularMargem({ cacheCentavos: 1000000, comissaoCentavos: 200000, custosCentavos: 0, rateioCentavos: null });
    expect(m.margemBp).toBe(8000);
  });
  it('imposto configurado entra no resultado; sem imposto, nada muda', () => {
    const base = { cacheCentavos: 1000000, comissaoCentavos: 200000, custosCentavos: 50000, rateioCentavos: 150000 };
    const m = calcularMargem({ ...base, impostoCentavos: 60000 });
    expect(m.liquidoCentavos).toBe(690000);
    expect(m.resultadoCentavos).toBe(540000);
    expect(m.margemBp).toBe(5400);
    expect(calcularMargem(base).margemBp).toBe(6000);
  });
  it('classifica pelo marcador da Configuração', () => {
    const marcador = { boaBp: 6000, ressalvaBp: 5000 };
    expect(classificarMargem(6000, marcador)).toBe('vale');
    expect(classificarMargem(5999, marcador)).toBe('ressalva');
    expect(classificarMargem(5000, marcador)).toBe('ressalva');
    expect(classificarMargem(4999, marcador)).toBe('nao_vale');
    expect(classificarMargem(-1200, marcador)).toBe('nao_vale');
  });
});

describe('dobras e alertas de agenda', () => {
  const show = (id: string, inicio: string | null, fim: string | null, deslocamentos: { saida: string; chegada: string }[] = []) => ({
    id,
    data: '2026-12-12',
    inicio,
    fim,
    deslocamentos,
  });

  it('dois shows no mesmo dia sem conflito: dobra, sem alerta', () => {
    const a = show('a', '20:00', '22:00');
    const b = show('b', '23:30', '01:30', [{ saida: '2026-12-12 22:15:00', chegada: '2026-12-12 23:00:00' }]);
    expect(alertasDoDia([a, b])).toEqual([]);
  });

  it('horários sobrepostos geram alerta', () => {
    const alertas = alertasDoDia([show('a', '20:00', '22:00'), show('b', '21:30', '23:00')]);
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ tipo: 'sobreposicao', eventoIds: ['a', 'b'] });
  });

  it('sem horário de fim, o show dura 2 horas', () => {
    expect(alertasDoDia([show('a', '20:00', null), show('b', '21:59', null)])).toHaveLength(1);
    expect(alertasDoDia([show('a', '20:00', null), show('b', '22:00', null)])).toEqual([]);
  });

  it('show que passa da meia-noite conta até o fim', () => {
    expect(alertasDoDia([show('a', '23:00', '02:00'), show('b', '01:00', '03:00')])).toHaveLength(1);
  });

  it('deslocamento do show seguinte saindo antes do anterior terminar gera alerta', () => {
    const a = show('a', '20:00', '22:00');
    const b = show('b', '23:30', '01:00', [{ saida: '2026-12-12 21:30:00', chegada: '2026-12-12 23:00:00' }]);
    const alertas = alertasDoDia([a, b]);
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ tipo: 'deslocamento', eventoIds: ['a', 'b'] });
  });

  it('deslocamento que chega depois do início do próprio show gera alerta', () => {
    const a = show('a', '20:00', '22:00', [{ saida: '2026-12-12 18:00:00', chegada: '2026-12-12 20:30:00' }]);
    const alertas = alertasDoDia([a]);
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ tipo: 'deslocamento', eventoIds: ['a'] });
  });

  it('volta depois do show não é alerta', () => {
    const a = show('a', '20:00', '22:00', [
      { saida: '2026-12-12 17:00:00', chegada: '2026-12-12 19:00:00' },
      { saida: '2026-12-12 22:30:00', chegada: '2026-12-13 01:00:00' },
    ]);
    expect(alertasDoDia([a])).toEqual([]);
  });

  it('início de madrugada (antes das 06:00) é depois da meia-noite da noite do show', () => {
    expect(alertasDoDia([show('a', '22:00', '00:30'), show('b', '01:00', '03:00')])).toEqual([]);
    expect(alertasDoDia([show('a', '22:00', '01:30'), show('b', '01:00', '03:00')])).toHaveLength(1);
  });

  it('show sem horário não entra na verificação', () => {
    expect(alertasDoDia([show('a', null, null), show('b', '20:00', '22:00')])).toEqual([]);
  });
});

describe('rótulo do show', () => {
  it('usa o formato DD/MM - Nome do show', () => {
    expect(rotuloEvento({ data: '2026-12-05', nome: 'Rodeio Exemplo' })).toBe('05/12 - Rodeio Exemplo');
  });
});
