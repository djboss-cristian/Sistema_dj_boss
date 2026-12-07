/**
 * Centros de custo e rateio de um gasto entre shows (ex.: o hotel de um fim de semana com 3 datas).
 * Cada show já é um centro de custo; os outros (Carro, Estúdio, turnê) ficam em centro_custo.
 * Com rateio, o show/centro direto do lançamento fica vazio: só as partes contam (nada é contado duas vezes).
 * O financeiro não importa eventos: o show é lido direto da tabela para validar e pegar o cachê.
 */
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { centroCusto, evento, lancamento, lancamentoRateio } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { dividirValor, type ModoRateio } from './rateio-calculo';
import { validar } from './validar';

export * from './rateio-calculo';

// ---------------------------------------------------------------------------
// Centros de custo
// ---------------------------------------------------------------------------

export type CentroCusto = typeof centroCusto.$inferSelect;

const nomeCentro = z.string().trim().min(1, 'Informe o nome do centro de custo.').max(80, 'Nome longo demais (até 80 letras).');

/** Centros de custo ativos (ou todos, com os arquivados), em ordem de nome. */
export async function listarCentrosCusto(db: Db, a: Acesso, opcoes: { incluirArquivados?: boolean } = {}): Promise<CentroCusto[]> {
  exigir(a, 'financeiro', 'ver');
  return db
    .select()
    .from(centroCusto)
    .where(opcoes.incluirArquivados ? undefined : eq(centroCusto.arquivado, false))
    .orderBy(asc(centroCusto.nome));
}

async function centroPeloNome(tx: Db, nome: string): Promise<CentroCusto | undefined> {
  const [c] = await tx
    .select()
    .from(centroCusto)
    .where(sql`lower(${centroCusto.nome}) = lower(${nome})`);
  return c;
}

/** Cria um centro de custo. Se já existia arquivado com o mesmo nome, ele volta. */
export async function criarCentroCusto(db: Db, a: Acesso, nome: string): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  const n = validar(nomeCentro, nome ?? '');
  return executarComo(db, a.usuarioId, async (tx) => {
    const existente = await centroPeloNome(tx, n);
    if (existente && !existente.arquivado) throw new Error('Já existe um centro de custo com esse nome.');
    if (existente) {
      await tx.update(centroCusto).set({ arquivado: false }).where(eq(centroCusto.id, existente.id));
      return existente.id;
    }
    const [c] = await tx.insert(centroCusto).values({ nome: n }).returning({ id: centroCusto.id });
    return c!.id;
  });
}

export async function renomearCentroCusto(db: Db, a: Acesso, id: string, nome: string): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  const n = validar(nomeCentro, nome ?? '');
  await executarComo(db, a.usuarioId, async (tx) => {
    const outro = await centroPeloNome(tx, n);
    if (outro && outro.id !== id) throw new Error('Já existe um centro de custo com esse nome.');
    const r = await tx.update(centroCusto).set({ nome: n }).where(eq(centroCusto.id, id)).returning({ id: centroCusto.id });
    if (!r.length) throw new Error('Centro de custo não encontrado.');
  });
}

/** Arquiva (ou desarquiva) um centro de custo. Nada é apagado: os gastos antigos continuam ligados a ele. */
export async function arquivarCentroCusto(db: Db, a: Acesso, id: string, arquivado = true): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  await executarComo(db, a.usuarioId, async (tx) => {
    const r = await tx.update(centroCusto).set({ arquivado }).where(eq(centroCusto.id, id)).returning({ id: centroCusto.id });
    if (!r.length) throw new Error('Centro de custo não encontrado.');
  });
}

/** O centro de custo existe e não está arquivado. Usado ao ligar um lançamento direto a ele. */
export async function conferirCentroCusto(tx: Db, id: string): Promise<void> {
  const [c] = await tx.select({ id: centroCusto.id }).from(centroCusto).where(and(eq(centroCusto.id, id), eq(centroCusto.arquivado, false)));
  if (!c) throw new Error('Centro de custo não encontrado ou arquivado.');
}

// ---------------------------------------------------------------------------
// Rateio
// ---------------------------------------------------------------------------

export interface DestinoRateio {
  eventoId?: string | null;
  centroCustoId?: string | null;
  /** Modo manual em valor. */
  valorCentavos?: number | null;
  /** Modo manual em percentual (pontos-base: 10000 = 100%). */
  percentualBp?: number | null;
}

const esquemaDestino = z.object({
  eventoId: z.uuid('Show inválido.').nullish(),
  centroCustoId: z.uuid('Centro de custo inválido.').nullish(),
  valorCentavos: z.number().int().positive('Cada parte precisa de valor maior que zero.').nullish(),
  percentualBp: z.number().int().min(1, 'Cada parte precisa de percentual maior que zero.').max(10000, 'Percentual acima de 100%.').nullish(),
});

