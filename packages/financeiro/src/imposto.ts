/**
 * Imposto sobre o cachê por regime tributário do artista.
 *
 * Cada artista/entidade tem seu regime (MEI, Simples Nacional, Lucro Presumido,
 * Lucro Real). O imposto é calculado com base na base de cálculo do regime:
 * - mei: isento (não paga imposto federal sobre faturamento).
 * - simples_nacional: percentual sobre o faturamento (alíquota efetiva do Simples).
 * - lucro_presumido: percentual sobre a base presumida (8% do faturamento, ex.).
 * - lucro_real: percentual sobre o lucro real (base = faturamento - custos).
 *
 * Quando o artista não tem regime definido, usa a alíquota única da Configuração
 * (`aliquota_imposto`) como fallback da agência.
 * Valores sempre em centavos inteiros. Nunca float.
 */

import { z } from 'zod';

export type RegimeTributario = 'mei' | 'simples_nacional' | 'lucro_presumido' | 'lucro_real' | null;

export const VALORES_REGIME_TRIBUTARIO: RegimeTributario[] = ['mei', 'simples_nacional', 'lucro_presumido', 'lucro_real', null];

export const esquemaRegimeTributario = z
  .enum(['mei', 'simples_nacional', 'lucro_presumido', 'lucro_real'])
  .nullish()
  .refine(() => true, 'Escolha um regime tributário ou deixe vazio para usar o da agência.');

/** Alíquota efetiva (bp) do Simples Nacional para serviços (Anexo V). Ajustar com o contador. */
const SIMPLES_ANEXO_V_TETO_ANUAL = 4_800_000_00; // R$ 4,8 milhões em centavos
/** Alíquota efetiva inicial Simples Nacional para serviços (Anexo V) */
const SIMPLES_ANEXO_V_ALIQUOTA_BP = 1550; // 15,50%

/** Presunção de lucro para serviços (Lucro Presumido): 32% do faturamento. */
const PRESUMIDO_BASE_PERCENTUAL_BP = 3200; // 32%
/** Alíquota do IRPJ/CSLL sobre a base presumida (15% + 9%) = 24% */
const PRESUMIDO_ALIQUOTA_BP = 2400; // 24%

/**
 * Calcula o imposto sobre o cachê por regime tributário.
 *
 * - mei: 0 (isento).
 * - simples_nacional: aliquotaSimplesBp sobre faturamento (ou fallback da agência).
 * - lucro_presumido: aliquotaPresumidoBp sobre (faturamento * 32%).
 * - lucro_real: aliquotaRealBp sobre (faturamento - custos).
 * - null: usa a alíquota da Configuração da agência sobre faturamento (fallback).
 *
 * Valores em centavos inteiros.
 */
export function calcularImposto(
  regime: RegimeTributario,
  dados: {
    faturamentoCentavos: number;
    /** Alíquota da agência (bp), usada como fallback para regime null. */
    aliquotaAgenciaBp: number | null;
    /** Alíquota do Simples Nacional (bp), usada para simples_nacional. */
    aliquotaSimplesBp?: number | null;
    /** Alíquota sobre a base presumida (bp), usada para lucro_presumido. */
    aliquotaPresumidoBp?: number | null;
    /** Alíquota sobre o lucro real (bp), usada para lucro_real. */
    aliquotaRealBp?: number | null;
    /** Custos/despesas dedutíveis (para lucro_real). Default 0. */
    custosCentavos?: number | null;
  },
): { impostoCentavos: number; regime: RegimeTributario; baseCalculoCentavos: number; aliquotaBp: number | null } {
  const faturamento = Math.max(0, dados.faturamentoCentavos);
  const custos = Math.max(0, dados.custosCentavos ?? 0);
  const aliquotaAgencia = dados.aliquotaAgenciaBp ?? null;
  const aliquotaSimples = dados.aliquotaSimplesBp ?? SIMPLES_ANEXO_V_ALIQUOTA_BP;
  const aliquotaPresumido = dados.aliquotaPresumidoBp ?? PRESUMIDO_ALIQUOTA_BP;
  const aliquotaReal = dados.aliquotaRealBp ?? PRESUMIDO_ALIQUOTA_BP;

  let regimeFinal = regime;
  let baseCalculoCentavos = faturamento;
  let aliquotaBp: number | null = aliquotaAgencia;
  let impostoCentavos = 0;

  switch (regime) {
    case 'mei':
      regimeFinal = 'mei';
      baseCalculoCentavos = faturamento;
      aliquotaBp = null;
      impostoCentavos = 0;
      break;

    case 'simples_nacional':
      regimeFinal = 'simples_nacional';
      baseCalculoCentavos = faturamento;
      aliquotaBp = aliquotaSimples;
      impostoCentavos = Math.round((faturamento * aliquotaSimples) / 10_000);
      break;

    case 'lucro_presumido':
      regimeFinal = 'lucro_presumido';
      baseCalculoCentavos = Math.round((faturamento * PRESUMIDO_BASE_PERCENTUAL_BP) / 10_000);
      aliquotaBp = aliquotaPresumido;
      impostoCentavos = Math.round((baseCalculoCentavos * aliquotaPresumido) / 10_000);
      break;

    case 'lucro_real':
      regimeFinal = 'lucro_real';
      baseCalculoCentavos = Math.max(0, faturamento - custos);
      aliquotaBp = aliquotaReal;
      impostoCentavos = Math.round((baseCalculoCentavos * aliquotaReal) / 10_000);
      break;

    default:
      // regime null: fallback da agência sobre faturamento
      regimeFinal = null;
      baseCalculoCentavos = faturamento;
      aliquotaBp = aliquotaAgencia;
      if (aliquotaAgencia != null) {
        impostoCentavos = Math.round((faturamento * aliquotaAgencia) / 10_000);
      }
      break;
  }

  return { impostoCentavos, regime: regimeFinal, baseCalculoCentavos, aliquotaBp };
}

/** Mapeia o enum do banco para o tipo usado pelo serviço. */
export const regimeDoBanco = (v: string | null): RegimeTributario => {
  if (!v) return null;
  switch (v) {
    case 'mei':
    case 'simples_nacional':
    case 'lucro_presumido':
    case 'lucro_real':
      return v;
    default:
      return null;
  }
};
