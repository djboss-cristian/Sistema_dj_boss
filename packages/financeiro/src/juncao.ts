/**
 * Junção: o movimento do banco (ou do cartão) e o lançamento que já existe viram uma coisa só, sem duplicar.
 *
 * - Exato: mesmo valor, mesma conta ou cartão e data a no máximo 3 dias (pago: data do pagamento;
 *   cartão: data da compra; previsto: vencimento). Lançamentos do mesmo cupom contam como um, somados.
 * - Parecido: mesma janela de datas, valor diferente em até 5%.
 * - Pix de cachê: crédito na conta quita a receita prevista de mesmo valor com vencimento a até 10 dias.
 * - Só junta sozinho quando há exatamente um exato e nenhum outro candidato; o resto vira dúvida.
 * - Adiantamento de viagem: o débito da entrega, a devolução (crédito) e o complemento (débito) ligam ao adiantamento
 *   (mesma conta, valor exato, até 3 dias) quando só ele combina; esses movimentos não vão para a conciliação.
 * - Toda junção guarda o estado anterior (só os campos que ela muda) para desfazer com um toque.
 */
import { and, asc, desc, eq, getTableColumns, gte, inArray, isNull, lte, ne, sql, type SQL } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { adiantamento, caixa, cupom, juncao, lancamento, transacaoBancaria } from '@djboss/db/schema';
import { apagar, executarComo, exigir, type Acesso } from '@djboss/core';
import { caixasDoEscopo, escopoDoTipoCaixa, type Escopo } from './escopo';
import { somarDias } from './regras';

export interface Candidato {
  lancamentoIds: string[];
  descricao: string;
  valorCentavos: number;
  data: string;
  cupomId: string | null;
}

export interface Duvida {
  transacaoId: string;
  descricao: string;
  valorCentavos: number;
  data: string;
  candidatos: Candidato[];
}

type Transacao = typeof transacaoBancaria.$inferSelect;

const DIAS_EXATO = 3;
const DIAS_PIX_CACHE = 10;
/** Parecido: valor diferente em até 5% (em pontos-base). */
const TOLERANCIA_PB = 500;

/** Data que conta para comparar com o banco: compra (cartão), pagamento (pago) ou vencimento (previsto). */
const dataDoLancamento = sql`(case when ${lancamento.cartaoId} is not null then ${lancamento.dataCompra} when ${lancamento.status} = 'pago' then ${lancamento.dataPagamento} else ${lancamento.vencimento} end)`;

/**
 * Ainda sem movimento do banco ligado: nem direto, nem como parte de um grupo juntado, nem como parte
 * de um cupom juntado a um lançamento que o banco já ligou direto (criado a partir do movimento ou conciliado à mão).
 */
export const semMovimentoLigado = sql`not exists (select 1 from ${transacaoBancaria} where ${transacaoBancaria.lancamentoId} = ${lancamento.id})
  and not exists (select 1 from ${juncao} where ${juncao.desfeitaEm} is null and ${juncao.transacaoId} is not null and ${lancamento.id} = any(${juncao.lancamentoIds}))
  and not exists (select 1 from ${juncao} jc where jc.desfeita_em is null and jc.tipo = 'cupom' and ${lancamento.id} = any(jc.criados_ids)
    and exists (select 1 from ${transacaoBancaria} where ${transacaoBancaria.lancamentoId} = any(jc.lancamento_ids)))`;

export interface FiltroCandidatos {
  tipo: 'receita' | 'despesa';
  data: string;
  dias: number;
  /** Cartão: o id, 'qualquer' (cartão não identificado), 'nenhum' (movimento da conta) ou 'tanto_faz'. */
  cartao: string | 'qualquer' | 'nenhum' | 'tanto_faz';
  /** Conta conhecida do movimento: o lançamento precisa ser dela (o previsto ainda sem conta também serve). */
  contaId?: string | null;
  caixas?: string[];
  semMovimento?: boolean;
  somentePrevistos?: boolean;
  ignorarCupomId?: string;
  /** Só lançamentos que ainda não são de nenhum cupom. */
  semCupom?: boolean;
}

