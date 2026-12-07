/**
 * Lixeira: apagar marca o item (apagado_em, apagado_por) e o que está ligado a ele no mesmo lote;
 * restaurar devolve o lote inteiro; o expurgo apaga de verdade (só o administrador ou a rotina).
 *
 * O lote é o id do item apagado (a raiz). Filhos sem as colunas da lixeira (parcelas, equipe,
 * deslocamentos, ficha) ficam escondidos pelo pai: toda leitura deles passa por um pai vivo.
 */
import { and, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias, type AnyPgColumn, type PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '@djboss/db';
import {
  anexo,
  cliente,
  clienteContato,
  clienteEtiqueta,
  comissaoVenda,
  contrato,
  deslocamento,
  despesaModelo,
  evento,
  eventoEquipe,
  eventoParcela,
  ficha,
  fichaAnexo,
  fichaCampo,
  fichaChecklist,
  fichaContato,
  fichaDocumento,
  fichaSecao,
  hold,
  lancamento,
  lancamentoDivisao,
  lancamentoEtiqueta,
  lancamentoRateio,
  negociacao,
  negociacaoHistorico,
  pessoa,
  posVenda,
  simulacao,
  transacaoBancaria,
  transferenciaCarteira,
  usuario,
} from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigirAdministrador, tem, type Acesso } from './acesso';

export type TipoLixeira = 'lancamento' | 'evento' | 'cliente' | 'negociacao' | 'pessoa' | 'despesa_modelo';

export const TIPOS_LIXEIRA: readonly TipoLixeira[] = ['lancamento', 'evento', 'cliente', 'negociacao', 'pessoa', 'despesa_modelo'];

export const NOMES_TIPO_LIXEIRA: Record<TipoLixeira, string> = {
  lancamento: 'Lançamento',
  evento: 'Show',
  cliente: 'Cliente',
  negociacao: 'Negociação',
  pessoa: 'Pessoa',
  despesa_modelo: 'Despesa recorrente',
};

const TABELAS = {
  lancamento,
  evento,
  cliente,
  negociacao,
  pessoa,
  despesa_modelo: despesaModelo,
} as const;

type TabelaLixeira = (typeof TABELAS)[TipoLixeira];

/** Quem pode apagar e restaurar cada tipo: quem edita o módulo dele. */
export function podeEditarNaLixeira(a: Acesso, tipo: TipoLixeira): boolean {
  if (!a.ativo) return false;
  switch (tipo) {
    case 'lancamento':
    case 'despesa_modelo':
      return tem(a, 'financeiro', 'editar');
    case 'evento':
      return tem(a, 'eventos', 'editar');
    case 'cliente':
    case 'negociacao':
      return tem(a, 'crm', 'editar');
    case 'pessoa':
      // Dados pessoais (LGPD): só o administrador apaga, restaura ou vê na lixeira.
      return ehAdministrador(a);
  }
}

function exigirTipo(a: Acesso, tipo: TipoLixeira): void {
  if (!podeEditarNaLixeira(a, tipo)) throw new AcessoNegado();
}

/** Mesma visibilidade das telas: carteira no CRM; no show, quem vê todos, o vendedor ou quem está na equipe. */
function filtroVisivel(a: Acesso, tipo: TipoLixeira): SQL | undefined {
  if (ehAdministrador(a)) return undefined;
  if (tipo === 'cliente') return eq(cliente.carteiraVendedorId, a.usuarioId);
  if (tipo === 'negociacao') {
    return sql`exists (select 1 from ${cliente} where ${cliente.id} = ${negociacao.clienteId} and ${cliente.carteiraVendedorId} = ${a.usuarioId})`;
  }
  if (tipo === 'evento' && !tem(a, 'financeiro', 'ver')) {
    return or(
      eq(evento.vendedorId, a.usuarioId),
      sql`exists (select 1 from ${eventoEquipe} where ${eventoEquipe.eventoId} = ${evento.id} and ${eventoEquipe.usuarioId} = ${a.usuarioId})`,
    );
  }
  return undefined;
}

const NAO_ENCONTRADO: Record<TipoLixeira, string> = {
  lancamento: 'Lançamento não encontrado.',
  evento: 'Show não encontrado.',
  cliente: 'Cliente não encontrado.',
  negociacao: 'Negociação não encontrada.',
  pessoa: 'Pessoa não encontrada.',
  despesa_modelo: 'Despesa recorrente não encontrada.',
};

