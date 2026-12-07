/** "Dividir entre shows" no formulário de despesa: contas ao vivo, sem servidor. */
import { dividirValor, type ModoRateio } from '@djboss/financeiro/rateio-calculo';

export type TipoManual = 'valor' | 'percentual';

export interface LinhaRateio {
  eventoId: string;
  rotulo: string;
  cacheCentavos: number | null;
  marcado: boolean;
  /** Modo manual: valor ("300,00") ou percentual ("33,3"), como digitado. */
  quantidade: string;
}

/** O que vai no envio (e na fila offline). */
export interface RateioDoFormulario {
  modo: ModoRateio;
  tipoManual: TipoManual;
  destinos: { eventoId: string; quantidade: string }[];
}

/** "1.234,56" → 123456. Vazio ou inválido: null. */
export function centavosDoTexto(texto: string): number | null {
  const limpo = texto.replace(/R\$/i, '').replace(/\s/g, '');
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, decimal = ''] = limpo.replace(/\./g, '').split(',');
  const c = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(c) && c > 0 ? c : null;
}

/** "33,5" → 3350 pontos-base. Vazio ou inválido: null. */
export function pontosBaseDoTexto(texto: string): number | null {
  const limpo = texto.replace('%', '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null;
  const bp = Math.round(Number(limpo) * 100);
  return bp > 0 && bp <= 10000 ? bp : null;
}

export interface PartesCalculadas {
  /** Valor de cada linha marcada, na ordem; null quando ainda não dá para calcular. */
  valores: (number | null)[];
  /** O que falta para fechar a conta (em pt-BR); vazio quando bate. */
  aviso: string;
}

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Valores de cada show marcado, ao vivo, com a mesma conta do servidor. */
export function calcularPartes(totalCentavos: number | null, linhas: LinhaRateio[], modo: ModoRateio, tipoManual: TipoManual): PartesCalculadas {
  const marcadas = linhas.filter((l) => l.marcado);
  const vazio = (aviso: string) => ({ valores: marcadas.map(() => null), aviso });
  if (!marcadas.length) return vazio('Marque ao menos um show.');
  if (totalCentavos == null) return vazio('Informe o valor para ver as partes.');
  if (modo === 'igual') return { valores: dividirValor(totalCentavos, marcadas.length), aviso: '' };
  if (modo === 'cache') {
    if (marcadas.some((l) => l.cacheCentavos == null)) return vazio('Há show sem cachê: divida em partes iguais ou no manual.');
    return { valores: dividirValor(totalCentavos, marcadas.length, marcadas.map((l) => l.cacheCentavos!)), aviso: '' };
  }
  if (tipoManual === 'valor') {
    const valores = marcadas.map((l) => centavosDoTexto(l.quantidade));
    const soma = valores.reduce<number>((s, v) => s + (v ?? 0), 0);
    if (soma === totalCentavos && valores.every((v) => v != null)) return { valores, aviso: '' };
    const diferenca = totalCentavos - soma;
    return { valores, aviso: diferenca > 0 ? `Faltam ${reais(diferenca)} para fechar o valor.` : `Passou ${reais(-diferenca)} do valor.` };
  }
  const pontos = marcadas.map((l) => pontosBaseDoTexto(l.quantidade));
  const soma = pontos.reduce<number>((s, v) => s + (v ?? 0), 0);
  if (soma === 10000 && pontos.every((v) => v != null)) return { valores: dividirValor(totalCentavos, marcadas.length, pontos as number[]), aviso: '' };
  const falta = (10000 - soma) / 100;
  const pct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  return { valores: marcadas.map(() => null), aviso: falta > 0 ? `Faltam ${pct(falta)} para dar 100%.` : `Passou ${pct(-falta)} de 100%.` };
}

/** Rateio do formulário → destinos para o servidor. Linhas desmarcadas ficam de fora. */
export function destinosDoRateio(r: RateioDoFormulario): { eventoId: string; valorCentavos?: number; percentualBp?: number }[] {
  return r.destinos.map((d) => {
    if (r.modo !== 'manual') return { eventoId: d.eventoId };
    if (r.tipoManual === 'valor') {
      const v = centavosDoTexto(d.quantidade);
      if (v == null) throw new Error('Informe o valor de cada show da divisão (ex.: 300,00).');
      return { eventoId: d.eventoId, valorCentavos: v };
    }
    const bp = pontosBaseDoTexto(d.quantidade);
    if (bp == null) throw new Error('Informe o percentual de cada show da divisão (ex.: 33,34).');
    return { eventoId: d.eventoId, percentualBp: bp };
  });
}
