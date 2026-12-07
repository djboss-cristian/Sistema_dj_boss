/**
 * Explorar gastos: filtra as despesas por período, categoria, show, centro de custo, cartão, conta,
 * forma de pagamento e etiqueta; devolve o total, o total por categoria e a lista.
 *
 * Regras:
 * - Só despesa (receita, transferência e pagamento de fatura não são gasto), do caixa do escopo (PJ ou PF).
 * - Cancelado e lixeira ficam de fora; pendente de valor também (não tem o que somar).
 * - A data é a do movimento, a mesma dos relatórios: compra no cartão na data da compra,
 *   pago na data do pagamento, o resto no vencimento.
 * - Rateio: sem filtro de show ou centro de custo, o lançamento conta inteiro, uma vez só.
 *   Filtrando por show ou centro, conta só a parte que cabe a ele.
 * - O total e o total por categoria são sempre a soma dos itens.
 *
 * Não existe ligação entre lançamento e pessoa, então não há filtro por pessoa.
 * Os filtros salvos usam a tabela filtro_salvo com tela = 'explorar' (o CRM só enxerga os seus).
 */
import { and, asc, desc, eq, exists, inArray, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { caixa, categoria, centroCusto, etiqueta, evento, filtroSalvo, lancamento, lancamentoEtiqueta, lancamentoRateio } from '@djboss/db/schema';
import { AcessoNegado, executarComo, exigir, type Acesso } from '@djboss/core';
import { tiposDoEscopo } from './escopo';
import { FORMAS_PAGAMENTO } from './lancamentos';
import { validar } from './validar';

const dataValida = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const data = z.string().refine(dataValida, 'Período inválido: use datas válidas.');
const id = (msg: string) => z.uuid(msg);
const lista = (msg: string) =>
  z
    .array(id(msg))
    .max(50, 'Escolha até 50 itens por filtro.')
    .optional()
    .transform((v) => (v && v.length ? v : undefined));

export const esquemaFiltrosGastos = z
  .object({
    de: data,
    ate: data,
    categoriaIds: lista('Categoria inválida.'),
    centroCustoId: id('Centro de custo inválido.').optional(),
    eventoId: id('Show inválido.').optional(),
    cartaoId: id('Cartão inválido.').optional(),
    contaId: id('Conta inválida.').optional(),
    formaPagamento: z.enum(FORMAS_PAGAMENTO, 'Forma de pagamento inválida.').optional(),
    etiquetaIds: lista('Etiqueta inválida.'),
    escopo: z.enum(['pj', 'pf'], 'Caixa inválido.'),
  })
  .strip()
  .refine((f) => f.ate >= f.de, { message: 'Período inválido: a data final vem antes da inicial.' });

export type FiltrosGastos = z.input<typeof esquemaFiltrosGastos>;

export interface LinhaGasto {
  id: string;
  descricao: string;
  /** Data do movimento (aaaa-mm-dd). */
  data: string;
  categoriaId: string | null;
  categoria: string;
  /** O que conta neste filtro: o valor inteiro, ou só a parte do rateio. */
  valorCentavos: number;
  /** Valor do lançamento inteiro. */
  valorTotalCentavos: number;
  /** Veio de uma parte do rateio (valorCentavos é só a parte). */
  rateado: boolean;
  formaPagamento: string;
  status: 'previsto' | 'pago';
  eventoId: string | null;
  centroCustoId: string | null;
}

export interface GastosPorCategoria {
  categoriaId: string | null;
  categoria: string;
  valorCentavos: number;
}

export interface ResultadoGastos {
  totalCentavos: number;
  porCategoria: GastosPorCategoria[];
  itens: LinhaGasto[];
}

const SEM_CATEGORIA = 'Sem categoria';

/** Data do movimento, igual à dos relatórios e da exportação para o contador. */
const DATA_MOVIMENTO = sql`(case
  when ${lancamento.cartaoId} is not null then coalesce(${lancamento.dataCompra}, ${lancamento.vencimento})
  when ${lancamento.status} = 'pago' then coalesce(${lancamento.dataPagamento}, ${lancamento.vencimento})
  else ${lancamento.vencimento} end)`;

export async function explorarGastos(db: Db, a: Acesso, filtros: FiltrosGastos): Promise<ResultadoGastos> {
  exigir(a, 'financeiro', 'ver');
  const f = validar(esquemaFiltrosGastos, filtros);

  const doEscopo = db.select({ id: caixa.id }).from(caixa).where(inArray(caixa.tipo, tiposDoEscopo(f.escopo)));
  const condicoes: (SQL | undefined)[] = [
    eq(lancamento.tipo, 'despesa'),
    ne(lancamento.status, 'cancelado'),
    vivo(lancamento),
    sql`${lancamento.valorCentavos} is not null`,
    inArray(lancamento.caixaId, doEscopo),
    sql`${DATA_MOVIMENTO} >= ${f.de}::date`,
    sql`${DATA_MOVIMENTO} <= ${f.ate}::date`,
    f.categoriaIds ? inArray(lancamento.categoriaId, f.categoriaIds) : undefined,
    f.cartaoId ? eq(lancamento.cartaoId, f.cartaoId) : undefined,
    f.contaId ? eq(lancamento.contaId, f.contaId) : undefined,
    f.formaPagamento ? eq(lancamento.formaPagamento, f.formaPagamento) : undefined,
    f.etiquetaIds
      ? exists(
          db
            .select({ um: sql`1` })
            .from(lancamentoEtiqueta)
            .where(and(eq(lancamentoEtiqueta.lancamentoId, lancamento.id), inArray(lancamentoEtiqueta.etiquetaId, f.etiquetaIds))),
        )
      : undefined,
  ];

  const colunas = {
    id: lancamento.id,
    descricao: lancamento.descricao,
    data: sql<string>`${DATA_MOVIMENTO}::text`,
    categoriaId: lancamento.categoriaId,
    categoria: categoria.nome,
    valorTotalCentavos: lancamento.valorCentavos,
    formaPagamento: lancamento.formaPagamento,
    status: lancamento.status,
    eventoId: lancamento.eventoId,
    centroCustoId: lancamento.centroCustoId,
  };
  const comRateio = db
    .select({ lancamentoId: lancamentoRateio.lancamentoId })
    .from(lancamentoRateio)
    .where(eq(lancamentoRateio.lancamentoId, lancamento.id));

  const filtraDestino = Boolean(f.eventoId || f.centroCustoId);
  const itens: LinhaGasto[] = [];
  const montar = (l: { id: string; descricao: string; data: string; categoriaId: string | null; categoria: string | null; valorTotalCentavos: number | null; formaPagamento: string; status: string; eventoId: string | null; centroCustoId: string | null }, valor: number, rateado: boolean): LinhaGasto => ({
    id: l.id,
    descricao: l.descricao,
    data: l.data,
    categoriaId: l.categoriaId,
    categoria: l.categoria ?? SEM_CATEGORIA,
    valorCentavos: valor,
    valorTotalCentavos: l.valorTotalCentavos ?? valor,
    rateado,
    formaPagamento: l.formaPagamento,
    status: l.status === 'pago' ? 'pago' : 'previsto',
    eventoId: l.eventoId,
    centroCustoId: l.centroCustoId,
  });

  // Gasto ligado direto (sem rateio): conta inteiro. Sem filtro de show/centro, todos entram aqui, rateados ou não.
  const destinoDireto = [f.eventoId ? eq(lancamento.eventoId, f.eventoId) : undefined, f.centroCustoId ? eq(lancamento.centroCustoId, f.centroCustoId) : undefined].filter(
    (x): x is SQL => x !== undefined,
  );
  const diretos = await db
    .select(colunas)
    .from(lancamento)
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(...condicoes, ...(filtraDestino ? [or(...destinoDireto), notExists(comRateio)] : [])));
  for (const l of diretos) itens.push(montar(l, l.valorTotalCentavos!, false));

  if (filtraDestino) {
    // Gasto rateado: entra só a parte do show ou do centro pedido.
    const destinoParte = [f.eventoId ? eq(lancamentoRateio.eventoId, f.eventoId) : undefined, f.centroCustoId ? eq(lancamentoRateio.centroCustoId, f.centroCustoId) : undefined].filter(
      (x): x is SQL => x !== undefined,
    );
    const partes = await db
      .select({ ...colunas, parte: lancamentoRateio.valorCentavos, parteEventoId: lancamentoRateio.eventoId, parteCentroId: lancamentoRateio.centroCustoId })
      .from(lancamentoRateio)
      .innerJoin(lancamento, eq(lancamento.id, lancamentoRateio.lancamentoId))
      .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
      .where(and(...condicoes, or(...destinoParte)));
    for (const p of partes) itens.push({ ...montar(p, p.parte, true), eventoId: p.parteEventoId, centroCustoId: p.parteCentroId });
  }

  itens.sort((x, y) => (x.data === y.data ? x.descricao.localeCompare(y.descricao, 'pt-BR') : x.data < y.data ? 1 : -1));

  const porId = new Map<string, GastosPorCategoria>();
  for (const i of itens) {
    const chave = i.categoriaId ?? '';
    const atual = porId.get(chave) ?? { categoriaId: i.categoriaId, categoria: i.categoria, valorCentavos: 0 };
    atual.valorCentavos += i.valorCentavos;
    porId.set(chave, atual);
  }
  const porCategoria = [...porId.values()].sort((x, y) => y.valorCentavos - x.valorCentavos || x.categoria.localeCompare(y.categoria, 'pt-BR'));
  return { totalCentavos: itens.reduce((s, i) => s + i.valorCentavos, 0), porCategoria, itens };
}