interface Linha {
  id: string;
  descricao: string;
  valorCentavos: number;
  data: string;
  cupomId: string | null;
}

function condicoesBase(f: FiltroCandidatos): (SQL | undefined)[] {
  return [
    eq(lancamento.tipo, f.tipo),
    ne(lancamento.status, 'cancelado'),
    f.somentePrevistos ? eq(lancamento.status, 'previsto') : undefined,
    vivo(lancamento),
    sql`${lancamento.valorCentavos} is not null`,
    isNull(lancamento.repasseId),
    f.cartao === 'nenhum'
      ? isNull(lancamento.cartaoId)
      : f.cartao === 'qualquer'
        ? sql`${lancamento.cartaoId} is not null`
        : f.cartao === 'tanto_faz'
          ? undefined
          : eq(lancamento.cartaoId, f.cartao),
    f.contaId ? sql`(${lancamento.contaId} = ${f.contaId} or (${lancamento.contaId} is null and ${lancamento.status} = 'previsto'))` : undefined,
    f.caixas ? (f.caixas.length ? inArray(lancamento.caixaId, f.caixas) : sql`false`) : undefined,
    f.semMovimento ? semMovimentoLigado : undefined,
    f.ignorarCupomId ? sql`${lancamento.cupomId} is distinct from ${f.ignorarCupomId}` : undefined,
    f.semCupom ? isNull(lancamento.cupomId) : undefined,
  ];
}

const colunas = {
  id: lancamento.id,
  descricao: lancamento.descricao,
  valorCentavos: sql<number>`${lancamento.valorCentavos}::bigint`.mapWith(Number),
  data: sql<string>`to_char(${dataDoLancamento}, 'YYYY-MM-DD')`,
  cupomId: lancamento.cupomId,
};

/** Lançamentos na janela de datas; os do mesmo cupom vêm completos, mesmo os de fora da janela. */
async function buscarLinhas(db: Db, f: FiltroCandidatos): Promise<Linha[]> {
  const base = condicoesBase(f);
  const ordem = [asc(lancamento.criadoEm), asc(lancamento.id)];
  const naJanela = await db
    .select(colunas)
    .from(lancamento)
    .where(and(...base, sql`${dataDoLancamento} between ${somarDias(f.data, -f.dias)}::date and ${somarDias(f.data, f.dias)}::date`))
    .orderBy(...ordem);
  const cupons = [...new Set(naJanela.map((l) => l.cupomId).filter((x): x is string => !!x))];
  if (!cupons.length) return naJanela;
  const doGrupo = await db
    .select(colunas)
    .from(lancamento)
    .where(and(...base, inArray(lancamento.cupomId, cupons)))
    .orderBy(...ordem);
  const ids = new Set(naJanela.map((l) => l.id));
  return [...naJanela, ...doGrupo.filter((l) => !ids.has(l.id))];
}

/** Agrupa pelo cupom (um candidato com a soma) e mantém a ordem de criação. */
function agrupar(linhas: Linha[]): Candidato[] {
  const grupos = new Map<string, Candidato>();
  for (const l of linhas) {
    const chave = l.cupomId ?? l.id;
    const g = grupos.get(chave);
    if (g) {
      g.lancamentoIds.push(l.id);
      g.valorCentavos += l.valorCentavos;
      if (l.data < g.data) g.data = l.data;
    } else {
      grupos.set(chave, { lancamentoIds: [l.id], descricao: l.descricao, valorCentavos: l.valorCentavos, data: l.data, cupomId: l.cupomId });
    }
  }
  return [...grupos.values()];
}

function separar(candidatos: Candidato[], valor: number): { exatos: Candidato[]; parecidos: Candidato[] } {
  const exatos = candidatos.filter((k) => k.valorCentavos === valor);
  const parecidos = candidatos.filter((k) => k.valorCentavos !== valor && Math.abs(k.valorCentavos - valor) * 10000 <= valor * TOLERANCIA_PB);
  return { exatos, parecidos };
}