export const esquemaRateio = z.object({
  modo: z.enum(['igual', 'cache', 'manual'], 'Escolha como dividir.'),
  destinos: z.array(esquemaDestino).max(50, 'Divida entre até 50 destinos.'),
});
export type RateioInformado = z.input<typeof esquemaRateio>;

type LinhaLancamento = typeof lancamento.$inferSelect;

/**
 * Grava as partes de um lançamento (substitui as anteriores; lista vazia tira o rateio).
 * Roda dentro da transação de quem chama. A soma das partes é sempre o valor do lançamento.
 */
export async function gravarRateio(
  tx: Db,
  usuarioId: string,
  l: LinhaLancamento,
  destinosInformados: DestinoRateio[],
  modo: ModoRateio,
): Promise<void> {
  const { destinos } = validar(esquemaRateio, { modo, destinos: destinosInformados });
  if (l.tipo !== 'despesa') throw new Error('Só despesa é dividida entre shows.');
  if (l.status === 'cancelado') throw new Error('Lançamento cancelado não pode ser dividido.');
  if (l.antesDoControle) throw new Error('Lançamento de antes do controle não é dividido entre shows: ele fica só no histórico.');
  if (l.origemEvento) throw new Error('Este lançamento é do show (cachê, ajuda de custo ou comissão) e não se divide.');
  if (l.ajusteDeId) throw new Error('Ajuste (juros, multa, desconto) não se divide: divida a parcela de origem.');

  await tx.delete(lancamentoRateio).where(eq(lancamentoRateio.lancamentoId, l.id));
  if (!destinos.length) return;
  const total = l.valorCentavos;
  if (total == null) throw new Error('Informe o valor antes de dividir entre shows.');

  for (const d of destinos) {
    if (!d.eventoId === !d.centroCustoId) throw new Error('Em cada parte, escolha um show ou um centro de custo.');
  }
  const chaves = destinos.map((d) => (d.eventoId ? `e:${d.eventoId}` : `c:${d.centroCustoId}`));
  if (new Set(chaves).size !== chaves.length) throw new Error('Show ou centro de custo repetido na divisão.');

  const idsShow = destinos.flatMap((d) => (d.eventoId ? [d.eventoId] : []));
  const idsCentro = destinos.flatMap((d) => (d.centroCustoId ? [d.centroCustoId] : []));
  const shows = idsShow.length
    ? await tx.select({ id: evento.id, cacheCentavos: evento.cacheCentavos }).from(evento).where(and(inArray(evento.id, idsShow), vivo(evento)))
    : [];
  if (shows.length !== idsShow.length) throw new Error('Show não encontrado.');
  if (idsCentro.length) {
    const centros = await tx
      .select({ id: centroCusto.id })
      .from(centroCusto)
      .where(and(inArray(centroCusto.id, idsCentro), eq(centroCusto.arquivado, false)));
    if (centros.length !== idsCentro.length) throw new Error('Centro de custo não encontrado ou arquivado.');
  }

  let valores: number[];
  if (modo === 'igual') {
    valores = dividirValor(total, destinos.length);
  } else if (modo === 'cache') {
    if (idsCentro.length) throw new Error('Pelo cachê, só shows: tire o centro de custo ou divida em partes iguais.');
    const cache = new Map(shows.map((s) => [s.id, s.cacheCentavos]));
    const pesos = destinos.map((d) => cache.get(d.eventoId!) ?? null);
    if (pesos.some((p) => p == null)) throw new Error('Há show sem cachê: divida em partes iguais ou no manual.');
    valores = dividirValor(total, destinos.length, pesos as number[]);
  } else {
    const emValor = destinos.every((d) => d.valorCentavos != null && d.percentualBp == null);
    const emPercentual = destinos.every((d) => d.percentualBp != null && d.valorCentavos == null);
    if (emValor) {
      valores = destinos.map((d) => d.valorCentavos!);
      if (valores.reduce((s, v) => s + v, 0) !== total) throw new Error('A soma das partes não bate com o valor do lançamento.');
    } else if (emPercentual) {
      const pesos = destinos.map((d) => d.percentualBp!);
      if (pesos.reduce((s, v) => s + v, 0) !== 10000) throw new Error('A soma dos percentuais tem que dar 100%.');
      valores = dividirValor(total, destinos.length, pesos);
    } else {
      throw new Error('No manual, informe em todas as partes o valor ou, em todas, o percentual.');
    }
  }
  if (valores.some((v) => v <= 0)) throw new Error('O valor é pequeno demais para dividir entre tantas partes.');

  await tx.insert(lancamentoRateio).values(
    destinos.map((d, i) => ({
      lancamentoId: l.id,
      eventoId: d.eventoId ?? null,
      centroCustoId: d.centroCustoId ?? null,
      valorCentavos: valores[i]!,
      ordem: i,
    })),
  );
  // As partes substituem o vínculo direto: o gasto não conta duas vezes no show.
  if (l.eventoId || l.centroCustoId) {
    await tx
      .update(lancamento)
      .set({ eventoId: null, centroCustoId: null, atualizadoPor: usuarioId, atualizadoEm: new Date() })
      .where(eq(lancamento.id, l.id));
  }
}

