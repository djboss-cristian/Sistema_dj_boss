/**
 * Rota do simulador: distância real aproximada em vez de digitada, com cache por
 * par de cidades e fallback manual obrigatório (sem chave, sem internet ou cidade
 * não achada, o campo digitado continua valendo).
 *
 * A consulta de coordenadas usa o OpenStreetMap (Nominatim), que não precisa de
 * chave. Nada de cliente/valor sai do sistema: só os nomes das cidades.
 */
import type { Db } from '@djboss/db';
import { executarComo, type Acesso } from '@djboss/core';
import { cidadeLocal } from '@djboss/db/schema';
import { eq } from 'drizzle-orm';

export interface Coordenada {
  latMicro: number;
  lonMicro: number;
}

/** Distância em linha reta (haversine), em km inteiros. */
export function distanciaRetaKm(a: Coordenada, b: Coordenada): number {
  const rad = (micro: number) => (micro / 1e6) * (Math.PI / 180);
  const dLat = rad(b.latMicro - a.latMicro);
  const dLon = rad(b.lonMicro - a.lonMicro);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latMicro)) * Math.cos(rad(b.latMicro)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371.0088 * Math.asin(Math.sqrt(h)));
}

/**
 * Distância de estrada aproximada a partir da linha reta.
 * Fator 1,25 é estimativa (a estrada não é reta); a tela avisa que é
 * aproximada e permite corrigir à mão.
 */
export const FATOR_ESTRADA = 1.25;

export function distanciaEstimadaIdaEVolta(a: Coordenada, b: Coordenada, fator = FATOR_ESTRADA): number {
  return Math.max(1, Math.round(distanciaRetaKm(a, b) * fator * 2));
}

/** "  Curitiba ", "pr" → "curitiba|PR". */
export function chaveCidade(cidade: string, uf?: string | null): string {
  const c = cidade
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return `${c}|${(uf ?? '').trim().toUpperCase()}`;
}

/** Separa "Curitiba/PR" em cidade e UF. Sem UF, devolve só a cidade. */
export function separarCidade(texto: string): { cidade: string; uf: string | null } {
  const t = texto.trim();
  const m = t.match(/^(.*?)[\s,\-/]+([A-Za-z]{2})$/); // ex.: "São Paulo - SP", "Curitiba/PR", "Maringá PR"
  if (m && m[1]!.trim()) return { cidade: m[1]!.trim(), uf: m[2]!.toUpperCase() };
  return { cidade: t, uf: null };
}

/** Cache de sessão: a mesma rota não consulta o mapa duas vezes. */
const cache = new Map<string, number | null>();

/** Limpa o cache (testes). */
export function limparCacheRota(): void {
  cache.clear();
}

const ERRO_OSM = 'Não foi possível consultar o mapa agora. Digite a distância à mão.';

/** Consulta uma cidade no OpenStreetMap. Não achada: null. Erro de rede: lança. */
export async function consultarCidade(
  cidade: string,
  uf: string | null,
  buscar: typeof fetch = fetch,
): Promise<Coordenada | null> {
  const q = uf ? `${cidade}, ${uf}, Brasil` : `${cidade}, Brasil`;
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`;
  let r: Response;
  try {
    r = await buscar(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'DJBossSistema/1.0' } });
  } catch {
    throw new Error(ERRO_OSM);
  }
  if (!r.ok) throw new Error(ERRO_OSM);
  const lista = await r.json().catch(() => null);
  const p = Array.isArray(lista) ? (lista[0] as { lat?: string; lon?: string } | undefined) : undefined;
  const lat = Number(p?.lat);
  const lon = Number(p?.lon);
  if (!p || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { latMicro: Math.round(lat * 1e6), lonMicro: Math.round(lon * 1e6) };
}

/**
 * Distância (km, ida e volta) entre duas cidades:
 * 1. cache da sessão;
 * 2. coordenadas já guardadas em cidade_local;
 * 3. consulta o OSM e guarda;
 * 4. falhou → null (a tela mantém o valor digitado).
 */
export async function distanciaEntreCidades(
  db: Db,
  acesso: Acesso,
  origem: string,
  destino: string,
  buscar: typeof fetch = fetch,
): Promise<number | null> {
  const o = separarCidade(origem);
  const d = separarCidade(destino);
  if (!o.cidade || !d.cidade) return null;
  const k = `${chaveCidade(o.cidade, o.uf)}>${chaveCidade(d.cidade, d.uf)}`;
  if (cache.has(k)) return cache.get(k)!;

  const coordenada = async (cidade: string, uf: string | null): Promise<Coordenada | null> => {
    const chave = chaveCidade(cidade, uf);
    const [guardada] = await db.select().from(cidadeLocal).where(eq(cidadeLocal.chave, chave));
    if (guardada?.latMicro != null && guardada.lonMicro != null) return { latMicro: guardada.latMicro, lonMicro: guardada.lonMicro };
    if (guardada) return null; // já marcada como não achada
    let c: Coordenada | null;
    try {
      c = await consultarCidade(cidade, uf, buscar);
    } catch {
      c = null;
    }
    const valores = {
      chave,
      cidade: cidade.trim(),
      uf: uf?.trim().toUpperCase() || null,
      latMicro: c?.latMicro ?? null,
      lonMicro: c?.lonMicro ?? null,
      origem: c ? ('osm' as const) : ('nao_achada' as const),
      atualizadoPor: acesso.usuarioId,
      atualizadoEm: new Date(),
    };
    await executarComo(db, acesso.usuarioId, (tx) =>
      tx.insert(cidadeLocal).values(valores).onConflictDoUpdate({ target: cidadeLocal.chave, set: valores }),
    );
    return c;
  };

  const [a, b] = [await coordenada(o.cidade, o.uf), await coordenada(d.cidade, d.uf)];
  const km = a && b ? distanciaEstimadaIdaEVolta(a, b) : null;
  cache.set(k, km);
  return km;
}
