/**
 * Movimentos vindos dos bancos (Open Finance, APIs PJ ou arquivo OFX).
 * Entram numa área de conferência (transacao_bancaria) e só viram lançamento quando você confirma.
 *
 * Regras da fatura:
 * - Compra no cartão vira despesa no cartão (vai para a fatura certa pelo fechamento) e não mexe no caixa.
 * - Pagamento de fatura na conta nunca vira despesa (a despesa já são as compras).
 * - O mesmo movimento nunca entra duas vezes (provedor + identificador do banco).
 */
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { caixa, cartao, conta, lancamento, transacaoBancaria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { escopoDoTipoCaixa, tiposDoEscopo, type Escopo } from './escopo';
import { criarLancamento } from './lancamentos';
import { somarDias } from './regras';
import { juntarTransacao, juntarTransacoesSozinho } from './juncao';
import { escolherRegra, regraQueServe, regrasAtivas } from './regras-categoria';
import { PedidoInvalido } from './lote';

export type Provedor = 'pluggy' | 'sicredi_pj' | 'inter_pj' | 'ofx' | 'csv';
export type ClasseTransacao = 'pendente' | 'compra_cartao' | 'pagamento_fatura' | 'conciliada' | 'ignorada';

export interface TransacaoExterna {
  idExterno: string;
  data: string;
  descricao: string;
  /** Positivo entra, negativo sai (na fatura do cartão, compra vem negativa). */
  valorCentavos: number;
  ehCartao?: boolean;
  finalCartao?: string | null;
  parcelaNumero?: number | null;
  parcelaTotal?: number | null;
}

const PAGAMENTO_FATURA = /(pag(amento|to)?\.?\s*(de\s*)?fatura|pgto\.?\s*cart|fatura\s*cart|pagamento\s*cart[aã]o|pag\s*boleto\s*cart)/i;
/** Na fatura do cartão, o próprio pagamento aparece como crédito: não é compra. */
const CREDITO_NA_FATURA = /(pagamento\s*recebido|pagamento\s*efetuado|pgto\s*recebido|cr[eé]dito\s*de\s*pagamento|pagamento\s*-\s*obrigado)/i;

/** Classificação automática de um movimento (pura, testável). */
export function classificar(t: TransacaoExterna): { classe: ClasseTransacao; motivo: string | null } {
  if (t.ehCartao) {
    if (t.valorCentavos > 0 || CREDITO_NA_FATURA.test(t.descricao)) {
      return { classe: 'ignorada', motivo: 'Crédito na fatura (pagamento ou estorno): não é compra.' };
    }
    return { classe: 'compra_cartao', motivo: null };
  }
  if (t.valorCentavos < 0 && PAGAMENTO_FATURA.test(t.descricao)) {
    return { classe: 'pagamento_fatura', motivo: 'Pagamento de fatura: não entra como despesa (as compras já entraram).' };
  }
  return { classe: 'pendente', motivo: null };
}

/**
 * Guarda os movimentos na área de conferência. Repetidos (mesmo banco + mesmo identificador) são ignorados.
 * Compras de cartão são ligadas ao cartão pelos 4 últimos dígitos (ou pelo cartão informado).
 */
export async function importarTransacoes(
  db: Db,
  acesso: Acesso,
  o: {
    provedor: Provedor;
    escopo: Escopo;
    conexaoId?: string | null;
    contaId?: string | null;
    cartaoId?: string | null;
    transacoes: TransacaoExterna[];
  },
): Promise<{ novas: number; repetidas: number; cartoesNaoIdentificados: string[] }> {
  exigir(acesso, 'financeiro', 'editar');
  const cartoes = await db
    .select({ id: cartao.id, final: cartao.ultimosDigitos, tipo: caixa.tipo })
    .from(cartao)
    .innerJoin(caixa, eq(caixa.id, cartao.caixaId))
    .where(eq(cartao.ativo, true));
  const doEscopo = cartoes.filter((c) => escopoDoTipoCaixa(c.tipo) === o.escopo);
  const naoIdentificados = new Set<string>();

  const r = await executarComo(db, acesso.usuarioId, async (tx) => {
    const novas: string[] = [];
    for (const t of o.transacoes) {
      const { classe } = classificar(t);
      let cartaoId: string | null = null;
      if (t.ehCartao) {
        cartaoId = o.cartaoId ?? doEscopo.find((c) => t.finalCartao && c.final === t.finalCartao)?.id ?? null;
        if (!cartaoId && t.finalCartao) naoIdentificados.add(t.finalCartao);
      }
      const r = await tx
        .insert(transacaoBancaria)
        .values({
          conexaoId: o.conexaoId ?? null,
          provedor: o.provedor,
          idExterno: t.idExterno,
          escopo: o.escopo,
          contaId: t.ehCartao ? null : (o.contaId ?? null),
          cartaoId,
          finalCartao: t.finalCartao ?? null,
          data: t.data,
          descricao: t.descricao.slice(0, 300),
          valorCentavos: t.valorCentavos,
          parcelaNumero: t.parcelaNumero ?? null,
          parcelaTotal: t.parcelaTotal ?? null,
          classe: classe === 'compra_cartao' ? 'pendente' : classe,
          importadoPor: acesso.usuarioId,
        })
        .onConflictDoNothing()
        .returning({ id: transacaoBancaria.id });
      novas.push(...r.map((x) => x.id));
    }
    return novas;
  });
  // Junta sozinho com o lançamento que já existe quando o par é certo (o resto vira dúvida).
  // Os movimentos já foram gravados: uma falha na junção não pode desfazer a importação.
  try {
    await juntarTransacoesSozinho(db, r);
  } catch (e) {
    console.error('Junção automática falhou depois da importação.', e);
  }
  return { novas: r.length, repetidas: o.transacoes.length - r.length, cartoesNaoIdentificados: [...naoIdentificados] };
}

export interface TransacaoParaConferir {
  id: string;
  provedor: Provedor;
  data: string;
  descricao: string;
  valorCentavos: number;
  classe: ClasseTransacao;
  contaId: string | null;
  cartaoId: string | null;
  cartaoApelido: string | null;
  finalCartao: string | null;
  parcelaNumero: number | null;
  parcelaTotal: number | null;
  lancamentoId: string | null;
  /** Crédito ligado a um recebimento de quarta. */
  repasseId: string | null;
  /** Lançamento já existente que parece ser este movimento (mesmo valor, data próxima). */
  sugestao: { id: string; descricao: string; vencimento: string } | null;
  /** Categoria que uma regra ("Sempre usar esta categoria") escolhe para a descrição. */
  regra: { categoriaId: string; subcategoriaId: string | null } | null;
}

export async function listarTransacoes(
  db: Db,
  acesso: Acesso,
  o: {
    escopo: Escopo;
    classe?: ClasseTransacao | 'todas';
    de?: string;
    ate?: string;
    /** Só os ainda sem lançamento e sem recebimento ligados. */
    abertas?: boolean;
  },
): Promise<TransacaoParaConferir[]> {
  exigir(acesso, 'financeiro', 'ver');
  const linhas = await db
    .select({ t: transacaoBancaria, cartaoApelido: cartao.apelido })
    .from(transacaoBancaria)
    .leftJoin(cartao, eq(cartao.id, transacaoBancaria.cartaoId))
    .where(
      and(
        eq(transacaoBancaria.escopo, o.escopo),
        !o.classe || o.classe === 'todas' ? undefined : eq(transacaoBancaria.classe, o.classe),
        o.de ? gte(transacaoBancaria.data, o.de) : undefined,
        o.ate ? lte(transacaoBancaria.data, o.ate) : undefined,
        o.abertas ? and(isNull(transacaoBancaria.lancamentoId), isNull(transacaoBancaria.repasseId), isNull(transacaoBancaria.adiantamentoId)) : undefined,
      ),
    )
    .orderBy(desc(transacaoBancaria.data), asc(transacaoBancaria.descricao))
    .limit(500);

  // As regras vêm numa consulta só e são conferidas na memória (sem uma consulta por linha).
  const regras = await regrasAtivas(db, o.escopo);
  const r: TransacaoParaConferir[] = [];
  for (const { t, cartaoApelido } of linhas) {
    const sugestao = t.classe === 'pendente' ? await procurarCorrespondente(db, t) : null;
    const regra = t.classe === 'pendente' || t.classe === 'compra_cartao' ? escolherRegra(regras, t.descricao, tipoDoMovimento(t)) : null;
    r.push({
      id: t.id,
      provedor: t.provedor,
      data: t.data,
      descricao: t.descricao,
      valorCentavos: t.valorCentavos,
      classe: t.classe,
      contaId: t.contaId,
      cartaoId: t.cartaoId,
      cartaoApelido: cartaoApelido ?? null,
      finalCartao: t.finalCartao,
      parcelaNumero: t.parcelaNumero,
      parcelaTotal: t.parcelaTotal,
      lancamentoId: t.lancamentoId,
      repasseId: t.repasseId,
      sugestao,
      regra: regra ? { categoriaId: regra.categoriaId, subcategoriaId: regra.subcategoriaId } : null,
    });
  }
  return r;
}

type Transacao = typeof transacaoBancaria.$inferSelect;

/** Compra no cartão e saída são despesa; entrada é receita. */
function tipoDoMovimento(t: Transacao, cartaoId: string | null = t.cartaoId): 'receita' | 'despesa' {
  return cartaoId || t.valorCentavos < 0 ? 'despesa' : 'receita';
}

/** Lançamento já lançado à mão que corresponde ao movimento (para não duplicar). */
async function procurarCorrespondente(db: Db, t: Transacao) {
  const valor = Math.abs(t.valorCentavos);
  const jaLigados = sql`${lancamento.id} not in (select lancamento_id from transacao_bancaria where lancamento_id is not null)`;
  if (t.cartaoId) {
    const [l] = await db
      .select({ id: lancamento.id, descricao: lancamento.descricao, vencimento: lancamento.vencimento })
      .from(lancamento)
      .where(
        and(
          eq(lancamento.cartaoId, t.cartaoId),
          ne(lancamento.status, 'cancelado'),
          vivo(lancamento),
          sql`abs(${lancamento.valorCentavos} - ${valor}) <= 1`,
          t.parcelaNumero
            ? and(eq(lancamento.parcelaNumero, t.parcelaNumero), eq(lancamento.parcelaTotal, t.parcelaTotal ?? 0))
            : sql`${lancamento.dataCompra} between ${somarDias(t.data, -3)} and ${somarDias(t.data, 3)}`,
          jaLigados,
        ),
      )
      .limit(1);
    return l ?? null;
  }
  const tipo = t.valorCentavos > 0 ? 'receita' : 'despesa';
  const [l] = await db
    .select({ id: lancamento.id, descricao: lancamento.descricao, vencimento: lancamento.vencimento })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.tipo, tipo),
        isNull(lancamento.cartaoId),
        ne(lancamento.status, 'cancelado'),
        vivo(lancamento),
        eq(lancamento.valorCentavos, valor),
        sql`coalesce(${lancamento.dataPagamento}, ${lancamento.vencimento}) between ${somarDias(t.data, -5)} and ${somarDias(t.data, 5)}`,
        sql`${lancamento.caixaId} in (select id from caixa where tipo::text in (${sql.join(
          tiposDoEscopo(t.escopo).map((x) => sql`${x}`),
          sql`, `,
        )}))`,
        jaLigados,
      ),
    )
    .limit(1);
  return l ?? null;
}