async function marcar(tx: Db, t: TabelaLixeira, ids: string[], a: Acesso, lote: string, agora: Date): Promise<void> {
  if (!ids.length) return;
  await tx
    .update(t as typeof lancamento)
    .set({ apagadoEm: agora, apagadoPor: a.usuarioId, loteLixeira: lote })
    .where(and(inArray((t as typeof lancamento).id, ids), isNull((t as typeof lancamento).apagadoEm)));
}

/** Lançamentos vivos e os ajustes (juros, multa, desconto) vivos deles. */
async function comAjustes(tx: Db, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const ajustes = await tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(inArray(lancamento.ajusteDeId, ids), isNull(lancamento.apagadoEm)));
  return [...new Set([...ids, ...ajustes.map((x) => x.id)])];
}

/**
 * As mesmas travas de fatura do cancelamento: compra de fatura já paga não sai sem antes cancelar
 * o pagamento; o pagamento da fatura se cancela (as compras voltam a previsto), não se apaga.
 * Vale para o item apagado e para todo lançamento que iria junto no lote.
 */
async function conferirFaturas(tx: Db, ids: string[], raiz: string | null): Promise<void> {
  if (!ids.length) return;
  const ls = await tx
    .select({ id: lancamento.id, tipo: lancamento.tipo, faturaId: lancamento.faturaId, descricao: lancamento.descricao })
    .from(lancamento)
    .where(and(inArray(lancamento.id, ids), ne(lancamento.status, 'cancelado')));
  for (const l of ls) {
    const proprio = l.id === raiz;
    if (l.tipo === 'pagamento_fatura') {
      throw new Error(
        proprio
          ? 'Cancele o pagamento da fatura em vez de apagá-lo.'
          : `O lançamento "${l.descricao}", que iria junto, é pagamento de fatura. Cancele o pagamento da fatura em vez de apagá-lo.`,
      );
    }
    if (l.faturaId) {
      const [pago] = await tx
        .select({ id: lancamento.id })
        .from(lancamento)
        .where(
          and(eq(lancamento.faturaPagaId, l.faturaId), ne(lancamento.status, 'cancelado'), isNull(lancamento.apagadoEm)),
        )
        .limit(1);
      if (pago) {
        throw new Error(
          proprio
            ? 'Esta compra está numa fatura já paga. Cancele o pagamento da fatura antes.'
            : `A compra "${l.descricao}", que iria junto, está numa fatura já paga. Cancele o pagamento da fatura antes.`,
        );
      }
    }
  }
}

/**
 * Apaga (manda para a lixeira) um item e o que está ligado a ele, no mesmo lote:
 * show → lançamentos dele (cachê, comissão, custos; também os de antes do controle);
 * cliente → negociações; despesa recorrente → lançamentos previstos.
 */