/** Candidatos de um filtro qualquer (base para movimento, cupom e, depois, adiantamento). */
export async function buscarCandidatos(db: Db, valorCentavos: number, f: FiltroCandidatos): Promise<{ exatos: Candidato[]; parecidos: Candidato[] }> {
  return separar(agrupar(await buscarLinhas(db, f)), Math.abs(valorCentavos));
}

function unir(a: Candidato[], b: Candidato[]): Candidato[] {
  const vistos = new Set(a.map((k) => k.lancamentoIds[0]));
  return [...a, ...b.filter((k) => !vistos.has(k.lancamentoIds[0]))];
}

const ehDoCartao = (t: Transacao) => !!(t.cartaoId || t.finalCartao);

async function candidatosDoMovimento(db: Db, t: Transacao): Promise<{ exatos: Candidato[]; parecidos: Candidato[] }> {
  const valor = Math.abs(t.valorCentavos);
  const caixas = await caixasDoEscopo(db, t.escopo);
  if (ehDoCartao(t)) {
    if (t.valorCentavos > 0) return { exatos: [], parecidos: [] };
    return buscarCandidatos(db, valor, {
      tipo: 'despesa',
      data: t.data,
      dias: DIAS_EXATO,
      cartao: t.cartaoId ?? 'qualquer',
      caixas,
      semMovimento: true,
    });
  }
  const tipo = t.valorCentavos > 0 ? 'receita' : 'despesa';
  const r = await buscarCandidatos(db, valor, {
    tipo,
    data: t.data,
    dias: DIAS_EXATO,
    cartao: 'nenhum',
    contaId: t.contaId,
    caixas,
    semMovimento: true,
  });
  if (tipo === 'receita') {
    // Pix de cachê: a receita prevista de mesmo valor com vencimento a até 10 dias.
    const pix = await buscarCandidatos(db, valor, {
      tipo: 'receita',
      data: t.data,
      dias: DIAS_PIX_CACHE,
      cartao: 'nenhum',
      contaId: t.contaId,
      caixas,
      semMovimento: true,
      somentePrevistos: true,
    });
    r.exatos = unir(r.exatos, pix.exatos);
    const exatos = new Set(r.exatos.map((k) => k.lancamentoIds[0]));
    r.parecidos = r.parecidos.filter((k) => !exatos.has(k.lancamentoIds[0]));
  }
  return r;
}

async function lerTransacao(db: Db, id: string): Promise<Transacao> {
  const [t] = await db.select().from(transacaoBancaria).where(eq(transacaoBancaria.id, id));
  if (!t) throw new Error('Movimento não encontrado.');
  return t;
}

const estaAberta = (t: Transacao) => t.classe === 'pendente' && !t.lancamentoId && !t.repasseId && !t.adiantamentoId;
const podeJuntarSozinho = (t: Transacao) => estaAberta(t) && !t.naoJuntar;

export async function candidatosParaTransacao(db: Db, transacaoId: string): Promise<{ exatos: Candidato[]; parecidos: Candidato[] }> {
  return candidatosDoMovimento(db, await lerTransacao(db, transacaoId));
}

/**
 * Candidatos para um cupom: despesas que já existem (vindas da fatura ou do banco), mesmo já ligadas ao movimento.
 * Lançamento que já é de um cupom não entra: a confirmação não junta com ele.
 */
export async function candidatosParaCupom(
  db: Db,
  d: { valorCentavos: number; data: string; cartaoId: string | null; contaId: string | null; ignorarCupomId?: string },
): Promise<{ exatos: Candidato[]; parecidos: Candidato[] }> {
  return buscarCandidatos(db, d.valorCentavos, {
    tipo: 'despesa',
    data: d.data,
    dias: DIAS_EXATO,
    cartao: d.cartaoId ?? (d.contaId ? 'nenhum' : 'tanto_faz'),
    contaId: d.cartaoId ? null : d.contaId,
    ignorarCupomId: d.ignorarCupomId,
    semCupom: true,
  });
}

