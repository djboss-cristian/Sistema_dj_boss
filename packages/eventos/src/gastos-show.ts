/**
 * Gastos do show (diretos e partes de rateio) e as sugestões do lançamento de despesa:
 * entre quais shows dividir e a qual show ligar.
 */
import { and, asc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { categoria, evento, lancamento, lancamentoRateio, subcategoria } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import { somarDias } from '@djboss/financeiro';
import { rotuloEvento } from './regras';

export interface GastoDoShow {
  lancamentoId: string;
  descricao: string;
  categoria: string | null;
  subcategoria: string | null;
  /** direto: o gasto inteiro é do show; rateio: só a parte do show. */
  origem: 'direto' | 'rateio';
  /** Sem valor (pendente de valor): null. No rateio, a parte do show. */
  valorCentavos: number | null;
  vencimento: string;
}

/** Sem conferir acesso: a margem também usa. O show já foi conferido vivo por quem chama. */
export async function gastosDoShowSemAcesso(db: Db, eventoId: string): Promise<GastoDoShow[]> {
  const diretos = await db
    .select({
      lancamentoId: lancamento.id,
      descricao: lancamento.descricao,
      categoria: categoria.nome,
      subcategoria: subcategoria.nome,
      valorCentavos: lancamento.valorCentavos,
      vencimento: lancamento.vencimento,
    })
    .from(lancamento)
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .leftJoin(subcategoria, eq(subcategoria.id, lancamento.subcategoriaId))
    .where(
      and(
        eq(lancamento.eventoId, eventoId),
        eq(lancamento.tipo, 'despesa'),
        isNull(lancamento.origemEvento),
        ne(lancamento.status, 'cancelado'),
        vivo(lancamento),
        // Com rateio, valem só as partes: o vínculo direto é ignorado (não conta duas vezes).
        sql`not exists (select 1 from ${lancamentoRateio} where ${lancamentoRateio.lancamentoId} = ${lancamento.id})`,
      ),
    )
    .orderBy(asc(lancamento.vencimento), asc(lancamento.criadoEm));
  const partes = await db
    .select({
      lancamentoId: lancamento.id,
      descricao: lancamento.descricao,
      categoria: categoria.nome,
      subcategoria: subcategoria.nome,
      valorCentavos: lancamentoRateio.valorCentavos,
      vencimento: lancamento.vencimento,
    })
    .from(lancamentoRateio)
    .innerJoin(lancamento, eq(lancamento.id, lancamentoRateio.lancamentoId))
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .leftJoin(subcategoria, eq(subcategoria.id, lancamento.subcategoriaId))
    .where(and(eq(lancamentoRateio.eventoId, eventoId), ne(lancamento.status, 'cancelado'), vivo(lancamento)))
    .orderBy(asc(lancamento.vencimento), asc(lancamento.criadoEm));
  return [...diretos.map((g) => ({ ...g, origem: 'direto' as const })), ...partes.map((g) => ({ ...g, origem: 'rateio' as const }))];
}

/** Gastos do show: os lançados direto nele e a parte dele nos gastos divididos. Mostra dinheiro: só quem vê o Financeiro. */
export async function gastosDoShow(db: Db, a: Acesso, eventoId: string): Promise<GastoDoShow[]> {
  exigir(a, 'financeiro', 'ver');
  const [e] = await db.select({ id: evento.id }).from(evento).where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!e) throw new Error('Show não encontrado.');
  return gastosDoShowSemAcesso(db, eventoId);
}

/** Gastos de viagem comparados com a ajuda de custo (subcategorias de Logística ou categorias com esses nomes). */
export const CATEGORIAS_DE_VIAGEM = ['Combustível', 'Alimentação', 'Hospedagem', 'Pedágio', 'Estacionamento'] as const;

const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
const NOMES_DE_VIAGEM = new Set(CATEGORIAS_DE_VIAGEM.map(semAcento));

/** O gasto é de viagem pela subcategoria ou, sem ela, pelo nome da categoria. */
export const ehGastoDeViagem = (g: Pick<GastoDoShow, 'categoria' | 'subcategoria'>) =>
  [g.subcategoria, g.categoria].some((n) => n != null && NOMES_DE_VIAGEM.has(semAcento(n)));