export async function apagar(db: Db, a: Acesso, tipo: TipoLixeira, id: string): Promise<{ lote: string }> {
  exigirTipo(a, tipo);
  const t = TABELAS[tipo] as typeof lancamento;
  return executarComo(db, a.usuarioId, async (tx) => {
    const [linha] = await tx
      .select({ id: t.id })
      .from(t)
      .where(and(eq(t.id, id), isNull(t.apagadoEm), filtroVisivel(a, tipo)));
    if (!linha) throw new Error(NAO_ENCONTRADO[tipo]);
    const lote = id;
    const agora = new Date();
    let lancamentos: string[] = [];
    let negociacoes: string[] = [];

    if (tipo === 'lancamento') {
      const [l] = await tx.select().from(lancamento).where(eq(lancamento.id, id));
      if (l!.origemEvento) throw new Error('Este lançamento é do show. Para tirá-lo, mude ou apague o show.');
      if (l!.repasseId) throw new Error('Este lançamento está num recebimento de quarta. Cancele o recebimento antes de apagar.');
      const [conciliado] = await tx
        .select({ id: transacaoBancaria.id })
        .from(transacaoBancaria)
        .where(eq(transacaoBancaria.lancamentoId, id));
      if (conciliado) throw new Error('Este lançamento está conciliado com o extrato. Desfaça a conciliação antes de apagar.');
      lancamentos = (await comAjustes(tx, [id])).filter((x) => x !== id);
    }

    if (tipo === 'evento') {
      const ligados = await tx
        .select()
        .from(lancamento)
        .where(and(eq(lancamento.eventoId, id), isNull(lancamento.apagadoEm)));
      // Igual ao cancelamento: o que já foi recebido de verdade trava o show.
      const pagoDeVerdade = ligados.filter((l) => l.status === 'pago' && !l.antesDoControle);
      if (pagoDeVerdade.some((l) => l.origemEvento)) {
        throw new Error('Este show já tem recebimento registrado. Cancele o recebimento antes de apagar.');
      }
      if (pagoDeVerdade.length) {
        throw new Error('Este show tem custo já pago ligado a ele. Tire o show desse lançamento ou apague o lançamento antes.');
      }
      if (ligados.some((l) => l.repasseId)) {
        throw new Error('Este show já tem recebimento registrado. Cancele o recebimento antes de apagar.');
      }
      // Gasto dividido entre shows: as partes precisam continuar somando o valor do gasto.
      const [dividido] = await tx
        .select({ descricao: lancamento.descricao })
        .from(lancamentoRateio)
        .innerJoin(lancamento, eq(lancamento.id, lancamentoRateio.lancamentoId))
        .where(and(eq(lancamentoRateio.eventoId, id), isNull(lancamento.apagadoEm), ne(lancamento.status, 'cancelado')))
        .limit(1);
      if (dividido) throw new Error(`Este show está na divisão de "${dividido.descricao}". Tire o show da divisão antes de apagar.`);
      lancamentos = await comAjustes(
        tx,
        ligados.map((l) => l.id),
      );
    }

    if (tipo === 'cliente') {
      const [show] = await tx
        .select({ id: evento.id })
        .from(evento)
        .where(and(eq(evento.clienteId, id), isNull(evento.apagadoEm)))
        .limit(1);
      if (show) throw new Error('Este cliente tem shows na agenda. Apague ou mude os shows antes.');
      negociacoes = (
        await tx
          .select({ id: negociacao.id })
          .from(negociacao)
          .where(and(eq(negociacao.clienteId, id), isNull(negociacao.apagadoEm)))
      ).map((n) => n.id);
    }

    if (tipo === 'despesa_modelo') {
      const previstos = await tx
        .select({ id: lancamento.id })
        .from(lancamento)
        .where(and(eq(lancamento.despesaModeloId, id), eq(lancamento.status, 'previsto'), isNull(lancamento.apagadoEm)));
      lancamentos = await comAjustes(
        tx,
        previstos.map((l) => l.id),
      );
    }

    if (tipo === 'pessoa') {
      const [p] = await tx.select({ usuarioId: pessoa.usuarioId }).from(pessoa).where(eq(pessoa.id, id));
      if (p!.usuarioId) throw new Error('Esta pessoa tem acesso ao sistema. Não dá para apagar.');
      // Como o cliente com shows: quem está na equipe de um show que ainda vai acontecer fica.
      const [show] = await tx
        .select({ id: evento.id })
        .from(eventoEquipe)
        .innerJoin(evento, eq(evento.id, eventoEquipe.eventoId))
        .where(
          and(
            eq(eventoEquipe.pessoaId, id),
            isNull(evento.apagadoEm),
            ne(evento.status, 'cinza'),
            sql`${evento.data} >= (now() at time zone 'America/Sao_Paulo')::date`,
          ),
        )
        .limit(1);
      if (show) throw new Error('Esta pessoa está na equipe de um show que ainda vai acontecer. Tire ela da equipe antes.');
    }

    await conferirFaturas(tx, tipo === 'lancamento' ? [id, ...lancamentos] : lancamentos, tipo === 'lancamento' ? id : null);

    await marcar(tx, t, [id], a, lote, agora);
    await marcar(tx, lancamento, lancamentos, a, lote, agora);
    await marcar(tx, negociacao, negociacoes, a, lote, agora);
    return { lote };
  });
}

interface Raiz {
  tipo: TipoLixeira;
  apagadoEm: Date;
}

/** O item que abriu o lote (o lote é o id dele). */
async function raizDoLote(db: Db, lote: string): Promise<Raiz | null> {
  for (const tipo of TIPOS_LIXEIRA) {
    const t = TABELAS[tipo] as typeof lancamento;
    const [r] = await db
      .select({ apagadoEm: t.apagadoEm })
      .from(t)
      .where(and(eq(t.id, lote), eq(t.loteLixeira, lote)));
    if (r?.apagadoEm) return { tipo, apagadoEm: r.apagadoEm };
  }
  return null;
}