/** Estado anterior: só os campos que a junção muda. */
export interface EstadoAnterior {
  lancamentos: { id: string; campos: Record<string, unknown> }[];
  transacao: { classe: Transacao['classe']; lancamentoId: string | null } | null;
  /** Cupom juntado com lançamento já ligado ao movimento: a junção do movimento que recebeu os lançamentos novos. */
  juncaoDoMovimentoId?: string | null;
}

type ResultadoJuncao = { id: string } | { falha: 'lancamento_ausente' | 'lancamento_ligado' | 'movimento_ligado' };

/**
 * Liga o movimento aos lançamentos e grava a junção. Trava os lançamentos e confere de novo, dentro
 * da transação, que nenhum deles já foi ligado a outro movimento (duas importações ao mesmo tempo).
 */
async function aplicarJuncao(
  tx: Db,
  t: Transacao,
  lancamentoIds: string[],
  o: { automatica: boolean; usuarioId: string | null },
): Promise<ResultadoJuncao> {
  const ls = await tx
    .select()
    .from(lancamento)
    .where(and(inArray(lancamento.id, lancamentoIds), vivo(lancamento), ne(lancamento.status, 'cancelado')))
    .orderBy(asc(lancamento.criadoEm), asc(lancamento.id))
    .for('update');
  if (ls.length !== new Set(lancamentoIds).size) return { falha: 'lancamento_ausente' };
  // Consulta nova depois da trava: enxerga a junção que outra transação acabou de gravar.
  const [ligado] = await tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(inArray(lancamento.id, lancamentoIds), sql`not (${semMovimentoLigado})`))
    .limit(1);
  if (ligado) return { falha: 'lancamento_ligado' };
  const daConta = !ehDoCartao(t);
  const tipo = daConta && t.valorCentavos > 0 && ls.every((l) => l.tipo === 'receita' && l.status === 'previsto') ? 'pix_cache' : 'transacao';

  const ligada = await tx
    .update(transacaoBancaria)
    .set({ classe: 'conciliada', lancamentoId: ls[0]!.id })
    .where(and(eq(transacaoBancaria.id, t.id), isNull(transacaoBancaria.lancamentoId), isNull(transacaoBancaria.repasseId)))
    .returning({ id: transacaoBancaria.id });
  if (!ligada.length) return { falha: 'movimento_ligado' };

  const estado: EstadoAnterior = { lancamentos: [], transacao: { classe: t.classe, lancamentoId: t.lancamentoId } };
  for (const l of ls) {
    const campos: Record<string, unknown> = {};
    if (daConta && l.status === 'previsto' && !l.cartaoId && l.valorCentavos != null) {
      campos.status = l.status;
      campos.dataPagamento = l.dataPagamento;
      campos.contaId = l.contaId;
      await tx
        .update(lancamento)
        .set({
          status: 'pago',
          dataPagamento: t.data,
          contaId: t.contaId ?? l.contaId,
          atualizadoEm: new Date(),
          ...(o.usuarioId ? { atualizadoPor: o.usuarioId } : {}),
        })
        .where(eq(lancamento.id, l.id));
    }
    estado.lancamentos.push({ id: l.id, campos });
  }
  const [j] = await tx
    .insert(juncao)
    .values({
      tipo,
      transacaoId: t.id,
      lancamentoIds: ls.map((l) => l.id),
      estadoAnterior: estado,
      automatica: o.automatica,
      criadoPor: o.usuarioId,
    })
    .returning({ id: juncao.id });
  return { id: j!.id };
}

type Adiantamento = typeof adiantamento.$inferSelect;
type Papel = 'entrega' | 'devolucao' | 'complemento';

