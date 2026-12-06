/**
 * Localização das cidades para a busca de dobra (decisão do dono, 02/12/2026):
 * latitude e longitude de cada cidade, uma vez só, pela base pública do OpenStreetMap.
 * Só o nome da cidade e a UF saem do sistema; nenhum dado de cliente. Distância em linha reta.
 */
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { cidadeLocal, cliente } from '@djboss/db/schema';
import { ehAdministrador, executarComo, exigir, type Acesso } from '@djboss/core';
import type { Buscar } from './cnpj';

export interface Coordenada {
  latMicro: number;
  lonMicro: number;
}

/** "  Maringá ", "pr" → "maringa|PR". */
export function chaveCidade(cidade: string, uf: string | null | undefined): string {
  const c = cidade
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return `${c}|${(uf ?? '').trim().toUpperCase()}`;
}

/** Distância em linha reta (fórmula de haversine), em km inteiros. */
export function distanciaKm(a: Coordenada, b: Coordenada): number {
  const rad = (micro: number) => (micro / 1e6) * (Math.PI / 180);
  const dLat = rad(b.latMicro - a.latMicro);
  const dLon = rad(b.lonMicro - a.lonMicro);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latMicro)) * Math.cos(rad(b.latMicro)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371.0088 * Math.asin(Math.sqrt(h)));
}

/** Data N meses antes (dia ajustado ao fim do mês: 31/08 − 6 meses = 28/02). */
export function menosMeses(data: string, meses: number): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const total = a * 12 + (m - 1) - meses;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

const ERRO_OSM = 'Não foi possível consultar o mapa agora. Tente mais tarde ou corrija a cidade à mão.';

