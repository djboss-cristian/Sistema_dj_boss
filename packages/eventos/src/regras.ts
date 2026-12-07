/**
 * Regras puras de eventos: repasse de quarta, comissão, margem e conflitos de agenda.
 * Datas 'AAAA-MM-DD' e horários 'HH:MM' em hora local de São Paulo; dinheiro em centavos inteiros.
 */
import { somarDias } from '@djboss/financeiro';

export type StatusEvento = 'verde' | 'amarelo' | 'cinza';
export type ClasseMargem = 'vale' | 'ressalva' | 'nao_vale';

export const NOMES_STATUS: Record<StatusEvento, string> = {
  verde: 'Confirmado',
  amarelo: 'Reserva',
  cinza: 'Cancelado',
};

/** Comissão padrão do escritório: 20%. */
export const COMISSAO_PADRAO_BP = 2000;
/** Show sem horário de fim: 2 horas para a verificação de sobreposição. */
export const DURACAO_PADRAO_MIN = 120;

// ---------------------------------------------------------------------------
// Repasse de quarta
// ---------------------------------------------------------------------------

/** Quarta-feira seguinte ao show. Show numa quarta vai para a quarta da semana seguinte. */
export function quartaDoRepasse(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  const diaSemana = new Date(Date.UTC(a!, m! - 1, d!)).getUTCDay(); // 0 = domingo, 3 = quarta
  const dias = ((3 - diaSemana + 7) % 7) || 7;
  return somarDias(data, dias);
}

/** Comissão em centavos, arredondada para o centavo mais próximo. */
export function comissaoCentavos(cacheCentavos: number, comissaoBp: number): number {
  return Math.floor((cacheCentavos * comissaoBp + 5000) / 10000);
}

/**
 * Comissão de cada parcela, na proporção do valor dela no cachê. A soma é sempre a comissão
 * do cachê inteiro: a última parcela fica com o arredondamento.
 * Com ajuda de custo, passe o cachê artístico e os artísticos de cada parcela (`fatiasDoShow`).
 */
export function comissaoPorParcela(cacheCentavos: number, comissaoBp: number, parcelas: number[]): number[] {
  const total = comissaoCentavos(cacheCentavos, comissaoBp);
  let usado = 0;
  return parcelas.map((valor, i) => {
    if (i === parcelas.length - 1) return total - usado;
    const parte = Math.floor((total * valor) / cacheCentavos);
    usado += parte;
    return parte;
  });
}

// ---------------------------------------------------------------------------
// Valor total = cachê artístico + ajuda de custo. A comissão incide só sobre o artístico.
// ---------------------------------------------------------------------------

export const ERRO_AJUDA_NA_ULTIMA = 'A última parcela precisa ser maior que a ajuda de custo';

/** Cachê artístico: o valor total da data menos a ajuda de custo. */
export function cacheArtistico(totalCentavos: number, ajudaCentavos: number): number {
  return totalCentavos - ajudaCentavos;
}

/** Comissão da agência do show: percentual sobre o cachê artístico (a ajuda de custo fica de fora). */
export function comissaoDoShow(totalCentavos: number, ajudaCentavos: number, comissaoBp: number): number {
  return comissaoCentavos(cacheArtistico(totalCentavos, ajudaCentavos), comissaoBp);
}

/** O que a agência deposita: valor total − comissão (a ajuda vem inteira). */
export function esperadoDoRepasse(totalCentavos: number, ajudaCentavos: number, comissaoBp: number): number {
  return totalCentavos - comissaoDoShow(totalCentavos, ajudaCentavos, comissaoBp);
}

/**
 * Divide cada parcela (valor total) em cachê artístico e ajuda de custo. A ajuda vai inteira na última
 * parcela, que precisa ser maior que ela. À vista é a lista com uma parcela só.
 */
export function fatiasDoShow(parcelas: number[], ajuda: number): { artistico: number; ajuda: number }[] {
  const ultima = parcelas.length - 1;
  if (ajuda > 0 && (ultima < 0 || parcelas[ultima]! <= ajuda)) throw new Error(ERRO_AJUDA_NA_ULTIMA);
  return parcelas.map((valor, i) => (i === ultima ? { artistico: valor - ajuda, ajuda } : { artistico: valor, ajuda: 0 }));
}

/** Percentual digitado ("20", "12,5", "6.25 %") em pontos-base. Vazio: null. */
export function bpDePercentual(texto: string): number | null {
  const limpo = texto.replace('%', '').trim().replace(',', '.');
  if (!limpo) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) throw new Error('Percentual inválido. Use, por exemplo, 20 ou 12,5.');
  return Math.round(Number(limpo) * 100);
}

/** Pontos-base como percentual para mostrar e editar (1250 → "12,5"). */
export function percentualDeBp(bp: number): string {
  return String(bp / 100).replace('.', ',');
}

// ---------------------------------------------------------------------------
// Margem
// ---------------------------------------------------------------------------

/** Custo fixo do mês dividido pelos shows (verdes e amarelos) do mês. Sem shows: null. */
export function ratear(custoFixoCentavos: number, shows: number): number | null {
  if (shows <= 0) return null;
  return Math.round(custoFixoCentavos / shows);
}