const diasEntre = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/** Quais papéis do adiantamento o movimento poderia ser (mesma conta, valor exato, até 3 dias). */
function papeisDoMovimento(ad: Adiantamento, t: Transacao): Papel[] {
  const valor = Math.abs(t.valorCentavos);
  if (!t.contaId || ehDoCartao(t)) return [];
  const papeis: Papel[] = [];
  const acertado = ad.acertadoEm != null && ad.acertoData != null && ad.acertoContaId === t.contaId && ad.acertoValorCentavos === valor && valor > 0;
  if (t.valorCentavos < 0) {
    if (ad.contaId === t.contaId && ad.valorCentavos === valor && diasEntre(ad.data, t.data) <= DIAS_EXATO) papeis.push('entrega');
    if (acertado && ad.acertoTipo === 'complemento' && diasEntre(ad.acertoData!, t.data) <= DIAS_EXATO) papeis.push('complemento');
  } else if (acertado && ad.acertoTipo === 'devolucao' && diasEntre(ad.acertoData!, t.data) <= DIAS_EXATO) {
    papeis.push('devolucao');
  }
  return papeis;
}

/** Papéis que o movimento pode assumir e que ainda não têm outro movimento ligado (a entrega tem prioridade num débito igual aos dois). */
async function papeisLivres(db: Db, ad: Adiantamento, t: Transacao): Promise<Papel[]> {
  const papeis = papeisDoMovimento(ad, t);
  if (!papeis.length) return [];
  const ligados = await db
    .select()
    .from(transacaoBancaria)
    .where(and(eq(transacaoBancaria.adiantamentoId, ad.id), ne(transacaoBancaria.id, t.id)))
    .orderBy(asc(transacaoBancaria.data), asc(transacaoBancaria.id));
  const ocupados = new Set<Papel>();
  for (const l of ligados) {
    const p = papeisDoMovimento(ad, l).filter((x) => !ocupados.has(x));
    if (p[0]) ocupados.add(p[0]);
  }
  return papeis.filter((p) => !ocupados.has(p));
}

/** Adiantamentos que casam com o movimento, um item por papel livre. */
async function candidatosDeAdiantamento(db: Db, t: Transacao): Promise<Adiantamento[]> {
  if (!t.contaId || ehDoCartao(t)) return [];
  const valor = Math.abs(t.valorCentavos);
  const de = somarDias(t.data, -DIAS_EXATO);
  const ate = somarDias(t.data, DIAS_EXATO);
  const linhas = await db
    .select()
    .from(adiantamento)
    .where(
      and(
        vivo(adiantamento),
        sql`((${adiantamento.contaId} = ${t.contaId} and ${adiantamento.valorCentavos} = ${valor} and ${adiantamento.data} between ${de}::date and ${ate}::date)
          or (${adiantamento.acertadoEm} is not null and ${adiantamento.acertoContaId} = ${t.contaId} and ${adiantamento.acertoValorCentavos} = ${valor} and ${adiantamento.acertoData} between ${de}::date and ${ate}::date))`,
      ),
    )
    .orderBy(asc(adiantamento.criadoEm), asc(adiantamento.id));
  const r: Adiantamento[] = [];
  for (const ad of linhas) for (const _ of await papeisLivres(db, ad, t)) r.push(ad);
  return r;
}

/** Liga o movimento ao adiantamento (travado) se o papel continua livre. Devolve se ligou. */
async function ligarAoAdiantamento(tx: Db, t: Transacao, adiantamentoId: string): Promise<boolean> {
  const [ad] = await tx.select().from(adiantamento).where(and(eq(adiantamento.id, adiantamentoId), vivo(adiantamento))).for('update');
  if (!ad) return false;
  if (!(await papeisLivres(tx, ad, t)).length) return false;
  const ligada = await tx
    .update(transacaoBancaria)
    .set({ classe: 'conciliada', adiantamentoId: ad.id })
    .where(
      and(
        eq(transacaoBancaria.id, t.id),
        eq(transacaoBancaria.classe, 'pendente'),
        isNull(transacaoBancaria.lancamentoId),
        isNull(transacaoBancaria.repasseId),
        isNull(transacaoBancaria.adiantamentoId),
      ),
    )
    .returning({ id: transacaoBancaria.id });
  return ligada.length > 0;
}

/**
 * Junção automática, chamada depois da importação (sem pessoa por trás: não confere acesso).
 * Só junta quando há exatamente um candidato exato e nenhum parecido. Nunca lança erro:
 * o movimento que não der para juntar fica em aberto (vira dúvida ou é conferido à mão).
 */