async function obterTransacao(db: Db, id: string): Promise<Transacao> {
  const [t] = await db.select().from(transacaoBancaria).where(eq(transacaoBancaria.id, id));
  if (!t) throw new Error('Movimento não encontrado.');
  if (t.lancamentoId) throw new Error('Este movimento já foi lançado.');
  if (t.repasseId) throw new Error('Este movimento já está ligado a um recebimento de quarta.');
  return t;
}

/** Liga o movimento a um lançamento que já existe; se estava previsto, passa a pago na data do banco. */
export async function conciliarTransacao(db: Db, acesso: Acesso, transacaoId: string, lancamentoId: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const t = await obterTransacao(db, transacaoId);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [l] = await tx.select().from(lancamento).where(and(eq(lancamento.id, lancamentoId), vivo(lancamento)));
    if (!l) throw new Error('Lançamento não encontrado.');
    if (l.status === 'previsto' && !l.cartaoId && l.valorCentavos != null) {
      await tx
        .update(lancamento)
        .set({ status: 'pago', dataPagamento: t.data, atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() })
        .where(eq(lancamento.id, lancamentoId));
    }
    await tx.update(transacaoBancaria).set({ classe: 'conciliada', lancamentoId }).where(eq(transacaoBancaria.id, transacaoId));
  });
}

