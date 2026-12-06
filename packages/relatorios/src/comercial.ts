/**
 * Relatório comercial por vendedor (dono da carteira do cliente): negociações novas, propostas
 * enviadas, fechadas (com valor), perdidas e taxa de fechamento no período, mais o que está em
 * aberto agora, por etapa. Quem não é administrador vê só a própria carteira.
 * Exige Relatórios (ver) e CRM (ver).
 */
import { sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { ehAdministrador, exigir, type Acesso } from '@djboss/core';
import { somarDias } from '@djboss/financeiro';
import type { Intervalo } from './periodos';

const ETAPAS_ABERTAS = ['lead', 'qualificado', 'proposta', 'negociacao'] as const;
type EtapaAberta = (typeof ETAPAS_ABERTAS)[number];

export interface LinhaComercial {
  novas: number;
  propostas: number;
  fechadas: number;
  valorFechadoCentavos: number;
  perdidas: number;
  /** Fechadas ÷ (fechadas + perdidas), em pontos-base. Sem decisão no período: null. */
  taxaFechamentoBp: number | null;
  abertas: Record<EtapaAberta, number>;
  valorEmAbertoCentavos: number;
}

export interface RelatorioComercial {
  intervalo: Intervalo;
  vendedores: (LinhaComercial & { vendedorId: string; nome: string })[];
  total: LinhaComercial;
}

async function linhas<T>(db: Db, consulta: ReturnType<typeof sql>): Promise<T[]> {
  const r = (await db.execute(consulta)) as unknown as T[] | { rows: T[] };
  return Array.isArray(r) ? r : r.rows;
}

const vazia = (): LinhaComercial => ({
  novas: 0,
  propostas: 0,
  fechadas: 0,
  valorFechadoCentavos: 0,
  perdidas: 0,
  taxaFechamentoBp: null,
  abertas: { lead: 0, qualificado: 0, proposta: 0, negociacao: 0 },
  valorEmAbertoCentavos: 0,
});

const taxa = (l: LinhaComercial) => (l.fechadas + l.perdidas ? Math.round((l.fechadas * 10000) / (l.fechadas + l.perdidas)) : null);

export async function relatorioComercial(db: Db, a: Acesso, intervalo: Intervalo): Promise<RelatorioComercial> {
  exigir(a, 'relatorios', 'ver');
  exigir(a, 'crm', 'ver');
  // Datas do período no fuso de São Paulo (sem horário de verão desde 2019).
  const inicio = `${intervalo.de}T00:00:00-03:00`;
  const fim = `${somarDias(intervalo.ate, 1)}T00:00:00-03:00`;
  const carteira = ehAdministrador(a) ? sql`` : sql`and c.carteira_vendedor_id = ${a.usuarioId}`;

  type Linha = { vendedor_id: string; nome: string; indicador: string; n: string | number; valor: string | number | null };
  const ls = await linhas<Linha>(
    db,
    sql`select c.carteira_vendedor_id as vendedor_id, u.nome, 'nova' as indicador, count(*) as n, 0 as valor
          from negociacao n join cliente c on c.id = n.cliente_id join usuario u on u.id = c.carteira_vendedor_id
         where n.apagado_em is null and n.criado_em >= ${inicio}::timestamptz and n.criado_em < ${fim}::timestamptz ${carteira}
         group by 1, 2
        union all
        select c.carteira_vendedor_id, u.nome, h.para::text, count(distinct n.id), coalesce(sum(n.valor_centavos), 0)
          from negociacao_historico h join negociacao n on n.id = h.negociacao_id
          join cliente c on c.id = n.cliente_id join usuario u on u.id = c.carteira_vendedor_id
         where h.tipo = 'etapa' and h.para in ('proposta', 'fechado', 'perdido') and n.apagado_em is null
           and h.criado_em >= ${inicio}::timestamptz and h.criado_em < ${fim}::timestamptz ${carteira}
         group by 1, 2, 3
        union all
        select c.carteira_vendedor_id, u.nome, 'aberta:' || n.etapa::text, count(*), coalesce(sum(n.valor_centavos), 0)
          from negociacao n join cliente c on c.id = n.cliente_id join usuario u on u.id = c.carteira_vendedor_id
         where n.etapa in ('lead', 'qualificado', 'proposta', 'negociacao') and n.apagado_em is null ${carteira}
         group by 1, 2, 3`,
  );

  const porVendedor = new Map<string, LinhaComercial & { vendedorId: string; nome: string }>();
  const total = vazia();
  for (const l of ls) {
    const v = porVendedor.get(l.vendedor_id) ?? { ...vazia(), vendedorId: l.vendedor_id, nome: l.nome };
    const n = Number(l.n);
    const valor = Number(l.valor ?? 0);
    for (const alvo of [v, total]) {
      if (l.indicador === 'nova') alvo.novas += n;
      else if (l.indicador === 'proposta') alvo.propostas += n;
      else if (l.indicador === 'fechado') {
        alvo.fechadas += n;
        alvo.valorFechadoCentavos += valor;
      } else if (l.indicador === 'perdido') alvo.perdidas += n;
      else if (l.indicador.startsWith('aberta:')) {
        alvo.abertas[l.indicador.slice(7) as EtapaAberta] += n;
        alvo.valorEmAbertoCentavos += valor;
      }
    }
    porVendedor.set(l.vendedor_id, v);
  }
  const vendedores = [...porVendedor.values()].map((v) => ({ ...v, taxaFechamentoBp: taxa(v) }));
  vendedores.sort((x, y) => y.valorFechadoCentavos - x.valorFechadoCentavos || x.nome.localeCompare(y.nome, 'pt-BR'));
  return { intervalo: { de: intervalo.de, ate: intervalo.ate }, vendedores, total: { ...total, taxaFechamentoBp: taxa(total) } };
}