export async function juntarTransacoesSozinho(db: Db, transacaoIds: string[]): Promise<number> {
  if (!transacaoIds.length) return 0;
  const ts = await db.select().from(transacaoBancaria).where(inArray(transacaoBancaria.id, transacaoIds)).orderBy(asc(transacaoBancaria.data), asc(transacaoBancaria.id));
  let juntou = 0;
  for (const t of ts) {
    try {
      if (!podeJuntarSozinho(t)) continue;
      const doAdiantamento = await candidatosDeAdiantamento(db, t);
      const { exatos, parecidos } = await candidatosDoMovimento(db, t);
      if (doAdiantamento.length) {
        // Só liga quando o adiantamento é o único par possível; com mais de um par, o movimento fica em aberto.
        if (doAdiantamento.length === 1 && !exatos.length && !parecidos.length) {
          if (await db.transaction((tx) => ligarAoAdiantamento(tx as unknown as Db, t, doAdiantamento[0]!.id))) juntou++;
        }
        continue;
      }
      if (exatos.length !== 1 || parecidos.length) continue;
      const r = await db.transaction((tx) => aplicarJuncao(tx as unknown as Db, t, exatos[0]!.lancamentoIds, { automatica: true, usuarioId: null }));
      if ('id' in r) juntou++;
    } catch (e) {
      console.error('Junção automática: movimento ficou em aberto.', t.id, e);
    }
  }
  return juntou;
}

/** Junção feita à mão (resolver uma dúvida). Devolve o id da junção. */
export async function juntarTransacao(db: Db, a: Acesso, transacaoId: string, lancamentoIds: string[]): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  if (!lancamentoIds.length) throw new Error('Escolha o lançamento.');
  const t = await lerTransacao(db, transacaoId);
  if (t.lancamentoId || t.repasseId || t.adiantamentoId) throw new Error('Este movimento já foi juntado.');
  if (t.classe !== 'pendente') throw new Error('Este movimento não está pendente.');
  return executarComo(db, a.usuarioId, async (tx) => {
    // Saída só junta com despesa, entrada com receita; e o lançamento tem que ser do mesmo caixa (PJ ou PF) do movimento.
    const ls = await tx
      .select({ tipo: lancamento.tipo, caixaId: lancamento.caixaId })
      .from(lancamento)
      .where(inArray(lancamento.id, lancamentoIds));
    const tipo = t.valorCentavos < 0 ? 'despesa' : 'receita';
    if (ls.some((l) => l.tipo !== tipo)) {
      throw new Error(tipo === 'despesa' ? 'Este movimento é uma saída: escolha uma despesa.' : 'Este movimento é uma entrada: escolha uma receita.');
    }
    const caixas = new Set(await caixasDoEscopo(tx, t.escopo));
    if (ls.some((l) => !caixas.has(l.caixaId))) {
      throw new Error('Este lançamento é de outro caixa: escolha um do mesmo caixa do movimento (PJ ou PF).');
    }
    const r = await aplicarJuncao(tx, t, lancamentoIds, { automatica: false, usuarioId: a.usuarioId });
    if ('id' in r) return r.id;
    throw new Error(
      r.falha === 'lancamento_ausente'
        ? 'Lançamento não encontrado.'
        : r.falha === 'lancamento_ligado'
          ? 'Este lançamento já está ligado a outro movimento.'
          : 'Este movimento já foi juntado.',
    );
  });
}

/** "Não é nenhum destes": o movimento sai das dúvidas e não junta sozinho; segue em movimento sem lançamento. */
export async function naoEhNenhumDestes(db: Db, a: Acesso, transacaoId: string): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  const t = await lerTransacao(db, transacaoId);
  if (t.lancamentoId || t.repasseId || t.adiantamentoId) throw new Error('Este movimento já foi juntado.');
  if (t.classe !== 'pendente') throw new Error('Este movimento não está pendente.');
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(transacaoBancaria).set({ naoJuntar: true }).where(eq(transacaoBancaria.id, transacaoId));
  });
}