/**
 * Cria o lançamento a partir do movimento. Compra no cartão entra na fatura do cartão
 * (pelo fechamento) e não mexe no caixa; movimento da conta entra já pago na data do banco.
 */
export async function lancarTransacao(
  db: Db,
  acesso: Acesso,
  transacaoId: string,
  o: { categoriaId?: string; subcategoriaId?: string | null; cartaoId?: string | null; descricao?: string },
): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const t = await obterTransacao(db, transacaoId);
  // Sem categoria escolhida, vale a regra ("Sempre usar esta categoria"); sem regra, a pessoa precisa escolher.
  let categoriaId = o.categoriaId;
  let subcategoriaId = o.subcategoriaId ?? null;
  if (!categoriaId) {
    const regra = await regraQueServe(db, t.escopo, t.descricao, tipoDoMovimento(t, o.cartaoId ?? t.cartaoId));
    if (!regra) throw new PedidoInvalido('Escolha a categoria.');
    categoriaId = regra.categoriaId;
    subcategoriaId = regra.subcategoriaId;
  }
  if (t.classe === 'pagamento_fatura') throw new Error('Pagamento de fatura não vira despesa. Registre o pagamento na tela do cartão.');
  const cartaoId = o.cartaoId ?? t.cartaoId;
  const valor = Math.abs(t.valorCentavos);
  const parcela = t.parcelaNumero && t.parcelaTotal ? ` (parcela ${t.parcelaNumero}/${t.parcelaTotal})` : '';
  const descricao = (o.descricao?.trim() || t.descricao) + parcela;
  const chave = `banco:${t.provedor}:${t.idExterno}`.slice(0, 100);

  let ids: string[];
  if (cartaoId) {
    const [k] = await db.select().from(cartao).where(eq(cartao.id, cartaoId));
    if (!k) throw new Error('Cartão não encontrado.');
    ({ ids } = await criarLancamento(db, acesso, {
      tipo: 'despesa',
      descricao,
      categoriaId,
      subcategoriaId,
      valorCentavos: valor,
      vencimento: t.data,
      dataCompra: t.data,
      caixaId: k.caixaId,
      cartaoId,
      formaPagamento: 'cartao_credito',
      chaveOffline: chave.padEnd(8, '_'),
    }));
  } else {
    let caixaId: string | null = null;
    if (t.contaId) {
      const [ct] = await db.select().from(conta).where(eq(conta.id, t.contaId));
      caixaId = ct?.caixaId ?? null;
    }
    if (!caixaId) {
      const [cx] = await db
        .select({ id: caixa.id })
        .from(caixa)
        .where(and(eq(caixa.ativo, true), inArray(caixa.tipo, t.escopo === 'pf' ? ['pessoal_pf'] : ['operacional_pj'])));
      caixaId = cx?.id ?? null;
    }
    if (!caixaId) throw new Error('Nenhum caixa ativo para este movimento.');
    ({ ids } = await criarLancamento(db, acesso, {
      tipo: t.valorCentavos > 0 ? 'receita' : 'despesa',
      descricao,
      categoriaId,
      subcategoriaId,
      valorCentavos: valor,
      vencimento: t.data,
      pago: true,
      dataPagamento: t.data,
      caixaId,
      contaId: t.contaId,
      formaPagamento: 'transferencia_bancaria',
      chaveOffline: chave.padEnd(8, '_'),
    }));
  }
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx
      .update(transacaoBancaria)
      .set({ classe: cartaoId ? 'compra_cartao' : 'conciliada', lancamentoId: ids[0]!, cartaoId: cartaoId ?? null })
      .where(eq(transacaoBancaria.id, transacaoId)),
  );
  return ids[0]!;
}

