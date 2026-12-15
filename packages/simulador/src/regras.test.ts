import { describe, expect, it } from 'vitest';
import { calcularSimulacao, kmPorLitroEmDecimos, propostaExterna, validarEntrada, type ContextoSimulacao } from './regras';

const ctx: ContextoSimulacao = {
  aliquotaImpostoBp: null,
  custoFixoCentavos: 0,
  showsNoMes: 0,
  marcador: { boaBp: 6000, ressalvaBp: 5000 },
};

/** Entrada mínima de carro: só o que o teste mexe muda. */
const base = (mais: Record<string, unknown> = {}) =>
  validarEntrada({
    origem: 'Curitiba/PR',
    destino: 'Londrina/PR',
    distanciaKm: 0,
    transporte: 'carro',
    kmPorLitro: '10',
    precoLitroCentavos: 600,
    precoLitroData: '2026-12-01',
    pessoas: 1,
    alimentacaoPorPessoaCentavos: 0,
    cacheCentavos: 1_000_000,
    comissaoBp: 0,
    data: '2027-01-15',
    ...mais,
  });

describe('cálculo do simulador', () => {
  it('combustível = distância ida e volta ÷ consumo × preço do litro, em centavos', () => {
    // 800 km ÷ 9,5 km/l × R$ 6,19 = R$ 521,26 (521,263...)
    const a = calcularSimulacao(base({ distanciaKm: 800, kmPorLitro: '9,5', precoLitroCentavos: 619 }), ctx);
    expect(a.linhas.find((l) => l.chave === 'combustivel')?.valorCentavos).toBe(52126);
  });

  it('pedágios somam as praças; transporte e alimentação multiplicam por pessoa', () => {
    const a = calcularSimulacao(
      base({
        transporte: 'aereo',
        kmPorLitro: '',
        precoLitroCentavos: null,
        precoLitroData: '',
        passagemPorPessoaCentavos: 80_000,
        passagemData: '2026-12-01',
        pessoas: 3,
        alimentacaoPorPessoaCentavos: 5_000,
      }),
      ctx,
    );
    expect(a.linhas.find((l) => l.chave === 'transporte')?.valorCentavos).toBe(240_000);
    expect(a.linhas.find((l) => l.chave === 'alimentacao')?.valorCentavos).toBe(15_000);
    expect(a.linhas.some((l) => l.chave === 'combustivel')).toBe(false);

    const p = calcularSimulacao(base({ pedagios: [{ nome: 'Praça A', valorCentavos: 2_590 }, { nome: 'Praça B', valorCentavos: 1_010 }] }), ctx);
    expect(p.linhas.find((l) => l.chave === 'pedagios')?.valorCentavos).toBe(3_600);
  });

  it('alimentação coberta pelo contratante continua como linha própria, marcada', () => {
    const a = calcularSimulacao(base({ pessoas: 2, alimentacaoPorPessoaCentavos: 4_000, alimentacaoCoberta: true }), ctx);
    const l = a.linhas.find((x) => x.chave === 'alimentacao');
    expect(l?.valorCentavos).toBe(8_000);
    expect(l?.nota).toMatch(/contratante/i);
  });

  it('outros: valor × pessoas (sem pessoas, conta uma vez)', () => {
    const a = calcularSimulacao(
      base({
        outros: [
          { nome: 'Seguro', valorCentavos: 10_000 },
          { nome: 'Diária', valorCentavos: 5_000, pessoas: 4 },
        ],
      }),
      ctx,
    );
    expect(a.linhas.filter((l) => l.chave === 'outros').map((l) => l.valorCentavos)).toEqual([10_000, 20_000]);
  });

  it('comissão de 20% por padrão e imposto pela alíquota da Configuração', () => {
    const e = validarEntrada({ ...base(), comissaoBp: undefined });
    expect(e.comissaoBp).toBe(2000);
    const a = calcularSimulacao(e, { ...ctx, aliquotaImpostoBp: 600 });
    expect(a.comissaoCentavos).toBe(200_000);
    expect(a.impostoCentavos).toBe(60_000);
    expect(a.liquidoCentavos).toBe(740_000);
  });

  it('regime do artista define o imposto; sem regime usa o fallback da agência', () => {
    const e = validarEntrada({ ...base(), comissaoBp: 0 });
    // MEI: isento mesmo com alíquota da agência configurada.
    const mei = calcularSimulacao(e, { ...ctx, aliquotaImpostoBp: 600, regimeTributario: 'mei' });
    expect(mei.impostoCentavos).toBe(0);
    // Simples Nacional: aplica a alíquota efetiva do Simples (padrão 15,50%), não a da agência.
    const simples = calcularSimulacao(e, { ...ctx, aliquotaImpostoBp: 600, regimeTributario: 'simples_nacional' });
    expect(simples.impostoCentavos).toBe(155_000);
    // Sem regime (artista sem cadastro): cai na alíquota da agência.
    const semRegime = calcularSimulacao(e, { ...ctx, aliquotaImpostoBp: 600, regimeTributario: null });
    expect(semRegime.impostoCentavos).toBe(60_000);
    // Sem regime e sem alíquota da agência: imposto zero.
    const nenhum = calcularSimulacao(e, { ...ctx, aliquotaImpostoBp: null, regimeTributario: null });
    expect(nenhum.impostoCentavos).toBe(0);
  });

  it('com ajuda de custo, a comissão vale só sobre o cachê artístico (igual ao show)', () => {
    const e = validarEntrada({ ...base(), cacheCentavos: 900_000, ajudaCustoCentavos: 180_000, comissaoBp: 2000 });
    expect(calcularSimulacao(e, ctx).comissaoCentavos).toBe(144_000);
    const e10 = validarEntrada({ ...base(), cacheCentavos: 900_000, ajudaCustoCentavos: 180_000, comissaoBp: 1000 });
    expect(calcularSimulacao(e10, ctx).comissaoCentavos).toBe(72_000);
    // Sem ajuda (entrada antiga): nada muda.
    const antigo = validarEntrada({ ...base(), cacheCentavos: 900_000, comissaoBp: 2000 });
    expect(antigo.ajudaCustoCentavos).toBe(0);
    expect(calcularSimulacao(antigo, ctx).comissaoCentavos).toBe(180_000);
    expect(() => validarEntrada({ ...base(), cacheCentavos: 900_000, ajudaCustoCentavos: 900_000 })).toThrow(/ajuda de custo/i);
  });

  it('rateio = custo fixo do mês ÷ (shows já previstos + este)', () => {
    const a = calcularSimulacao(base(), { ...ctx, custoFixoCentavos: 900_000, showsNoMes: 2 });
    expect(a.showsConsiderados).toBe(3);
    expect(a.rateioCentavos).toBe(300_000);
    expect(a.resultadoCentavos).toBe(700_000);
  });

  describe('marcador nos limites (centavos inteiros)', () => {
    const comCusto = (custo: number) => calcularSimulacao(base({ outros: custo ? [{ nome: 'Custo', valorCentavos: custo }] : [] }), ctx);
    it('60,00% exatos: vale a pena', () => {
      const a = comCusto(400_000);
      expect(a.margemBp).toBe(6000);
      expect(a.classe).toBe('vale');
    });
    it('59,99%: com ressalva', () => {
      const a = comCusto(400_100);
      expect(a.margemBp).toBe(5999);
      expect(a.classe).toBe('ressalva');
    });
    it('50,00% exatos: com ressalva', () => {
      const a = comCusto(500_000);
      expect(a.margemBp).toBe(5000);
      expect(a.classe).toBe('ressalva');
    });
    it('49,99%: não vale', () => {
      const a = comCusto(500_100);
      expect(a.margemBp).toBe(4999);
      expect(a.classe).toBe('nao_vale');
    });
    it('limites editáveis na Configuração', () => {
      const a = calcularSimulacao(base({ outros: [{ nome: 'Custo', valorCentavos: 400_000 }] }), { ...ctx, marcador: { boaBp: 7000, ressalvaBp: 6000 } });
      expect(a.classe).toBe('ressalva');
    });
  });

  it('não existe campo de hospedagem', () => {
    const e = base({ hospedagemCentavos: 50_000 });
    expect(JSON.stringify(e)).not.toMatch(/hosped/i);
  });
});

