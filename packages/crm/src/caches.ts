/**
 * Tabela de cachês por casa e cidade: valores de shows confirmados anteriores, para consulta.
 * Quem tem Financeiro vê todos; o vendedor vê só os clientes da própria carteira.
 */
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { cliente, evento } from '@djboss/db/schema';
import { AcessoNegado, tem, type Acesso } from '@djboss/core';

export interface LinhaCache {
  clienteId: string | null;
  /** Nome do cliente do CRM; sem cliente, o local digitado no show. */
  casa: string;
  cidade: string;
  uf: string | null;
  shows: number;
  ultimoCentavos: number;
  ultimaData: string;
  menorCentavos: number;
  maiorCentavos: number;
}

export async function tabelaDeCaches(db: Db, a: Acesso, f: { termo?: string; cidade?: string }): Promise<LinhaCache[]> {
  const todos = tem(a, 'financeiro', 'ver');
  if (!todos && !tem(a, 'crm', 'ver')) throw new AcessoNegado();
  const condicoes: (SQL | undefined)[] = [eq(evento.status, 'verde'), vivo(evento), sql`${evento.cacheCentavos} is not null`];
  // Vendedor: só shows ligados a clientes da carteira dele (show sem cliente não tem dono de carteira).
  if (!todos) condicoes.push(eq(cliente.carteiraVendedorId, a.usuarioId));
  if (f.cidade?.trim()) condicoes.push(sql`lower(${evento.cidade}) = lower(${f.cidade.trim()})`);
  if (f.termo?.trim()) {
    const p = `%${f.termo.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    condicoes.push(sql`coalesce(${cliente.nome}, ${evento.local}, ${evento.nome}) ilike ${p}`);
  }
  const shows = await db
    .select({
      clienteId: evento.clienteId,
      casa: sql<string>`coalesce(${cliente.nome}, ${evento.local}, ${evento.nome})`,
      cidade: evento.cidade,
      uf: evento.uf,
      data: evento.data,
      cache: evento.cacheCentavos,
    })
    .from(evento)
    .leftJoin(cliente, eq(cliente.id, evento.clienteId))
    .where(and(...condicoes))
    .orderBy(desc(evento.data))
    .limit(5000);

  const grupos = new Map<string, LinhaCache>();
  for (const s of shows) {
    const chave = `${s.clienteId ?? s.casa.toLowerCase()}|${s.cidade.toLowerCase()}`;
    const g = grupos.get(chave);
    const v = s.cache!;
    if (!g) {
      grupos.set(chave, {
        clienteId: s.clienteId,
        casa: s.casa,
        cidade: s.cidade,
        uf: s.uf,
        shows: 1,
        ultimoCentavos: v,
        ultimaData: s.data,
        menorCentavos: v,
        maiorCentavos: v,
      });
    } else {
      g.shows += 1;
      g.menorCentavos = Math.min(g.menorCentavos, v);
      g.maiorCentavos = Math.max(g.maiorCentavos, v);
    }
  }
  return [...grupos.values()].sort((x, y) => x.casa.localeCompare(y.casa, 'pt-BR') || x.cidade.localeCompare(y.cidade, 'pt-BR'));
}