export async function ignorarTransacao(db: Db, acesso: Acesso, transacaoId: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await obterTransacao(db, transacaoId);
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx.update(transacaoBancaria).set({ classe: 'ignorada' }).where(eq(transacaoBancaria.id, transacaoId)),
  );
}

export interface ParteSplit {
  valorCentavos: number;
  categoriaId: string;
  subcategoriaId?: string | null;
  descricao?: string;
}

/**
 * Divide um movimento do banco em vários lançamentos (split): cria um lançamento por parte
 * e junta todos ao mesmo movimento. A soma das partes precisa ser igual ao valor do movimento.
 */
export async function splitTransacao(
  db: Db,
  acesso: Acesso,
  transacaoId: string,
  partes: ParteSplit[],
): Promise<string[]> {
  exigir(acesso, 'financeiro', 'editar');
  if (!partes.length || partes.length < 2) throw new Error('Informe ao menos duas partes para dividir.');
  const t = await obterTransacao(db, transacaoId);
  const total = partes.reduce((s, p) => s + p.valorCentavos, 0);
  if (total !== Math.abs(t.valorCentavos)) throw new Error('A soma das partes precisa ser igual ao valor do movimento.');
  if (partes.some((p) => !Number.isInteger(p.valorCentavos) || p.valorCentavos <= 0)) throw new Error('Cada parte precisa de um valor positivo.');
  if (partes.some((p) => !p.categoriaId)) throw new Error('Escolha a categoria de cada parte.');

  // Caixa da conta do movimento
  let caixaId: string | null = null;
  if (t.contaId) {
    const [ct] = await db.select().from(conta).where(eq(conta.id, t.contaId));
    caixaId = ct?.caixaId ?? null;
  }
  if (!caixaId) {
    const [cx] = await db
      .select({ id: caixa.id })
      .from(caixa)
      .where(and(eq(caixa.ativo, true), inArray(caixa.tipo, t.escopo === 'pf' ? ['pessoal_pf'] : ['operacional_pj'])));
    caixaId = cx?.id ?? null;
  }
  if (!caixaId) throw new Error('Nenhum caixa ativo para este movimento.');

  const tipo = t.valorCentavos > 0 ? 'receita' : 'despesa';
  const ids: string[] = [];
  for (const parte of partes) {
    const { ids: criados } = await criarLancamento(db, acesso, {
      tipo,
      descricao: (parte.descricao?.trim() || t.descricao),
      categoriaId: parte.categoriaId,
      subcategoriaId: parte.subcategoriaId ?? null,
      valorCentavos: parte.valorCentavos,
      vencimento: t.data,
      pago: true,
      dataPagamento: t.data,
      caixaId,
      contaId: t.contaId,
      formaPagamento: 'transferencia_bancaria',
    });
    ids.push(criados[0]!);
  }
  await juntarTransacao(db, acesso, transacaoId, ids);
  return ids;
}