export interface Margem {
  liquidoCentavos: number;
  resultadoCentavos: number;
  /** Pontos-base: 6000 = 60%. */
  margemBp: number;
}

export function calcularMargem(p: {
  cacheCentavos: number;
  comissaoCentavos: number;
  custosCentavos: number;
  rateioCentavos: number | null;
  /** Imposto estimado pela alíquota da Configuração. Sem alíquota: 0. */
  impostoCentavos?: number;
}): Margem {
  const liquidoCentavos = p.cacheCentavos - p.comissaoCentavos - p.custosCentavos - (p.impostoCentavos ?? 0);
  const resultadoCentavos = liquidoCentavos - (p.rateioCentavos ?? 0);
  return { liquidoCentavos, resultadoCentavos, margemBp: Math.round((resultadoCentavos * 10000) / p.cacheCentavos) };
}

export function classificarMargem(margemBp: number, marcador: { boaBp: number; ressalvaBp: number }): ClasseMargem {
  if (margemBp >= marcador.boaBp) return 'vale';
  if (margemBp >= marcador.ressalvaBp) return 'ressalva';
  return 'nao_vale';
}

// ---------------------------------------------------------------------------
// Agenda: dobras, sobreposição e deslocamento impossível
// ---------------------------------------------------------------------------

export interface ShowDoDia {
  id: string;
  data: string;
  inicio: string | null;
  fim: string | null;
  deslocamentos: { saida: string; chegada: string }[];
}

export interface AlertaAgenda {
  tipo: 'sobreposicao' | 'deslocamento';
  eventoIds: string[];
  mensagem: string;
}

/** Minutos desde 1970 de uma data e hora local (sem fuso: tudo é hora de São Paulo). */
function minutos(data: string, hora: string): number {
  const [a, m, d] = data.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  return Date.UTC(a!, m! - 1, d!, h!, min!) / 60000;
}

/** Timestamp 'AAAA-MM-DD HH:MM[:SS]' (ou com 'T') em minutos. */
const minutosDe = (ts: string) => minutos(ts.slice(0, 10), ts.slice(11, 16));

/** Início antes das 06:00 é a madrugada da noite do show (depois da meia-noite). */
export const FIM_DA_MADRUGADA = '06:00';

/** Intervalo do show. Fim antes do início = termina depois da meia-noite. */
function intervalo(s: ShowDoDia): { ini: number; fim: number } | null {
  if (!s.inicio) return null;
  const ini = minutos(s.data, s.inicio) + (s.inicio < FIM_DA_MADRUGADA ? 24 * 60 : 0);
  if (!s.fim) return { ini, fim: ini + DURACAO_PADRAO_MIN };
  let fim = minutos(s.data, s.fim);
  while (fim <= ini) fim += 24 * 60;
  return { ini, fim };
}

/**
 * Alertas de um dia. Dobra (vários shows no dia) não é alerta.
 * Alerta só com sobreposição real de horário ou deslocamento impossível.
 */
export function alertasDoDia(shows: ShowDoDia[]): AlertaAgenda[] {
  const comHorario = shows
    .map((s) => ({ s, i: intervalo(s) }))
    .filter((x): x is { s: ShowDoDia; i: { ini: number; fim: number } } => x.i !== null)
    .sort((a, b) => a.i.ini - b.i.ini);
  const alertas: AlertaAgenda[] = [];

  // Deslocamento de ida que chega depois do início do próprio show.
  for (const { s, i } of comHorario) {
    const atrasado = s.deslocamentos.some((d) => minutosDe(d.saida) < i.ini && minutosDe(d.chegada) > i.ini);
    if (atrasado) {
      alertas.push({ tipo: 'deslocamento', eventoIds: [s.id], mensagem: 'O deslocamento chega depois do início do show.' });
    }
  }

  for (let x = 0; x < comHorario.length; x++) {
    for (let y = x + 1; y < comHorario.length; y++) {
      const a = comHorario[x]!;
      const b = comHorario[y]!;
      if (b.i.ini < a.i.fim) {
        alertas.push({ tipo: 'sobreposicao', eventoIds: [a.s.id, b.s.id], mensagem: 'Os horários dos shows se sobrepõem.' });
        continue;
      }
      // Ida para o show seguinte acontecendo durante o show anterior.
      const conflito = b.s.deslocamentos.some((d) => {
        const saida = minutosDe(d.saida);
        return saida < b.i.ini && saida < a.i.fim && minutosDe(d.chegada) > a.i.ini;
      });
      if (conflito) {
        alertas.push({
          tipo: 'deslocamento',
          eventoIds: [a.s.id, b.s.id],
          mensagem: 'O deslocamento para o show seguinte sai antes de o anterior terminar.',
        });
      }
    }
  }
  return alertas;
}

/** Formato padrão das listas: 05/12 - Nome do show */
export function rotuloEvento(e: { data: string; nome: string }): string {
  return `${e.data.slice(8, 10)}/${e.data.slice(5, 7)} - ${e.nome}`;
}