/**
 * O valor do lançamento mudou (antigo → novo): cada parte acompanha na proporção dela sobre o valor ANTIGO.
 * Se as partes somavam o valor antigo (o normal), passam a somar exatamente o novo. Se não somavam
 * (ex.: parte de um show expurgado, de um gasto já cancelado), a fatia que faltava continua de fora:
 * nenhuma parte cresce além da proporção que tinha.
 */
export async function reajustarRateio(tx: Db, lancamentoId: string, valorAntigoCentavos: number | null, novoValorCentavos: number): Promise<void> {
  const partes = await tx
    .select({ id: lancamentoRateio.id, valorCentavos: lancamentoRateio.valorCentavos })
    .from(lancamentoRateio)
    .where(eq(lancamentoRateio.lancamentoId, lancamentoId))
    .orderBy(asc(lancamentoRateio.ordem));
  if (!partes.length) return;
  const soma = partes.reduce((s, p) => s + p.valorCentavos, 0);
  const antigo = valorAntigoCentavos ?? soma;
  // A fatia sem dono (antigo − soma) entra como peso e depois é descartada; a sobra dos centavos vai para a primeira parte.
  const fora = Math.max(0, antigo - soma);
  const pesos = [...partes.map((p) => p.valorCentavos), fora];
  const novos = dividirValor(novoValorCentavos, pesos.length, pesos);
  if (novos.slice(0, partes.length).some((v) => v <= 0)) throw new Error('O valor novo é pequeno demais para as partes da divisão entre shows.');
  for (let i = 0; i < partes.length; i++) {
    await tx.update(lancamentoRateio).set({ valorCentavos: novos[i]! }).where(eq(lancamentoRateio.id, partes[i]!.id));
  }
}

/** O lançamento tem partes de rateio? */
export async function temRateio(tx: Db, lancamentoId: string): Promise<boolean> {
  const [r] = await tx.select({ id: lancamentoRateio.id }).from(lancamentoRateio).where(eq(lancamentoRateio.lancamentoId, lancamentoId)).limit(1);
  return Boolean(r);
}

/**
 * Divide um gasto entre shows e/ou centros de custo. A soma tem que bater com o lançamento.
 * Igual: partes iguais (a sobra dos centavos vai para o primeiro). Cachê: proporcional ao cachê de cada show.
 * Manual: valor de cada parte (soma = valor do lançamento) ou percentual (soma = 100%).
 * Lista vazia tira o rateio. Lançamento de antes do controle não se divide; compra no cartão, sim.
 */
export async function definirRateio(
  db: Db,
  a: Acesso,
  lancamentoId: string,
  destinos: DestinoRateio[],
  modo: ModoRateio,
): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  await executarComo(db, a.usuarioId, async (tx) => {
    const [l] = await tx.select().from(lancamento).where(and(eq(lancamento.id, lancamentoId), vivo(lancamento)));
    if (!l) throw new Error('Lançamento não encontrado.');
    await gravarRateio(tx, a.usuarioId, l, destinos, modo);
  });
}

export interface ParteDoRateio {
  eventoId: string | null;
  centroCustoId: string | null;
  rotulo: string;
  valorCentavos: number;
  /** O show desta parte está na lixeira: a parte não conta em lugar nenhum. */
  showNaLixeira: boolean;
}

/** As partes de um lançamento vivo, na ordem em que foram escolhidas. */
export async function rateioDoLancamento(db: Db, a: Acesso, lancamentoId: string): Promise<{ destinos: ParteDoRateio[] }> {
  exigir(a, 'financeiro', 'ver');
  const [l] = await db.select({ id: lancamento.id }).from(lancamento).where(and(eq(lancamento.id, lancamentoId), vivo(lancamento)));
  if (!l) throw new Error('Lançamento não encontrado.');
  const linhas = await db
    .select({
      eventoId: lancamentoRateio.eventoId,
      centroCustoId: lancamentoRateio.centroCustoId,
      valorCentavos: lancamentoRateio.valorCentavos,
      showNome: evento.nome,
      showData: evento.data,
      showApagadoEm: evento.apagadoEm,
      centroNome: centroCusto.nome,
    })
    .from(lancamentoRateio)
    .leftJoin(evento, eq(evento.id, lancamentoRateio.eventoId))
    .leftJoin(centroCusto, eq(centroCusto.id, lancamentoRateio.centroCustoId))
    .where(eq(lancamentoRateio.lancamentoId, lancamentoId))
    .orderBy(asc(lancamentoRateio.ordem));
  return {
    destinos: linhas.map((r) => ({
      eventoId: r.eventoId,
      centroCustoId: r.centroCustoId,
      rotulo: r.eventoId ? `${r.showData!.slice(8, 10)}/${r.showData!.slice(5, 7)} - ${r.showNome}` : (r.centroNome ?? ''),
      valorCentavos: r.valorCentavos,
      showNaLixeira: r.showApagadoEm != null,
    })),
  };
}