/** Finais de cartão que apareceram nos extratos e ainda não estão cadastrados. */
export async function cartoesNaoCadastrados(db: Db, acesso: Acesso, escopo: Escopo): Promise<{ final: string; compras: number }[]> {
  exigir(acesso, 'financeiro', 'ver');
  const r = await db
    .select({ final: transacaoBancaria.finalCartao, compras: sql<number>`count(*)::int` })
    .from(transacaoBancaria)
    .where(and(eq(transacaoBancaria.escopo, escopo), isNull(transacaoBancaria.cartaoId), sql`${transacaoBancaria.finalCartao} is not null`))
    .groupBy(transacaoBancaria.finalCartao);
  return r.map((x) => ({ final: x.final!, compras: x.compras }));
}

/** Depois de cadastrar o cartão, liga a ele as compras importadas com o mesmo final. */
export async function ligarComprasAoCartao(db: Db, acesso: Acesso, cartaoId: string): Promise<number> {
  exigir(acesso, 'financeiro', 'editar');
  const [k] = await db
    .select({ id: cartao.id, final: cartao.ultimosDigitos, tipo: caixa.tipo })
    .from(cartao)
    .innerJoin(caixa, eq(caixa.id, cartao.caixaId))
    .where(eq(cartao.id, cartaoId));
  if (!k?.final) return 0;
  const r = await executarComo(db, acesso.usuarioId, (tx) =>
    tx
      .update(transacaoBancaria)
      .set({ cartaoId: k.id })
      .where(
        and(
          isNull(transacaoBancaria.cartaoId),
          eq(transacaoBancaria.finalCartao, k.final!),
          eq(transacaoBancaria.escopo, escopoDoTipoCaixa(k.tipo)),
        ),
      )
      .returning({ id: transacaoBancaria.id }),
  );
  return r.length;
}