async function exigirLote(db: Db, a: Acesso, lote: string): Promise<Raiz> {
  const raiz = await raizDoLote(db, lote);
  if (!raiz) throw new Error('Este item não está mais na lixeira.');
  exigirTipo(a, raiz.tipo);
  const t = TABELAS[raiz.tipo] as typeof lancamento;
  const [visivel] = await db
    .select({ id: t.id })
    .from(t)
    .where(and(eq(t.id, lote), filtroVisivel(a, raiz.tipo)));
  if (!visivel) throw new Error('Este item não está mais na lixeira.');
  return raiz;
}

/** Um pai na lixeira em outro lote (ou como raiz deste lote, impossível) trava a restauração. */
const emOutroLote = (t: { apagadoEm: AnyPgColumn; loteLixeira: AnyPgColumn }, lote: string) =>
  and(isNotNull(t.apagadoEm), or(isNull(t.loteLixeira), ne(t.loteLixeira, lote)));

/**
 * Todo pai de uma linha do lote precisa estar vivo (ou voltar junto, no mesmo lote):
 * lançamento → show, cliente, despesa recorrente e parcela de origem (ajuste);
 * show → cliente; negociação → cliente.
 * O show fechado por uma negociação (negociacao.evento_id) não é pai dela: é o contrário
 * (a negociação gera o show), e tratá-lo como pai travaria show e cliente um no outro.
 */
async function conferirPais(db: Db, lote: string): Promise<void> {
  const doLote = <T extends { loteLixeira: AnyPgColumn }>(t: T) => eq(t.loteLixeira, lote);

  const clientes = [
    ...(await db
      .selectDistinct({ nome: cliente.nome })
      .from(evento)
      .innerJoin(cliente, eq(cliente.id, evento.clienteId))
      .where(and(doLote(evento), emOutroLote(cliente, lote)))),
    ...(await db
      .selectDistinct({ nome: cliente.nome })
      .from(negociacao)
      .innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
      .where(and(doLote(negociacao), emOutroLote(cliente, lote)))),
    ...(await db
      .selectDistinct({ nome: cliente.nome })
      .from(lancamento)
      .innerJoin(cliente, eq(cliente.id, lancamento.clienteId))
      .where(and(doLote(lancamento), emOutroLote(cliente, lote)))),
  ];
  if (clientes.length) throw new Error(`Restaure antes o cliente ${clientes[0]!.nome}.`);

  const [show] = await db
    .select({ nome: evento.nome, data: evento.data })
    .from(lancamento)
    .innerJoin(evento, eq(evento.id, lancamento.eventoId))
    .where(and(doLote(lancamento), emOutroLote(evento, lote)))
    .limit(1);
  if (show) throw new Error(`Restaure antes o show ${show.nome} (${dataBr(show.data)}).`);

  // Gasto dividido: o show de cada parte precisa estar vivo (as partes somam o valor do gasto).
  const [showDaParte] = await db
    .select({ nome: evento.nome, data: evento.data })
    .from(lancamento)
    .innerJoin(lancamentoRateio, eq(lancamentoRateio.lancamentoId, lancamento.id))
    .innerJoin(evento, eq(evento.id, lancamentoRateio.eventoId))
    .where(and(doLote(lancamento), ne(lancamento.status, 'cancelado'), emOutroLote(evento, lote)))
    .limit(1);
  if (showDaParte) throw new Error(`Restaure antes o show ${showDaParte.nome} (${dataBr(showDaParte.data)}).`);

  const [modelo] = await db
    .select({ descricao: despesaModelo.descricao })
    .from(lancamento)
    .innerJoin(despesaModelo, eq(despesaModelo.id, lancamento.despesaModeloId))
    .where(and(doLote(lancamento), emOutroLote(despesaModelo, lote)))
    .limit(1);
  if (modelo) throw new Error(`Restaure antes a despesa recorrente ${modelo.descricao}.`);

  const origem = alias(lancamento, 'origem');
  const [parcela] = await db
    .select({ descricao: origem.descricao })
    .from(lancamento)
    .innerJoin(origem, eq(origem.id, lancamento.ajusteDeId))
    .where(and(doLote(lancamento), emOutroLote(origem, lote)))
    .limit(1);
  if (parcela) throw new Error(`Restaure antes o lançamento ${parcela.descricao}.`);
}