// ---------------------------------------------------------------------------
// Filtros salvos (tabela filtro_salvo, tela 'explorar'): de quem salvou, ninguém mais vê
// ---------------------------------------------------------------------------

const TELA = 'explorar';

export interface FiltroGastosSalvo {
  id: string;
  nome: string;
  filtros: z.output<typeof esquemaFiltrosGastos>;
}

export async function salvarFiltroGastos(db: Db, a: Acesso, nome: string, filtros: FiltrosGastos): Promise<string> {
  exigir(a, 'financeiro', 'ver');
  const n = nome?.trim();
  if (!n) throw new Error('Dê um nome ao filtro.');
  if (n.length > 80) throw new Error('Nome do filtro: no máximo 80 caracteres.');
  const f = validar(esquemaFiltrosGastos, filtros);
  const [existe] = await db
    .select({ id: filtroSalvo.id })
    .from(filtroSalvo)
    .where(and(eq(filtroSalvo.usuarioId, a.usuarioId), eq(filtroSalvo.tela, TELA), eq(filtroSalvo.nome, n)));
  if (existe) throw new Error('Já existe um filtro seu com esse nome.');
  return executarComo(db, a.usuarioId, async (tx) => {
    const [r] = await tx.insert(filtroSalvo).values({ usuarioId: a.usuarioId, tela: TELA, nome: n, criterios: f }).returning({ id: filtroSalvo.id });
    return r!.id;
  });
}

