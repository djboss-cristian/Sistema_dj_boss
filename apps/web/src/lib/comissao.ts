import type { BaseComissao, PeriodoMeta, RegraComissao, TipoMeta } from '@djboss/crm';
import { mesPorExtenso } from './formatar';
import { formatarReais, paraCentavos } from '@djboss/financeiro';

/** Percentual digitado ("10" ou "7,5") em pontos-base (10% = 1000). */
export function percentualParaBp(texto: string): number {
  const limpo = texto.replace('%', '').trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpo)) throw new Error('Percentual inválido. Use, por exemplo, 10 ou 7,5.');
  return Math.round(Number(limpo) * 100);
}

/** Lê forma e valor da comissão de um formulário (campos "forma" e "valor"). */
export function regraDoFormulario(f: FormData): RegraComissao {
  const forma = String(f.get('forma') ?? '');
  const valor = String(f.get('valor') ?? '').trim();
  if (forma === 'fixo') return { forma, valor: paraCentavos(valor) };
  if (forma === 'percentual') return { forma, valor: percentualParaBp(valor) };
  throw new Error('Escolha percentual ou valor fixo.');
}

/** Valor da regra como aparece no campo do formulário. */
export function valorDaRegraNoCampo(r: RegraComissao): string {
  if (r.forma === 'percentual') return (r.valor / 100).toString().replace('.', ',');
  return (r.valor / 100).toFixed(2).replace('.', ',');
}

export const NOME_TIPO_META: Record<TipoMeta, string> = {
  valor_vendido: 'Valor vendido',
  comissao: 'Comissão',
  shows: 'Número de shows',
};

/** "R$ 10.000,00" ou "3 shows". */
export const quantiaDaMeta = (tipo: TipoMeta, n: number) =>
  tipo === 'shows' ? `${n} ${n === 1 ? 'show' : 'shows'}` : formatarReais(n);

/** "Valor vendido · Março de 2027" ou "Número de shows · Ano de 2027". */
export const nomeDaMeta = (m: { tipo: TipoMeta; periodo: PeriodoMeta; referencia: string }) =>
  `${NOME_TIPO_META[m.tipo]} · ${m.periodo === 'anual' ? `Ano de ${m.referencia.slice(0, 4)}` : mesPorExtenso(m.referencia)}`;

export const NOME_BASE: Record<BaseComissao, string> = {
  artistico: 'Cachê artístico',
  total: 'Valor total',
};

/** Lê a base da comissão de um formulário (campo "base"). */
export function baseDoFormulario(f: FormData): BaseComissao {
  const base = String(f.get('base') ?? '');
  if (base === 'artistico' || base === 'total') return base;
  throw new Error('Escolha a base da comissão: cachê artístico ou valor total.');
}

/** "10% do cachê artístico", "10% do valor total" ou "R$ 500,00 por show". */
export const textoDaRegra = (r: RegraComissao, base: BaseComissao = 'artistico') =>
  r.forma === 'percentual' ? `${valorDaRegraNoCampo(r)}% do ${NOME_BASE[base].toLowerCase()}` : `${formatarReais(r.valor)} por show`;