/** A fatura pode ter sido paga enquanto a compra estava na lixeira: aí a compra não volta. */
async function conferirFaturasNaRestauracao(db: Db, lote: string): Promise<void> {
  const pagamento = alias(lancamento, 'pagamento');
  const [compra] = await db
    .select({ descricao: lancamento.descricao })
    .from(lancamento)
    .innerJoin(
      pagamento,
      and(eq(pagamento.faturaPagaId, lancamento.faturaId), ne(pagamento.status, 'cancelado'), isNull(pagamento.apagadoEm)),
    )
    .where(and(eq(lancamento.loteLixeira, lote), ne(lancamento.status, 'cancelado')))
    .limit(1);
  if (compra) {
    throw new Error(`A fatura da compra "${compra.descricao}" foi paga depois que ela foi apagada. Cancele o pagamento da fatura antes de restaurar.`);
  }
}

/** Devolve o lote inteiro (o item e o que foi junto com ele). */
export async function restaurar(db: Db, a: Acesso, lote: string): Promise<void> {
  const raiz = await exigirLote(db, a, lote);

  await conferirPais(db, lote);
  await conferirFaturasNaRestauracao(db, lote);

  try {
    await executarComo(db, a.usuarioId, async (tx) => {
      for (const tipo of TIPOS_LIXEIRA) {
        const t = TABELAS[tipo] as typeof lancamento;
        await tx.update(t).set({ apagadoEm: null, apagadoPor: null, loteLixeira: null }).where(eq(t.loteLixeira, lote));
      }
    });
  } catch (e) {
    const codigo = (e as { cause?: { code?: string }; code?: string }).cause?.code ?? (e as { code?: string }).code;
    if (codigo === '23505') {
      throw new Error('Não deu para restaurar: já existe outro igual ativo (por exemplo, o pagamento da mesma fatura). Cancele o outro antes.');
    }
    throw e;
  }
}

/**
 * Dias que faltam para o item sair da lixeira sozinho (0 = hoje é o último dia).
 * Mesma conta do expurgo: vence quando apagado_em é anterior à meia-noite (São Paulo) de `hoje − dias`.
 */
export function diasRestantesNaLixeira(apagadoEm: Date, hoje: string, dias: number): number {
  const diaApagado = apagadoEm.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const dia = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;
  return Math.max(0, dia(diaApagado) + dias - dia(hoje));
}

/** Quem pode abrir a Lixeira: quem edita ao menos um dos tipos. */
export function podeVerLixeira(a: Acesso): boolean {
  return TIPOS_LIXEIRA.some((t) => podeEditarNaLixeira(a, t));
}

export interface ItemLixeira {
  lote: string;
  tipo: TipoLixeira;
  rotulo: string;
  apagadoEm: Date;
  apagadoPor: string | null;
  apagadoPorNome: string | null;
  /** Quantos itens foram junto (lançamentos do show, negociações do cliente...). */
  itensLigados: number;
}

const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** O que está na lixeira, só dos tipos que a pessoa edita. Mais recente primeiro. */
export async function listarLixeira(db: Db, a: Acesso): Promise<ItemLixeira[]> {
  const tipos = TIPOS_LIXEIRA.filter((t) => podeEditarNaLixeira(a, t));
  if (!tipos.length) throw new AcessoNegado();
  const itens: ItemLixeira[] = [];
  for (const tipo of tipos) {
    const t = TABELAS[tipo] as typeof lancamento;
    const rotulo: SQL<string> =
      tipo === 'evento'
        ? sql<string>`${evento.nome} || '|' || ${evento.data}::text`
        : tipo === 'cliente'
          ? sql<string>`${cliente.nome}`
          : tipo === 'negociacao'
            ? sql<string>`${negociacao.titulo}`
            : tipo === 'pessoa'
              ? sql<string>`${pessoa.nomeCompleto}`
              : sql<string>`${(t as typeof lancamento).descricao}`;
    const linhas = await db
      .select({ id: t.id, rotulo, apagadoEm: t.apagadoEm, apagadoPor: t.apagadoPor, nome: usuario.nome })
      .from(t)
      .leftJoin(usuario, eq(usuario.id, t.apagadoPor))
      .where(and(isNotNull(t.apagadoEm), eq(t.loteLixeira, t.id), filtroVisivel(a, tipo)));
    for (const l of linhas) {
      const texto =
        tipo === 'evento' ? (([nome, data]) => `${nome} (${dataBr(data!)})`)(String(l.rotulo).split('|')) : String(l.rotulo);
      itens.push({
        lote: l.id,
        tipo,
        rotulo: texto,
        apagadoEm: l.apagadoEm!,
        apagadoPor: l.apagadoPor,
        apagadoPorNome: l.nome,
        itensLigados: 0,
      });
    }
  }
  if (itens.length) {
    const lotes = itens.map((i) => i.lote);
    const contagem = new Map<string, number>();
    for (const tipo of TIPOS_LIXEIRA) {
      const t = TABELAS[tipo] as typeof lancamento;
      const r = await db
        .select({ lote: t.loteLixeira, n: sql<number>`count(*)`.mapWith(Number) })
        .from(t)
        .where(and(inArray(t.loteLixeira, lotes), ne(t.id, t.loteLixeira)))
        .groupBy(t.loteLixeira);
      for (const x of r) contagem.set(x.lote!, (contagem.get(x.lote!) ?? 0) + x.n);
    }
    for (const i of itens) i.itensLigados = contagem.get(i.lote) ?? 0;
  }
  return itens.sort((x, y) => y.apagadoEm.getTime() - x.apagadoEm.getTime());
}