describe('validação da entrada', () => {
  it('carro exige consumo, preço do litro e data', () => {
    expect(() => base({ kmPorLitro: '' })).toThrow(/consumo/i);
    expect(() => base({ precoLitroCentavos: null })).toThrow(/preço do litro/i);
    expect(() => base({ precoLitroData: '' })).toThrow(/data do preço/i);
  });
  it('aéreo ou ônibus exige o valor por pessoa e a data da cotação', () => {
    expect(() => base({ transporte: 'onibus' })).toThrow(/passagem/i);
    expect(() => base({ transporte: 'onibus', passagemPorPessoaCentavos: 10_000 })).toThrow(/cotação/i);
  });
  it('consumo aceita vírgula e vira décimos de km/l', () => {
    expect(kmPorLitroEmDecimos('9,5')).toBe(95);
    expect(kmPorLitroEmDecimos('12')).toBe(120);
    expect(() => kmPorLitroEmDecimos('9,55')).toThrow();
  });
});

describe('proposta externa', () => {
  const entrada = base({
    distanciaKm: 600,
    pedagios: [{ nome: 'Praça', valorCentavos: 3_333 }],
    outros: [{ nome: 'Custo secreto', valorCentavos: 12_345 }],
    comissaoBp: 2000,
    incluso: 'Show de 2 horas\nEquipe técnica',
  });
  const p = propostaExterna(entrada, { titulo: 'Show em Londrina', contratante: 'Casa Exemplo', nomeExibicao: 'DJ Boss' });

  it('leva só cachê e o que está incluído', () => {
    expect(p.cacheCentavos).toBe(1_000_000);
    expect(p.incluso).toEqual(['Show de 2 horas', 'Equipe técnica']);
    expect(Object.keys(p).sort()).toEqual(['cacheCentavos', 'cidade', 'contratante', 'data', 'incluso', 'nomeExibicao', 'titulo'].sort());
  });

  it('nunca contém custo, margem, comissão, rateio ou marcador', () => {
    const texto = JSON.stringify(p);
    for (const proibido of ['margem', 'comiss', 'rateio', 'classe', 'marcador', 'custo', 'pedag', 'combust', '3333', '12345', '200000']) {
      expect(texto.toLowerCase()).not.toContain(proibido);
    }
  });
});