/** Movimentos em aberto com candidato, mas sem par certo: dois ou mais, ou valor diferente. */
export async function duvidas(db: Db, a: Acesso, o: { escopo: Escopo; de: string; ate: string }): Promise<Duvida[]> {
  exigir(a, 'financeiro', 'ver');
  const ts = await db
    .select()
    .from(transacaoBancaria)
    .where(
      and(
        eq(transacaoBancaria.escopo, o.escopo),
        eq(transacaoBancaria.classe, 'pendente'),
        isNull(transacaoBancaria.lancamentoId),
        isNull(transacaoBancaria.repasseId),
        isNull(transacaoBancaria.adiantamentoId),
        eq(transacaoBancaria.naoJuntar, false),
        gte(transacaoBancaria.data, o.de),
        lte(transacaoBancaria.data, o.ate),
      ),
    )
    .orderBy(desc(transacaoBancaria.data), asc(transacaoBancaria.descricao))
    .limit(500);
  const r: Duvida[] = [];
  for (const t of ts) {
    const { exatos, parecidos } = await candidatosDoMovimento(db, t);
    if (!exatos.length && !parecidos.length) continue;
    if (exatos.length === 1 && !parecidos.length) continue;
    r.push({ transacaoId: t.id, descricao: t.descricao, valorCentavos: t.valorCentavos, data: t.data, candidatos: [...exatos, ...parecidos] });
  }
  return r;
}

/** Junções ainda valendo desde a data (para conferir e desfazer). */
export async function juntadosRecentes(
  db: Db,
  a: Acesso,
  o: { escopo: Escopo; desde: string },
): Promise<{ juncaoId: string; tipo: string; descricao: string; valorCentavos: number; criadoEm: string; automatica: boolean }[]> {
  exigir(a, 'financeiro', 'ver');
  const js = await db
    .select({ j: juncao, t: transacaoBancaria })
    .from(juncao)
    .leftJoin(transacaoBancaria, eq(transacaoBancaria.id, juncao.transacaoId))
    .where(and(isNull(juncao.desfeitaEm), gte(juncao.criadoEm, new Date(`${o.desde}T00:00:00-03:00`))))
    .orderBy(desc(juncao.criadoEm))
    .limit(500);
  const ids = [...new Set(js.flatMap((x) => x.j.lancamentoIds))];
  const ls = ids.length
    ? await db
        .select({ id: lancamento.id, descricao: lancamento.descricao, valorCentavos: lancamento.valorCentavos, tipoCaixa: caixa.tipo })
        .from(lancamento)
        .innerJoin(caixa, eq(caixa.id, lancamento.caixaId))
        .where(inArray(lancamento.id, ids))
    : [];
  const porId = new Map(ls.map((l) => [l.id, l]));
  const r = [];
  for (const { j, t } of js) {
    const primeiro = porId.get(j.lancamentoIds[0]!);
    const escopo = t?.escopo ?? (primeiro ? escopoDoTipoCaixa(primeiro.tipoCaixa) : null);
    if (escopo !== o.escopo) continue;
    r.push({
      juncaoId: j.id,
      tipo: j.tipo,
      descricao: t?.descricao ?? primeiro?.descricao ?? '',
      valorCentavos: t ? Math.abs(t.valorCentavos) : j.lancamentoIds.reduce((s, id) => s + (porId.get(id)?.valorCentavos ?? 0), 0),
      criadoEm: j.criadoEm.toISOString(),
      automatica: j.automatica,
    });
  }
  return r;
}

const COLUNAS_LANCAMENTO = new Set(Object.keys(getTableColumns(lancamento)));

/**
 * Desfaz a junção: devolve campo a campo o que ela mudou (edições feitas depois ficam),
 * manda para a lixeira os lançamentos que ela criou e devolve o cupom para "Para confirmar" com "não juntar".
 */