/** Consulta uma cidade no OpenStreetMap (Nominatim). Não achada: null. */
export async function consultarCidade(cidade: string, uf: string | null, buscar: Buscar = fetch): Promise<Coordenada | null> {
  const q = uf ? `${cidade.trim()}, ${uf.trim().toUpperCase()}, Brasil` : `${cidade.trim()}, Brasil`;
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`;
  let r: Response;
  try {
    r = await buscar(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'DJBossSistema/1.0' } });
  } catch {
    throw new Error(ERRO_OSM);
  }
  if (!r.ok) throw new Error(ERRO_OSM);
  let lista: unknown;
  try {
    lista = await r.json();
  } catch {
    throw new Error(ERRO_OSM);
  }
  const p = Array.isArray(lista) ? (lista[0] as { lat?: string; lon?: string } | undefined) : undefined;
  const lat = Number(p?.lat);
  const lon = Number(p?.lon);
  if (!p || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { latMicro: Math.round(lat * 1e6), lonMicro: Math.round(lon * 1e6) };
}

async function gravar(db: Db, usuarioId: string, cidade: string, uf: string | null, c: Coordenada | null, origem: 'osm' | 'manual') {
  const valores = {
    chave: chaveCidade(cidade, uf),
    cidade: cidade.trim(),
    uf: uf?.trim().toUpperCase() || null,
    latMicro: c?.latMicro ?? null,
    lonMicro: c?.lonMicro ?? null,
    origem: c ? origem : ('nao_achada' as const),
    atualizadoPor: usuarioId,
    atualizadoEm: new Date(),
  };
  await executarComo(db, usuarioId, (tx) =>
    tx.insert(cidadeLocal).values(valores).onConflictDoUpdate({ target: cidadeLocal.chave, set: valores }),
  );
}

/** Coordenada já guardada (null se ainda não buscada ou não achada). */
export async function coordenadaGuardada(db: Db, cidade: string, uf: string | null): Promise<{ coordenada: Coordenada | null; buscada: boolean }> {
  const [l] = await db.select().from(cidadeLocal).where(eq(cidadeLocal.chave, chaveCidade(cidade, uf)));
  if (!l) return { coordenada: null, buscada: false };
  return { coordenada: l.latMicro != null && l.lonMicro != null ? { latMicro: l.latMicro, lonMicro: l.lonMicro } : null, buscada: true };
}

/** Coordenada da cidade: guardada ou, se nunca buscada, consulta agora e guarda. */
export async function coordenadaDe(db: Db, a: Acesso, cidade: string, uf: string | null, buscar: Buscar = fetch): Promise<Coordenada | null> {
  const g = await coordenadaGuardada(db, cidade, uf);
  if (g.buscada) return g.coordenada;
  const c = await consultarCidade(cidade, uf, buscar);
  await gravar(db, a.usuarioId, cidade, uf, c, 'osm');
  return c;
}

/**
 * Busca as cidades dos clientes da carteira que ainda não têm localização.
 * Respeita o limite do OpenStreetMap (uma consulta por segundo) e para em `limite` cidades por vez.
 */
export async function localizarPendentes(
  db: Db,
  a: Acesso,
  o: { buscar?: Buscar; pausaMs?: number; limite?: number } = {},
): Promise<{ localizadas: number; naoAchadas: string[]; restantes: number }> {
  exigir(a, 'crm', 'editar');
  const cidades = await db
    .selectDistinct({ cidade: cliente.cidade, uf: cliente.uf })
    .from(cliente)
    .where(and(isNotNull(cliente.cidade), vivo(cliente), ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId)));
  const guardadas = new Set((await db.select({ chave: cidadeLocal.chave }).from(cidadeLocal)).map((c) => c.chave));
  const vistas = new Set<string>();
  const pendentes = cidades.filter((c) => {
    const k = chaveCidade(c.cidade!, c.uf);
    if (guardadas.has(k) || vistas.has(k) || !c.cidade!.trim()) return false;
    vistas.add(k);
    return true;
  });
  const limite = o.limite ?? 20;
  let localizadas = 0;
  const naoAchadas: string[] = [];
  for (const [i, c] of pendentes.slice(0, limite).entries()) {
    if (i > 0 && (o.pausaMs ?? 1100) > 0) await new Promise((r) => setTimeout(r, o.pausaMs ?? 1100));
    const coord = await consultarCidade(c.cidade!, c.uf, o.buscar ?? fetch);
    await gravar(db, a.usuarioId, c.cidade!, c.uf, coord, 'osm');
    if (coord) localizadas++;
    else naoAchadas.push(`${c.cidade}${c.uf ? `/${c.uf}` : ''}`);
  }
  return { localizadas, naoAchadas, restantes: Math.max(0, pendentes.length - limite) };
}

/** Correção à mão: "-25.4284, -49.2733" (latitude, longitude). */
export async function corrigirLocalizacao(db: Db, a: Acesso, cidade: string, uf: string | null, texto: string): Promise<void> {
  exigir(a, 'crm', 'editar');
  if (!cidade?.trim()) throw new Error('Informe a cidade.');
  const m = texto.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  const lat = Number(m?.[1]);
  const lon = Number(m?.[2]);
  if (!m || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new Error('Informe latitude e longitude separadas por vírgula, com ponto decimal. Ex.: -25.4284, -49.2733');
  }
  await gravar(db, a.usuarioId, cidade, uf, { latMicro: Math.round(lat * 1e6), lonMicro: Math.round(lon * 1e6) }, 'manual');
}

/** Cidades da carteira e a situação de cada uma (para a tela de localização). */
export async function situacaoDasCidades(
  db: Db,
  a: Acesso,
): Promise<{ cidade: string; uf: string | null; clientes: number; situacao: 'osm' | 'manual' | 'nao_achada' | 'pendente' }[]> {
  exigir(a, 'crm', 'ver');
  const linhas = await db
    .select({ cidade: cliente.cidade, uf: cliente.uf, clientes: sql<number>`count(*)::int` })
    .from(cliente)
    .where(and(isNotNull(cliente.cidade), vivo(cliente), ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId)))
    .groupBy(cliente.cidade, cliente.uf);
  const locais = new Map((await db.select({ chave: cidadeLocal.chave, origem: cidadeLocal.origem }).from(cidadeLocal)).map((l) => [l.chave, l.origem]));
  // Mesma cidade escrita com e sem acento vira uma linha só.
  const porChave = new Map<string, { cidade: string; uf: string | null; clientes: number; situacao: 'osm' | 'manual' | 'nao_achada' | 'pendente' }>();
  for (const l of linhas) {
    if (!l.cidade?.trim()) continue;
    const k = chaveCidade(l.cidade, l.uf);
    const atual = porChave.get(k);
    if (atual) atual.clientes += l.clientes;
    else porChave.set(k, { cidade: l.cidade, uf: l.uf, clientes: l.clientes, situacao: (locais.get(k) as 'osm' | 'manual' | 'nao_achada' | undefined) ?? 'pendente' });
  }
  return [...porChave.values()].sort((x, y) => x.cidade.localeCompare(y.cidade, 'pt-BR'));
}
