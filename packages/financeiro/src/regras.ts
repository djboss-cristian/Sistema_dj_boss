/**
 * Regras puras do financeiro: valores em centavos, datas de fatura, parcelas e recorrências.
 * Datas são texto 'AAAA-MM-DD' (dia civil em São Paulo), para nunca sofrer com fuso horário.
 */

export type TipoDespesa = 'fixa_mensal' | 'fixa_prazo' | 'parcelada' | 'balao_anual' | 'por_evento' | 'eventual';
export type StatusExibido = 'previsto' | 'pago' | 'atrasado' | 'pendente_valor' | 'cancelado';

// ---------------------------------------------------------------------------
// Valores
// ---------------------------------------------------------------------------

/** Converte o valor digitado ("1.234,56", "R$ 10", "0,5") em centavos inteiros. */
export function paraCentavos(texto: string): number {
  const limpo = texto.replace(/R\$/i, '').replace(/\s/g, '');
  const valido = /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(limpo);
  if (!valido) throw new Error('Valor inválido. Use o formato 1.234,56.');
  const [inteiro, decimal = ''] = limpo.replace(/\./g, '').split(',');
  const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
  if (!Number.isSafeInteger(centavos) || centavos <= 0) throw new Error('Informe um valor maior que zero.');
  return centavos;
}