export async function desfazerJuncao(db: Db, a: Acesso, juncaoId: string): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  await executarComo(db, a.usuarioId, async (tx) => {
    const [j] = await tx
      .update(juncao)
      .set({ desfeitaEm: new Date(), desfeitaPor: a.usuarioId })
      .where(and(eq(juncao.id, juncaoId), isNull(juncao.desfeitaEm)))
      .returning();
    if (!j) {
      const [existe] = await tx.select({ id: juncao.id }).from(juncao).where(eq(juncao.id, juncaoId));
      throw new Error(existe ? 'Essa junção já foi desfeita.' : 'Junção não encontrada.');
    }
    const estado = j.estadoAnterior as EstadoAnterior;

    if (j.transacaoId && estado.transacao) {
      await tx
        .update(transacaoBancaria)
        .set({ classe: estado.transacao.classe, lancamentoId: estado.transacao.lancamentoId })
        .where(eq(transacaoBancaria.id, j.transacaoId));
    }
    for (const l of estado.lancamentos ?? []) {
      const campos = Object.fromEntries(Object.entries(l.campos ?? {}).filter(([k]) => COLUNAS_LANCAMENTO.has(k)));
      if (!Object.keys(campos).length) continue;
      await tx
        .update(lancamento)
        .set({ ...(campos as Partial<typeof lancamento.$inferInsert>), atualizadoPor: a.usuarioId, atualizadoEm: new Date() })
        .where(eq(lancamento.id, l.id));
    }
    if (j.criadosIds.length) {
      const vivos = await tx
        .select({ id: lancamento.id })
        .from(lancamento)
        .where(and(inArray(lancamento.id, j.criadosIds), vivo(lancamento)));
      for (const { id } of vivos) await apagar(tx, a, 'lancamento', id);
    }
    if (estado.juncaoDoMovimentoId && j.criadosIds.length) {
      await retirarDaJuncaoDoMovimento(tx, estado.juncaoDoMovimentoId, j.criadosIds);
    }
    if (j.cupomId) {
      await tx.update(cupom).set({ situacao: 'para_confirmar', naoJuntar: true }).where(eq(cupom.id, j.cupomId));
    }
  });
}

/**
 * Cupom juntado com um lançamento que uma junção já ligou ao movimento: os lançamentos novos entram
 * nessa junção (não aparecem como pagos sem movimento nem juntam de novo) e herdam o estado anterior do
 * original (desfazer a junção do movimento devolve os novos também). Devolve o id da junção ou null.
 */
export async function incluirNaJuncaoDoMovimento(tx: Db, lancamentoId: string, novos: string[]): Promise<string | null> {
  if (!novos.length) return null;
  const [j] = await tx
    .select()
    .from(juncao)
    .where(and(isNull(juncao.desfeitaEm), sql`${juncao.transacaoId} is not null`, sql`${lancamentoId} = any(${juncao.lancamentoIds})`))
    .orderBy(desc(juncao.criadoEm))
    .limit(1)
    .for('update');
  if (!j) return null;
  const estado = j.estadoAnterior as EstadoAnterior;
  const doOriginal = estado.lancamentos?.find((l) => l.id === lancamentoId)?.campos ?? {};
  const novoEstado: EstadoAnterior = {
    ...estado,
    lancamentos: [...(estado.lancamentos ?? []), ...novos.map((id) => ({ id, campos: { ...doOriginal } }))],
  };
  await tx
    .update(juncao)
    .set({ lancamentoIds: [...j.lancamentoIds, ...novos], estadoAnterior: novoEstado })
    .where(eq(juncao.id, j.id));
  return j.id;
}

/** Desfazer a junção do cupom: tira os lançamentos novos da junção do movimento (ela segue valendo para o original). */
async function retirarDaJuncaoDoMovimento(tx: Db, juncaoId: string, ids: string[]): Promise<void> {
  const [j] = await tx.select().from(juncao).where(eq(juncao.id, juncaoId)).for('update');
  if (!j) return;
  const fora = new Set(ids);
  const estado = j.estadoAnterior as EstadoAnterior;
  await tx
    .update(juncao)
    .set({
      lancamentoIds: j.lancamentoIds.filter((id) => !fora.has(id)),
      estadoAnterior: { ...estado, lancamentos: (estado.lancamentos ?? []).filter((l) => !fora.has(l.id)) },
    })
    .where(eq(juncao.id, j.id));
}
