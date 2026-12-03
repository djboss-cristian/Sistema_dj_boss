/**
 * Relatório de shows: só os verdes contam como confirmados; amarelos (reservas) e cancelados
 * aparecem à parte. Os números de cada show vêm da mesma conta da página do show (margemDoEvento).
 *
 * Exige Relatórios (ver) e acesso à agenda. Quem não tem Financeiro (ver) vê só os shows que já
 * enxerga na agenda e sem valores.
 */
import type { Db } from '@djboss/db';
import { AcessoNegado, exigir, type Acesso } from '@djboss/core';
import { mesDe } from '@djboss/financeiro';
import { listarEventos, margemDoEvento, podeVerAgenda, veFinanceiroDoShow, type EventoNaAgenda } from '@djboss/eventos';
import type { Intervalo } from './periodos';

export interface ShowNoRelatorio {
  id: string;
  nome: string;
  data: string;
  cidade: string;
  contratante: string;
  cacheCentavos: number | null;
  comissaoCentavos: number | null;
  custosCentavos: number | null;
  resultadoCentavos: number | null;
  margemBp: number | null;
}

export interface Agrupamento {
  nome: string;
  quantidade: number;
  cacheCentavos: number | null;
}

export interface RelatorioDeShows {
  intervalo: Intervalo;
  comValores: boolean;
  confirmados: {
    quantidade: number;
    cacheCentavos: number | null;
    comissaoCentavos: number | null;
    custosCentavos: number | null;
    resultadoCentavos: number | null;
    /** Resultado ÷ cachê dos shows com valor. */
    margemBp: number | null;
  };
  porMes: (Agrupamento & { mes: string; resultadoCentavos: number | null })[];
  porCidade: Agrupamento[];
  porContratante: Agrupamento[];
  shows: ShowNoRelatorio[];
  reservas: { id: string; nome: string; data: string; cidade: string; prazoReserva: string | null }[];
  cancelados: { id: string; nome: string; data: string; cidade: string }[];
}

const nomeDaCidade = (e: Pick<EventoNaAgenda, 'cidade' | 'uf'>) => (e.uf ? `${e.cidade} (${e.uf})` : e.cidade);

/** Roda no máximo `n` de cada vez, para não lotar as conexões do banco. */
async function emLotes<T, R>(itens: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = [];
  for (let i = 0; i < itens.length; i += n) saida.push(...(await Promise.all(itens.slice(i, i + n).map(fn))));
  return saida;
}

export async function relatorioDeShows(db: Db, a: Acesso, intervalo: Intervalo): Promise<RelatorioDeShows> {
  exigir(a, 'relatorios', 'ver');
  if (!podeVerAgenda(a)) throw new AcessoNegado();
  const comValores = veFinanceiroDoShow(a);
  const eventos = await listarEventos(db, a, intervalo);
  const verdes = eventos.filter((e) => e.status === 'verde');

  const shows: ShowNoRelatorio[] = await emLotes(verdes, 4, async (e) => {
    const m = comValores ? await margemDoEvento(db, a, e.id) : null;
    return {
      id: e.id,
      nome: e.nome,
      data: e.data,
      cidade: nomeDaCidade(e),
      contratante: e.contratante?.trim() || 'Sem contratante',
      cacheCentavos: m?.cacheCentavos ?? null,
      comissaoCentavos: m?.comissaoCentavos ?? null,
      custosCentavos: m?.custosCentavos ?? null,
      resultadoCentavos: m?.resultadoCentavos ?? null,
      margemBp: m?.margemBp ?? null,
    };
  });

  const somar = (campo: 'cacheCentavos' | 'comissaoCentavos' | 'custosCentavos' | 'resultadoCentavos', ls = shows) =>
    comValores ? ls.reduce((s, x) => s + (x[campo] ?? 0), 0) : null;
  const cache = somar('cacheCentavos');
  const resultado = somar('resultadoCentavos');

  const agrupar = (chave: (s: ShowNoRelatorio) => string) => {
    const grupos = new Map<string, ShowNoRelatorio[]>();
    for (const s of shows) grupos.set(chave(s), [...(grupos.get(chave(s)) ?? []), s]);
    return [...grupos.entries()]
      .map(([nome, ls]) => ({ nome, quantidade: ls.length, cacheCentavos: somar('cacheCentavos', ls) }))
      .sort((x, y) => (y.cacheCentavos ?? 0) - (x.cacheCentavos ?? 0) || y.quantidade - x.quantidade || x.nome.localeCompare(y.nome, 'pt-BR'));
  };

  const meses = new Map<string, ShowNoRelatorio[]>();
  for (const s of shows) meses.set(mesDe(s.data), [...(meses.get(mesDe(s.data)) ?? []), s]);

  return {
    intervalo: { de: intervalo.de, ate: intervalo.ate },
    comValores,
    confirmados: {
      quantidade: shows.length,
      cacheCentavos: cache,
      comissaoCentavos: somar('comissaoCentavos'),
      custosCentavos: somar('custosCentavos'),
      resultadoCentavos: resultado,
      margemBp: cache ? Math.round((resultado! * 10000) / cache) : null,
    },
    porMes: [...meses.entries()]
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([mes, ls]) => ({
        mes,
        nome: mes,
        quantidade: ls.length,
        cacheCentavos: somar('cacheCentavos', ls),
        resultadoCentavos: somar('resultadoCentavos', ls),
      })),
    porCidade: agrupar((s) => s.cidade),
    porContratante: agrupar((s) => s.contratante),
    shows,
    reservas: eventos
      .filter((e) => e.status === 'amarelo')
      .map((e) => ({ id: e.id, nome: e.nome, data: e.data, cidade: nomeDaCidade(e), prazoReserva: e.prazoReserva })),
    cancelados: eventos.filter((e) => e.status === 'cinza').map((e) => ({ id: e.id, nome: e.nome, data: e.data, cidade: nomeDaCidade(e) })),
  };
}