// ---------------------------------------------------------------------------
// Expurgo: exclusão física, em ordem de dependência, numa só transação.
// ---------------------------------------------------------------------------

export interface ArquivoParaRemover {
  bucket: 'comprovantes' | 'producao' | 'contratos';
  caminho: string;
}

async function ids(tx: Db, t: TabelaLixeira, lote: string): Promise<string[]> {
  const tt = t as typeof lancamento;
  return (await tx.select({ id: tt.id }).from(tt).where(eq(tt.loteLixeira, lote))).map((x) => x.id);
}

const apagarOnde = (tx: Db, t: PgTable, onde: SQL | undefined) => tx.delete(t).where(onde);

/** Apaga de verdade um lote. Roda dentro da transação com app.expurgo ligado. */
async function expurgarLote(tx: Db, lote: string): Promise<ArquivoParaRemover[]> {
  const arquivos: ArquivoParaRemover[] = [];
  let L = await ids(tx, lancamento, lote);
  const E = await ids(tx, evento, lote);
  const C = await ids(tx, cliente, lote);
  let N = await ids(tx, negociacao, lote);
  const M = await ids(tx, despesaModelo, lote);
  const P = await ids(tx, pessoa, lote);

  // O que depende do que sai e também está na lixeira (em outro lote) sai junto. Nada vivo é apagado:
  // apagar e restaurar garantem que nenhum lançamento, ajuste ou negociação vivo aponte para o que está na lixeira.
  const naLixeira = <T extends { apagadoEm: AnyPgColumn }>(t: T) => isNotNull(t.apagadoEm);
  if (E.length) L = [...new Set([...L, ...(await tx.select({ id: lancamento.id }).from(lancamento).where(and(inArray(lancamento.eventoId, E), naLixeira(lancamento)))).map((x) => x.id)])];
  if (L.length) L = [...new Set([...L, ...(await tx.select({ id: lancamento.id }).from(lancamento).where(and(inArray(lancamento.ajusteDeId, L), naLixeira(lancamento)))).map((x) => x.id)])];
  if (C.length) N = [...new Set([...N, ...(await tx.select({ id: negociacao.id }).from(negociacao).where(and(inArray(negociacao.clienteId, C), naLixeira(negociacao)))).map((x) => x.id)])];

  // Lançamentos
  if (L.length) {
    // A equipe do show que apontava para a despesa fica, sem a ligação (o valor volta a ficar pendente).
    await tx.update(eventoEquipe).set({ lancamentoId: null }).where(inArray(eventoEquipe.lancamentoId, L));
    await apagarOnde(tx, lancamentoEtiqueta, inArray(lancamentoEtiqueta.lancamentoId, L));
    await apagarOnde(tx, lancamentoDivisao, inArray(lancamentoDivisao.lancamentoId, L));
    await apagarOnde(tx, lancamentoRateio, inArray(lancamentoRateio.lancamentoId, L));
    for (const x of await tx.select({ caminho: anexo.caminho }).from(anexo).where(inArray(anexo.lancamentoId, L))) {
      arquivos.push({ bucket: 'comprovantes', caminho: x.caminho });
    }
    await apagarOnde(tx, anexo, inArray(anexo.lancamentoId, L));
    await tx.update(transacaoBancaria).set({ lancamentoId: null, classe: 'pendente' }).where(inArray(transacaoBancaria.lancamentoId, L));
    await apagarOnde(tx, lancamento, and(inArray(lancamento.id, L), isNotNull(lancamento.ajusteDeId)));
    await apagarOnde(tx, lancamento, inArray(lancamento.id, L));
  }

  // Shows
  if (E.length) {
    // Só gasto cancelado (ou na lixeira) pode ter parte num show apagado: apagar e restaurar travam o resto.
    // A parte sai; o gasto continua, com as partes dos outros shows.
    await apagarOnde(tx, lancamentoRateio, inArray(lancamentoRateio.eventoId, E));
    await apagarOnde(tx, eventoEquipe, inArray(eventoEquipe.eventoId, E));
    await apagarOnde(tx, deslocamento, inArray(deslocamento.eventoId, E));
    await apagarOnde(tx, eventoParcela, inArray(eventoParcela.eventoId, E));
    await apagarOnde(tx, comissaoVenda, inArray(comissaoVenda.eventoId, E));
    await apagarOnde(tx, posVenda, inArray(posVenda.eventoId, E));
    for (const x of await tx.select({ caminho: contrato.caminho }).from(contrato).where(inArray(contrato.eventoId, E))) {
      arquivos.push({ bucket: 'contratos', caminho: x.caminho });
    }
    await apagarOnde(tx, contrato, inArray(contrato.eventoId, E));
    const fichas = (await tx.select({ id: ficha.id }).from(ficha).where(inArray(ficha.eventoId, E))).map((x) => x.id);
    if (fichas.length) {
      for (const x of await tx.select({ caminho: fichaDocumento.caminho }).from(fichaDocumento).where(inArray(fichaDocumento.fichaId, fichas))) {
        arquivos.push({ bucket: 'producao', caminho: x.caminho });
      }
      await apagarOnde(tx, fichaDocumento, inArray(fichaDocumento.fichaId, fichas));
      const secoes = (await tx.select({ id: fichaSecao.id }).from(fichaSecao).where(inArray(fichaSecao.fichaId, fichas))).map((x) => x.id);
      if (secoes.length) {
        for (const x of await tx.select({ caminho: fichaAnexo.caminho }).from(fichaAnexo).where(inArray(fichaAnexo.secaoId, secoes))) {
          arquivos.push({ bucket: 'producao', caminho: x.caminho });
        }
        await apagarOnde(tx, fichaAnexo, inArray(fichaAnexo.secaoId, secoes));
        await apagarOnde(tx, fichaChecklist, inArray(fichaChecklist.secaoId, secoes));
        await apagarOnde(tx, fichaContato, inArray(fichaContato.secaoId, secoes));
        await apagarOnde(tx, fichaCampo, inArray(fichaCampo.secaoId, secoes));
        await apagarOnde(tx, fichaSecao, inArray(fichaSecao.id, secoes));
      }
      await apagarOnde(tx, ficha, inArray(ficha.id, fichas));
    }
    // A negociação que fechou o show fica (sem o show).
    await tx.update(negociacao).set({ eventoId: null }).where(inArray(negociacao.eventoId, E));
    await apagarOnde(tx, evento, inArray(evento.id, E));
  }

  // Negociações
  if (N.length) {
    await apagarOnde(tx, negociacaoHistorico, inArray(negociacaoHistorico.negociacaoId, N));
    await apagarOnde(tx, hold, inArray(hold.negociacaoId, N));
    await tx.update(contrato).set({ negociacaoId: null }).where(inArray(contrato.negociacaoId, N));
    await apagarOnde(tx, negociacao, inArray(negociacao.id, N));
  }

  // Clientes: o que é histórico (shows, lançamentos, contratos, simulações) fica, sem o cadastro.
  if (C.length) {
    await apagarOnde(tx, clienteContato, inArray(clienteContato.clienteId, C));
    await apagarOnde(tx, clienteEtiqueta, inArray(clienteEtiqueta.clienteId, C));
    await apagarOnde(tx, transferenciaCarteira, inArray(transferenciaCarteira.clienteId, C));
    await tx.update(simulacao).set({ clienteId: null }).where(inArray(simulacao.clienteId, C));
    await tx.update(lancamento).set({ clienteId: null }).where(inArray(lancamento.clienteId, C));
    await tx.update(contrato).set({ clienteId: null }).where(inArray(contrato.clienteId, C));
    await tx.update(posVenda).set({ clienteId: null }).where(inArray(posVenda.clienteId, C));
    // Só shows na lixeira (de outro lote) podem apontar para o cliente: restaurar um show exige o cliente vivo.
    const shows = await tx
      .select({ id: evento.id, contratante: evento.contratante, nome: cliente.nome, apagadoEm: evento.apagadoEm })
      .from(evento)
      .innerJoin(cliente, eq(cliente.id, evento.clienteId))
      .where(inArray(evento.clienteId, C));
    for (const s of shows) {
      await tx
        .update(evento)
        .set(s.apagadoEm ? { clienteId: null, contratante: s.contratante ?? s.nome } : { clienteId: null })
        .where(eq(evento.id, s.id));
    }
    await apagarOnde(tx, cliente, inArray(cliente.id, C));
  }

  // Despesas recorrentes: os lançamentos pagos ficam, sem o modelo.
  if (M.length) {
    await tx.update(lancamento).set({ despesaModeloId: null }).where(inArray(lancamento.despesaModeloId, M));
    await apagarOnde(tx, despesaModelo, inArray(despesaModelo.id, M));
  }

  // Pessoas (LGPD): os dados saem de verdade; a foto volta para o chamador remover do armazenamento.
  if (P.length) {
    for (const x of await tx.select({ caminho: pessoa.fotoCaminho }).from(pessoa).where(inArray(pessoa.id, P))) {
      if (x.caminho) arquivos.push({ bucket: 'producao', caminho: x.caminho });
    }
    // Equipe de show já feito: fica com o nome (como nome livre), sem a ficha.
    await tx
      .update(eventoEquipe)
      .set({
        nome: sql`(select coalesce(${pessoa.nomeArtistico}, ${pessoa.nomeCompleto}) from ${pessoa} where ${pessoa.id} = ${eventoEquipe.pessoaId})`,
        pessoaId: null,
      })
      .where(inArray(eventoEquipe.pessoaId, P));
    await apagarOnde(tx, pessoa, inArray(pessoa.id, P));
  }
  return arquivos;
}