export async function listarFiltrosGastos(db: Db, a: Acesso): Promise<FiltroGastosSalvo[]> {
  exigir(a, 'financeiro', 'ver');
  const linhas = await db
    .select()
    .from(filtroSalvo)
    .where(and(eq(filtroSalvo.usuarioId, a.usuarioId), eq(filtroSalvo.tela, TELA)))
    .orderBy(asc(filtroSalvo.nome));
  const saida: FiltroGastosSalvo[] = [];
  for (const l of linhas) {
    const r = esquemaFiltrosGastos.safeParse(l.criterios);
    if (r.success) saida.push({ id: l.id, nome: l.nome, filtros: r.data });
  }
  return saida;
}

export async function apagarFiltroGastos(db: Db, a: Acesso, id: string): Promise<void> {
  exigir(a, 'financeiro', 'ver');
  const [f] = await db.select().from(filtroSalvo).where(eq(filtroSalvo.id, id));
  if (!f || f.usuarioId !== a.usuarioId || f.tela !== TELA) throw new AcessoNegado('Este filtro não é seu.');
  await executarComo(db, a.usuarioId, (tx) => tx.delete(filtroSalvo).where(eq(filtroSalvo.id, id)));
}

// ---------------------------------------------------------------------------
// Opções dos filtros (shows, centros de custo e etiquetas para os campos da tela)
// ---------------------------------------------------------------------------

export interface OpcoesExplorarGastos {
  shows: { id: string; nome: string; data: string }[];
  centros: { id: string; nome: string }[];
  etiquetas: { id: string; nome: string }[];
}

/** Lê direto das tabelas: quem tem Financeiro mas não tem Eventos também filtra por show. */
export async function opcoesExplorarGastos(db: Db, a: Acesso): Promise<OpcoesExplorarGastos> {
  exigir(a, 'financeiro', 'ver');
  const [shows, centros, etiquetas] = await Promise.all([
    db.select({ id: evento.id, nome: evento.nome, data: evento.data }).from(evento).where(vivo(evento)).orderBy(desc(evento.data)).limit(300),
    db.select({ id: centroCusto.id, nome: centroCusto.nome }).from(centroCusto).where(eq(centroCusto.arquivado, false)).orderBy(asc(centroCusto.nome)),
    db.select({ id: etiqueta.id, nome: etiqueta.nome }).from(etiqueta).where(eq(etiqueta.arquivada, false)).orderBy(asc(etiqueta.nome)),
  ]);
  return { shows, centros, etiquetas };
}