/** Mostra centavos em reais ("R$ 1.234,56") com aritmética inteira. */
export function formatarReais(centavos: number): string {
  const sinal = centavos < 0 ? '-' : '';
  const abs = Math.abs(centavos);
  const reais = Math.trunc(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const cent = (abs % 100).toString().padStart(2, '0');
  return `${sinal}R$ ${reais},${cent}`;
}

/** Divide o total em parcelas inteiras; a diferença de centavos fica nas primeiras. */
export function dividirEmParcelas(totalCentavos: number, parcelas: number): number[] {
  if (!Number.isInteger(parcelas) || parcelas < 1) throw new Error('Número de parcelas inválido.');
  const base = Math.floor(totalCentavos / parcelas);
  const resto = totalCentavos - base * parcelas;
  return Array.from({ length: parcelas }, (_, i) => base + (i < resto ? 1 : 0));
}

// ---------------------------------------------------------------------------
// Datas (texto AAAA-MM-DD)
// ---------------------------------------------------------------------------

const partes = (data: string) => {
  const [a, m, d] = data.split('-').map(Number);
  return { ano: a!, mes: m!, dia: d! };
};
const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** Primeiro dia do mês da data. */
export const mesDe = (data: string): string => `${data.slice(0, 7)}-01`;

export function somarMeses(mes: string, n: number): string {
  const { ano, mes: m } = partes(mes);
  const total = ano * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${doisDigitos((total % 12) + 1)}-01`;
}

const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** O dia informado dentro do mês; dia 31 em fevereiro vira o último dia do mês. */
export function diaNoMes(mes: string, dia: number): string {
  const { ano, mes: m } = partes(mes);
  return `${ano}-${doisDigitos(m)}-${doisDigitos(Math.min(dia, ultimoDia(ano, m)))}`;
}

export function somarDias(data: string, n: number): string {
  const { ano, mes, dia } = partes(data);
  return new Date(Date.UTC(ano, mes - 1, dia + n)).toISOString().slice(0, 10);
}

/** Data de hoje em São Paulo, no formato AAAA-MM-DD. */
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
}

// ---------------------------------------------------------------------------
// Cartão
// ---------------------------------------------------------------------------

/**
 * Em qual fatura cai a compra. Compra no dia do fechamento ou depois vai para a fatura seguinte.
 * Se o vencimento é um dia antes do fechamento, ele fica no mês seguinte ao fechamento.
 */
export function faturaDaCompra(
  dataCompra: string,
  cartao: { diaFechamento: number; diaVencimento: number },
): { mesReferencia: string; fechamento: string; vencimento: string } {
  const mesCompra = mesDe(dataCompra);
  const fechamentoNoMes = diaNoMes(mesCompra, cartao.diaFechamento);
  const mesReferencia = dataCompra >= fechamentoNoMes ? somarMeses(mesCompra, 1) : mesCompra;
  const fechamento = diaNoMes(mesReferencia, cartao.diaFechamento);
  const mesVencimento = cartao.diaVencimento > cartao.diaFechamento ? mesReferencia : somarMeses(mesReferencia, 1);
  return { mesReferencia, fechamento, vencimento: diaNoMes(mesVencimento, cartao.diaVencimento) };
}

// ---------------------------------------------------------------------------
// Recorrências
// ---------------------------------------------------------------------------

export interface ModeloRecorrente {
  tipo: TipoDespesa;
  valorCentavos: number | null;
  diaVencimento: number;
  mesVencimento: number | null;
  inicio: string;
  termino: string | null;
  numeroParcelas: number | null;
}

export interface Ocorrencia {
  competencia: string;
  vencimento: string;
  valorCentavos: number | null;
  parcelaNumero?: number;
  parcelaTotal?: number;
}

/**
 * Lançamentos que o modelo deve ter até o mês `ate` (inclusive).
 * Parceladas geram todas as parcelas de uma vez. Por evento e eventual não geram nada sozinhas.
 */
export function ocorrenciasDoModelo(modelo: ModeloRecorrente, ate: string): Ocorrencia[] {
  const inicio = mesDe(modelo.inicio);
  const limite = mesDe(ate);
  const em = (competencia: string, valorCentavos: number | null, parcela?: [number, number]): Ocorrencia => ({
    competencia,
    vencimento: diaNoMes(competencia, modelo.diaVencimento),
    valorCentavos,
    ...(parcela ? { parcelaNumero: parcela[0], parcelaTotal: parcela[1] } : {}),
  });

  switch (modelo.tipo) {
    case 'fixa_mensal':
    case 'fixa_prazo': {
      const fim = modelo.tipo === 'fixa_prazo' && modelo.termino && mesDe(modelo.termino) < limite ? mesDe(modelo.termino) : limite;
      const lista: Ocorrencia[] = [];
      for (let m = inicio; m <= fim; m = somarMeses(m, 1)) lista.push(em(m, modelo.valorCentavos));
      return lista;
    }
    case 'parcelada': {
      if (modelo.valorCentavos == null || !modelo.numeroParcelas) throw new Error('Parcelada precisa de valor total e número de parcelas.');
      const n = modelo.numeroParcelas;
      return dividirEmParcelas(modelo.valorCentavos, n).map((v, i) => em(somarMeses(inicio, i), v, [i + 1, n]));
    }
    case 'balao_anual': {
      if (!modelo.mesVencimento) throw new Error('Balão anual precisa do mês de vencimento.');
      const n = modelo.numeroParcelas ?? 1;
      const valores = modelo.valorCentavos == null ? Array<null>(n).fill(null) : dividirEmParcelas(modelo.valorCentavos, n);
      const lista: Ocorrencia[] = [];
      for (let ano = partes(inicio).ano; ; ano++) {
        const primeira = `${ano}-${doisDigitos(modelo.mesVencimento)}-01`;
        if (primeira > limite) break;
        valores.forEach((v, i) => {
          const m = somarMeses(primeira, i);
          if (m >= inicio && m <= limite) lista.push(em(m, v, [i + 1, n]));
        });
      }
      return lista;
    }
    default:
      return [];
  }
}

/** Status que a tela mostra: atrasado e pendente de valor são calculados na hora. */
export function statusExibido(
  l: { status: 'previsto' | 'pago' | 'cancelado'; valorCentavos: number | null; vencimento: string },
  hoje: string,
): StatusExibido {
  if (l.status === 'cancelado') return 'cancelado';
  if (l.valorCentavos == null) return 'pendente_valor';
  if (l.status === 'pago') return 'pago';
  return l.vencimento < hoje ? 'atrasado' : 'previsto';
}
