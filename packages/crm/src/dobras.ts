/**
 * Busca de dobra (crm.md): a partir de um show confirmado (cidade e data), casas da carteira dentro
 * do raio, abertas no dia e sem show recente. Com Financeiro, ordena pela margem do simulador
 * (cachê de referência = último cachê confirmado da casa; custo extra = ida e volta em linha reta).
 */
import { and, desc, eq, gte, inArray, isNotNull, ne } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { cidadeLocal, cliente, evento } from '@djboss/db/schema';
import { ehAdministrador, exigir, tem, type Acesso } from '@djboss/core';
import { contextoDeMargem, type ClasseMargem } from '@djboss/eventos';
import { calcularSimulacao, kmPorLitroEmDecimos, validarEntrada } from '@djboss/simulador';
import type { Buscar } from './cnpj';
import { chaveCidade, coordenadaDe, distanciaKm, menosMeses, type Coordenada } from './localizacao';
import { DIAS_SEMANA } from './regras';

export const RAIO_PADRAO_KM = 300;

export interface CasaDobra {
  id: string;
  nome: string;
  cidade: string;
  uf: string | null;
  distanciaKm: number;
  /** false: a casa não informou os dias em que abre (aparece, marcada). */
  diasInformados: boolean;
  ultimoShow: string | null;
  cacheReferenciaCentavos: number | null;
  /** Só com Financeiro. */
  margemBp: number | null;
  classe: ClasseMargem | null;
}

export interface ResultadoDobra {
  show: { id: string; nome: string; data: string; cidade: string; uf: string | null; diaSemana: string };
  origemLocalizada: boolean;
  casas: CasaDobra[];
  /** Casas que passariam nos filtros mas cuja cidade ainda não tem localização. */
  semLocalizacao: { id: string; nome: string; cidade: string | null; uf: string | null }[];
  /** A margem só sai com km/l e preço do litro (e com acesso ao Financeiro). */
  margemCalculada: boolean;
}

const DIA_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'] as const;
const diaDaSemana = (data: string) => DIA_DA_SEMANA[new Date(`${data}T12:00:00Z`).getUTCDay()]!;

/** Shows confirmados de hoje em diante, para escolher de onde partir. */
export async function showsParaDobra(db: Db, a: Acesso, hoje: string) {
  exigir(a, 'crm', 'ver');
  return db
    .select({ id: evento.id, nome: evento.nome, data: evento.data, cidade: evento.cidade, uf: evento.uf })
    .from(evento)
    .where(and(eq(evento.status, 'verde'), vivo(evento), gte(evento.data, hoje)))
    .orderBy(evento.data)
    .limit(100);
}