async function expurgarNaTransacao(db: Db, usuarioId: string | null, lotes: string[]): Promise<ArquivoParaRemover[]> {
  return db.transaction(async (t) => {
    const tx = t as unknown as Db;
    if (usuarioId) await tx.execute(sql`select set_config('app.usuario_id', ${usuarioId}, true)`);
    await tx.execute(sql`select set_config('app.expurgo', 'on', true)`);
    const arquivos: ArquivoParaRemover[] = [];
    for (const lote of lotes) arquivos.push(...(await expurgarLote(tx, lote)));
    return arquivos;
  });
}

/**
 * Apaga para sempre um lote da lixeira. Só o administrador.
 * Devolve os arquivos (comprovantes, contratos, fotos) para o servidor web remover do armazenamento.
 */
export async function expurgar(db: Db, a: Acesso, lote: string): Promise<{ arquivos: ArquivoParaRemover[] }> {
  exigirAdministrador(a);
  if (!(await raizDoLote(db, lote))) throw new Error('Este item não está mais na lixeira.');
  return { arquivos: await expurgarNaTransacao(db, a.usuarioId, [lote]) };
}

/**
 * Rotina: apaga para sempre os lotes que estão na lixeira há mais de `dias` dias (Configuração: lixeira_dias).
 * Vence quando apagado_em é anterior à meia-noite (São Paulo) de `hoje − dias`.
 */
export async function expurgarVencidos(
  db: Db,
  hoje: string,
  dias: number,
): Promise<{ lotes: number; arquivos: ArquivoParaRemover[] }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hoje)) throw new Error('Data inválida. Use AAAA-MM-DD.');
  if (!Number.isInteger(dias) || dias < 1) throw new Error('O prazo da lixeira precisa ser de pelo menos 1 dia.');
  const limite = sql`((${hoje}::date - ${dias}::int)::timestamp at time zone 'America/Sao_Paulo')`;
  const vencidos = new Set<string>();
  for (const tipo of TIPOS_LIXEIRA) {
    const t = TABELAS[tipo] as typeof lancamento;
    const r = await db
      .select({ lote: t.loteLixeira })
      .from(t)
      .where(and(eq(t.loteLixeira, t.id), sql`${t.apagadoEm} < ${limite}`));
    for (const x of r) vencidos.add(x.lote!);
  }
  if (!vencidos.size) return { lotes: 0, arquivos: [] };
  const arquivos = await expurgarNaTransacao(db, null, [...vencidos]);
  return { lotes: vencidos.size, arquivos };
}