export interface AjudaVersusViagem {
  /** Ajuda de custo do show. */
  ajudaCentavos: number;
  /** A ajuda já entrou (recebimento registrado ou recebida antes do controle). */
  ajudaRecebida: boolean;
  /** Combustível, alimentação, hospedagem, pedágio e estacionamento do show (com as partes de rateio). */
  gastoViagemCentavos: number;
  /** Ajuda − gasto de viagem (negativo: a viagem custou mais que a ajuda). */
  sobraCentavos: number;
  /** Algum gasto de viagem ainda sem valor. */
  semValor: number;
}

/** "Ajuda recebida × gasto de viagem" do show. Mostra dinheiro: só quem vê o Financeiro. */
export async function ajudaVersusViagem(db: Db, a: Acesso, eventoId: string): Promise<AjudaVersusViagem> {
  exigir(a, 'financeiro', 'ver');
  const [e] = await db
    .select({ id: evento.id, ajuda: evento.ajudaCustoCentavos })
    .from(evento)
    .where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!e) throw new Error('Show não encontrado.');
  const viagem = (await gastosDoShowSemAcesso(db, eventoId)).filter(ehGastoDeViagem);
  const gastoViagemCentavos = viagem.reduce((s, g) => s + (g.valorCentavos ?? 0), 0);
  const ajudas = await db
    .select({ status: lancamento.status })
    .from(lancamento)
    .where(and(eq(lancamento.eventoId, eventoId), eq(lancamento.origemEvento, 'ajuda'), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
  return {
    ajudaCentavos: e.ajuda,
    ajudaRecebida: ajudas.length > 0 && ajudas.every((l) => l.status === 'pago'),
    gastoViagemCentavos,
    sobraCentavos: e.ajuda - gastoViagemCentavos,
    semValor: viagem.filter((g) => g.valorCentavos == null).length,
  };
}

/** Segunda-feira da semana da data (semana de segunda a domingo). */
function segundaDaSemana(data: string): string {
  const [ano, mes, dia] = data.split('-').map(Number);
  const diaDaSemana = new Date(Date.UTC(ano!, mes! - 1, dia!)).getUTCDay(); // 0 = domingo
  return somarDias(data, -((diaDaSemana + 6) % 7));
}

/**
 * Shows sugeridos para dividir um gasto da data: verdes ou amarelos de sexta a domingo da mesma semana,
 * mais os que ficam a até 2 dias da data. Ordem da agenda.
 */
export async function sugerirRateio(
  db: Db,
  a: Acesso,
  data: string,
): Promise<{ eventoId: string; rotulo: string; cacheCentavos: number | null }[]> {
  exigir(a, 'financeiro', 'ver');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data inválida.');
  const segunda = segundaDaSemana(data);
  const linhas = await db
    .select()
    .from(evento)
    .where(
      and(
        inArray(evento.status, ['verde', 'amarelo']),
        vivo(evento),
        or(
          and(gte(evento.data, somarDias(segunda, 4)), lte(evento.data, somarDias(segunda, 6))),
          and(gte(evento.data, somarDias(data, -2)), lte(evento.data, somarDias(data, 2))),
        ),
      ),
    )
    .orderBy(asc(evento.data), asc(evento.inicio), asc(evento.nome));
  return linhas.map((e) => ({ eventoId: e.id, rotulo: rotuloEvento(e), cacheCentavos: e.cacheCentavos }));
}

/** Centro de custo sugerido para um gasto da data: o show do dia ou, sem show no dia, o da véspera. */
export async function sugerirCentroCusto(
  db: Db,
  a: Acesso,
  data: string,
): Promise<{ eventoId?: string; centroCustoId?: string } | null> {
  exigir(a, 'financeiro', 'ver');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data inválida.');
  for (const dia of [data, somarDias(data, -1)]) {
    const [e] = await db
      .select({ id: evento.id })
      .from(evento)
      .where(and(eq(evento.data, dia), inArray(evento.status, ['verde', 'amarelo']), vivo(evento)))
      .orderBy(asc(evento.inicio), asc(evento.nome))
      .limit(1);
    if (e) return { eventoId: e.id };
  }
  return null;
}