export async function buscarDobras(
  db: Db,
  a: Acesso,
  eventoId: string,
  o: { raioKm: number; semShowMeses: number; hoje: string; kmPorLitro?: string; precoLitroCentavos?: number | null; buscar?: Buscar },
): Promise<ResultadoDobra> {
  exigir(a, 'crm', 'ver');
  if (!Number.isInteger(o.raioKm) || o.raioKm < 10 || o.raioKm > 2000) throw new Error('Raio: de 10 a 2.000 km.');
  if (!Number.isInteger(o.semShowMeses) || o.semShowMeses < 0 || o.semShowMeses > 120) throw new Error('Sem show há: de 0 a 120 meses.');
  const [show] = await db.select().from(evento).where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!show) throw new Error('Show não encontrado.');
  if (show.status !== 'verde') throw new Error('A busca de dobra parte de um show confirmado.');
  const dia = diaDaSemana(show.data);

  const origem = await coordenadaDe(db, a, show.cidade, show.uf, o.buscar ?? fetch);

  // Casas da carteira (o administrador vê todas), menos o contratante do próprio show.
  const candidatas = await db
    .select({ id: cliente.id, nome: cliente.nome, cidade: cliente.cidade, uf: cliente.uf, dias: cliente.diasFuncionamento })
    .from(cliente)
    .where(and(vivo(cliente), ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId), show.clienteId ? ne(cliente.id, show.clienteId) : undefined))
    .limit(5000);
  const abertas = candidatas.filter((c) => c.dias.length === 0 || c.dias.includes(dia));
  const ids = abertas.map((c) => c.id);

  // Shows confirmados das casas: último (referência de cachê) e recentes/no dia (excluem).
  const shows = ids.length
    ? await db
        .select({ clienteId: evento.clienteId, data: evento.data, status: evento.status, cache: evento.cacheCentavos })
        .from(evento)
        .where(and(inArray(evento.clienteId, ids), ne(evento.status, 'cinza'), vivo(evento), isNotNull(evento.clienteId)))
        .orderBy(desc(evento.data))
    : [];
  const desde = o.semShowMeses > 0 ? menosMeses(o.hoje, o.semShowMeses) : null;
  const ocupadas = new Set(
    shows
      .filter((s) => s.data === show.data || (desde != null && s.status === 'verde' && s.data >= desde))
      .map((s) => s.clienteId!),
  );

  const locais = new Map(
    (await db.select().from(cidadeLocal)).filter((l) => l.latMicro != null).map((l) => [l.chave, { latMicro: l.latMicro!, lonMicro: l.lonMicro! } as Coordenada]),
  );

  const semLocalizacao: ResultadoDobra['semLocalizacao'] = [];
  const casas: CasaDobra[] = [];
  for (const c of abertas) {
    if (ocupadas.has(c.id)) continue;
    const coord = c.cidade ? locais.get(chaveCidade(c.cidade, c.uf)) : undefined;
    if (!coord || !origem) {
      semLocalizacao.push({ id: c.id, nome: c.nome, cidade: c.cidade, uf: c.uf });
      continue;
    }
    const d = distanciaKm(origem, coord);
    if (d > o.raioKm) continue;
    const ultimo = shows.find((s) => s.clienteId === c.id && s.status === 'verde' && s.cache != null);
    casas.push({
      id: c.id,
      nome: c.nome,
      cidade: c.cidade!,
      uf: c.uf,
      distanciaKm: d,
      diasInformados: c.dias.length > 0,
      ultimoShow: ultimo?.data ?? null,
      cacheReferenciaCentavos: tem(a, 'financeiro', 'ver') || ehAdministrador(a) ? (ultimo?.cache ?? null) : null,
      margemBp: null,
      classe: null,
    });
  }

  // Margem: só para quem tem Financeiro e com os dados do carro.
  let margemCalculada = false;
  if (tem(a, 'financeiro', 'ver') && o.kmPorLitro?.trim() && o.precoLitroCentavos) {
    const decimos = kmPorLitroEmDecimos(o.kmPorLitro);
    const ctx = await contextoDeMargem(db, a, show.data);
    for (const c of casas) {
      if (c.cacheReferenciaCentavos == null) continue;
      const entrada = validarEntrada({
        origem: `${show.cidade}${show.uf ? `/${show.uf}` : ''}`,
        destino: `${c.cidade}${c.uf ? `/${c.uf}` : ''}`,
        distanciaKm: c.distanciaKm * 2,
        transporte: 'carro',
        kmPorLitroDecimos: decimos,
        precoLitroCentavos: o.precoLitroCentavos,
        precoLitroData: o.hoje,
        pessoas: 1,
        alimentacaoPorPessoaCentavos: 0,
        cacheCentavos: c.cacheReferenciaCentavos,
        data: show.data,
      });
      const r = calcularSimulacao(entrada, ctx);
      c.margemBp = r.margemBp;
      c.classe = r.classe;
    }
    margemCalculada = true;
  }

  casas.sort((x, y) => {
    if (x.margemBp != null && y.margemBp != null && x.margemBp !== y.margemBp) return y.margemBp - x.margemBp;
    if (x.margemBp != null && y.margemBp == null) return -1;
    if (x.margemBp == null && y.margemBp != null) return 1;
    return x.distanciaKm - y.distanciaKm;
  });

  return {
    show: {
      id: show.id,
      nome: show.nome,
      data: show.data,
      cidade: show.cidade,
      uf: show.uf,
      diaSemana: DIAS_SEMANA.find((d) => d.valor === dia)!.texto,
    },
    origemLocalizada: origem != null,
    casas,
    semLocalizacao: semLocalizacao.sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')),
    margemCalculada,
  };
}
