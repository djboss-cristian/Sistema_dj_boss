import { and, eq, inArray, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { lancamento } from '@djboss/db/schema';
import { type Acesso, exigir } from '@djboss/core';
import { caixasDoEscopo, type Escopo } from './escopo';
import { criarLancamento } from './lancamentos';

/**
 * Detecção de duplicados prováveis: mesmo valor, mesma data (+/- 1 dia) e descrição parecida.
 * Não impede a criação, só avisa.
 */
export interface DuplicadoProvavel {
  id: string;
  descricao: string;
  data: string; // dataPagamento ou vencimento
  valorCentavos: number;
  tipo: 'receita' | 'despesa';
  competencia: string;
  similaridade: number; // 0-100
}

function similaridadeTexto(a: string, b: string): number {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').trim();
  const sa = norm(a);
  const sb = norm(b);
  if (sa === sb) return 100;
  const wordsA = new Set(sa.split(' ').filter(Boolean));
  const wordsB = new Set(sb.split(' ').filter(Boolean));
  const intersecao = [...wordsA].filter((w) => wordsB.has(w)).length;
  const uniao = new Set([...wordsA, ...wordsB]).size;
  return uniao ? Math.round((intersecao / uniao) * 100) : 0;
}

/**
 * Busca lançamentos existentes que parecem duplicados do que a pessoa está preenchendo.
 * Retorna até 3 candidatos ordenados por similaridade.
 */
export async function detectarDuplicados(
  db: Db,
  acesso: Acesso,
  o: {
    escopo: Escopo;
    tipo: 'receita' | 'despesa';
    descricao: string;
    valorCentavos: number | null;
    data: string; // dataPagamento ou vencimento (AAAA-MM-DD)
    ignorarId?: string; // ao editar
  },
): Promise<DuplicadoProvavel[]> {
  exigir(acesso, 'financeiro', 'ver');
  if (!o.valorCentavos) return [];

  const caixas = await caixasDoEscopo(db, o.escopo);
  if (!caixas.length) return [];

  const dia = o.data;
  const de = new Date(`${dia}T00:00:00Z`);
  de.setDate(de.getDate() - 1);
  const deStr = de.toISOString().slice(0, 10);
  const ate = new Date(`${dia}T00:00:00Z`);
  ate.setDate(ate.getDate() + 1);
  const ateStr = ate.toISOString().slice(0, 10);

  const rows = await db
    .select({
      id: lancamento.id,
      descricao: lancamento.descricao,
      valorCentavos: lancamento.valorCentavos,
      dataPagamento: lancamento.dataPagamento,
      vencimento: lancamento.vencimento,
      tipo: lancamento.tipo,
      competencia: lancamento.competencia,
    })
    .from(lancamento)
    .where(
      and(
        inArray(lancamento.caixaId, caixas),
        eq(lancamento.tipo, o.tipo),
        eq(lancamento.status, 'pago'),
        vivo(lancamento),
        sql`coalesce(${lancamento.dataPagamento}, ${lancamento.vencimento}) between ${deStr} and ${ateStr}`,
        sql`abs(${lancamento.valorCentavos} - ${o.valorCentavos}) <= 1`, // mesmo valor (centavos)
        o.ignorarId ? sql`${lancamento.id} <> ${o.ignorarId}` : sql``,
      ),
    )
    .limit(20);

  const dups: DuplicadoProvavel[] = rows
    .map((r) => ({
      id: r.id,
      descricao: r.descricao,
      data: r.dataPagamento ?? r.vencimento!,
      valorCentavos: Number(r.valorCentavos),
      tipo: r.tipo as 'receita' | 'despesa',
      competencia: r.competencia,
      similaridade: similaridadeTexto(r.descricao, o.descricao),
    }))
    .filter((d) => d.similaridade >= 60) // limiar
    .sort((a, b) => b.similaridade - a.similaridade)
    .slice(0, 3);

  return dups;
}

/**
 * Detecta possível transferência entre contas do mesmo caixa:
 * uma saída e uma entrada no mesmo dia (+/- 1), mesmo valor, contas diferentes.
 */
export interface TransferenciaDetectada {
  saida: { id: string; descricao: string; contaId: string | null; valorCentavos: number; data: string };
  entrada: { id: string; descricao: string; contaId: string | null; valorCentavos: number; data: string };
}

export async function detectarTransferencia(
  db: Db,
  acesso: Acesso,
  o: { escopo: Escopo; contaId: string | null; valorCentavos: number | null; data: string; tipo: 'receita' | 'despesa' },
): Promise<TransferenciaDetectada | null> {
  exigir(acesso, 'financeiro', 'ver');
  if (!o.valorCentavos || !o.contaId) return null;

  const caixas = await caixasDoEscopo(db, o.escopo);
  if (!caixas.length) return null;

  const dia = o.data;
  const de = new Date(`${dia}T00:00:00Z`);
  de.setDate(de.getDate() - 1);
  const deStr = de.toISOString().slice(0, 10);
  const ate = new Date(`${dia}T00:00:00Z`);
  ate.setDate(ate.getDate() + 1);
  const ateStr = ate.toISOString().slice(0, 10);

  // Se é despesa, procura receita correspondente; se receita, procura despesa
  const tipoOposto = o.tipo === 'despesa' ? 'receita' : 'despesa';

  const [linha] = await db
    .select({
      id: lancamento.id,
      descricao: lancamento.descricao,
      valorCentavos: lancamento.valorCentavos,
      dataPagamento: lancamento.dataPagamento,
      vencimento: lancamento.vencimento,
      contaId: lancamento.contaId,
    })
    .from(lancamento)
    .where(
      and(
        inArray(lancamento.caixaId, caixas),
        eq(lancamento.tipo, tipoOposto),
        eq(lancamento.status, 'pago'),
        vivo(lancamento),
        eq(lancamento.valorCentavos, o.valorCentavos),
        sql`coalesce(${lancamento.dataPagamento}, ${lancamento.vencimento}) between ${deStr} and ${ateStr}`,
        sql`${lancamento.contaId} is distinct from ${o.contaId}`,
      ),
    )
    .limit(1);

  if (!linha) return null;

  const dado = {
    id: linha.id,
    descricao: linha.descricao,
    contaId: linha.contaId,
    valorCentavos: Number(linha.valorCentavos),
    data: linha.dataPagamento ?? linha.vencimento!,
  };

  return o.tipo === 'despesa'
    ? { saida: { ...dado, tipo: 'despesa' as any }, entrada: { ...dado, tipo: 'receita' as any } } as TransferenciaDetectada
    : { entrada: { ...dado, tipo: 'receita' as any }, saida: { ...dado, tipo: 'despesa' as any } } as TransferenciaDetectada;
}

/**
 * Cria estorno vinculado ao lançamento original (despesa vira receita e vice-versa).
 * Marca o original como tendo estorno.
 */
export async function criarEstorno(
  db: Db,
  acesso: Acesso,
  lancamentoId: string,
  o: { descricao?: string; data?: string; observacoes?: string },
): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const [l] = await db.select().from(lancamento).where(eq(lancamento.id, lancamentoId));
  if (!l) throw new Error('Lançamento não encontrado.');

  const tipoEstorno = l.tipo === 'despesa' ? 'receita' : 'despesa';
  const descricao = o.descricao ?? `Estorno: ${l.descricao}`;
  const data = o.data ?? l.dataPagamento ?? l.vencimento;

  const { ids } = await criarLancamento(db, acesso, {
    tipo: tipoEstorno,
    descricao,
    categoriaId: l.categoriaId!,
    subcategoriaId: l.subcategoriaId ?? null,
    valorCentavos: l.valorCentavos!,
    vencimento: data,
    pago: true,
    dataPagamento: data,
    caixaId: l.caixaId,
    contaId: l.contaId,
    formaPagamento: l.formaPagamento,
    observacoes: o.observacoes ?? `Estorno do lançamento ${l.id}`,
    etiquetas: ['estorno'],
  });

  return ids[0]!;
}

export { similaridadeTexto };