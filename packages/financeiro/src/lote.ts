import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { juncao, lancamento, transacaoBancaria } from '@djboss/db/schema';
import { AcessoNegado, executarComo, exigir, type Acesso } from '@djboss/core';
import { conferirCentroCusto } from './rateio';
import { criarLancamento, editarLancamento, marcarComoPago, obterLancamento } from './lancamentos';
import { rateioDoLancamento, temRateio } from './rateio';
import { hojeEmSaoPaulo } from './regras';

/** Pedido que não faz sentido (ex.: lote grande demais). A mensagem pode ir direto para a tela. */
export class PedidoInvalido extends Error {}

const LIMITE_LOTE = 200;


/** Mensagem que pode ir para a tela: de pedido, de acesso ou de regra do lançamento. Erro de banco não. */
function motivoSeguro(e: unknown): string | null {
  if (e instanceof AcessoNegado || e instanceof PedidoInvalido) return e.message;
  if (!(e instanceof Error) || !e.message) return null;
  if ('cause' in e || 'code' in e || /^Failed query/i.test(e.message)) return null;
  return e.message;
}

/**
 * Cria uma cópia prevista do lançamento, com vencimento em `hoje`. A cópia não leva pagamento, anexo, cupom,
 * junção, reembolso nem adiantamento. Devolve o id da cópia (a tela abre a edição dela).
 */
export async function duplicarLancamento(db: Db, a: Acesso, id: string, hoje = hojeEmSaoPaulo()): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  const o = await obterLancamento(db, a, id, hoje);
  if (o.tipo !== 'receita' && o.tipo !== 'despesa') throw new Error('Só receita e despesa podem ser duplicadas.');
  if (o.ajusteDeId) throw new Error('Juros, multa e desconto não se duplicam.');
  if (o.parcelaTotal) throw new Error('Compra parcelada não se duplica. Lance a compra de novo, com o valor total.');
  if (!o.categoriaId) throw new Error('Este lançamento não tem categoria.');
  const rateio = (await rateioDoLancamento(db, a, id)).destinos;
  const { ids } = await criarLancamento(db, a, {
    tipo: o.tipo,
    descricao: o.descricao,
    categoriaId: o.categoriaId,
    subcategoriaId: o.subcategoriaId,
    valorCentavos: o.valorCentavos,
    vencimento: hoje,
    caixaId: o.caixaId,
    contaId: o.cartaoId ? null : o.contaId,
    cartaoId: o.cartaoId,
    dataCompra: o.cartaoId ? hoje : undefined,
    formaPagamento: o.formaPagamento ?? 'pix',
    clienteId: o.clienteId,
    eventoId: o.eventoId,
    centroCustoId: o.centroCustoId,
    rateio:
      rateio.length && o.valorCentavos != null
        ? { modo: 'manual', destinos: rateio.map((d) => ({ eventoId: d.eventoId, centroCustoId: d.centroCustoId, valorCentavos: d.valorCentavos })) }
        : undefined,
    tipoDespesa: o.tipoDespesa === 'por_evento' ? 'por_evento' : undefined,
    observacoes: o.observacoes ?? undefined,
    etiquetas: o.etiquetas,
    divisao: o.divisao.map((d) => ({
      integrante: d.integrante,
      percentualBp: d.percentualBp ?? undefined,
      valorCentavos: d.valorCentavos ?? undefined,
    })),
  });
  return ids[0]!;
}

export type MudancaEmLote =
  | { campo: 'categoria'; categoriaId: string; subcategoriaId: string | null }
  | { campo: 'centroCusto'; centroCustoId: string | null }
  | { campo: 'status'; status: 'pago'; dataPagamento: string }
  | { campo: 'status'; status: 'previsto' };

type Linha = typeof lancamento.$inferSelect;

/** Motivo pelo qual o lançamento não pode mudar agora (conciliado, juntado ou em fatura paga), ou null. */
async function travadoPor(tx: Db, l: Linha): Promise<string | null> {
  const [t] = await tx.select({ id: transacaoBancaria.id }).from(transacaoBancaria).where(eq(transacaoBancaria.lancamentoId, l.id));
  if (t) return 'Está conciliado com o extrato do banco. Desfaça a conciliação antes.';
  const [j] = await tx
    .select({ id: juncao.id })
    .from(juncao)
    .where(and(isNull(juncao.desfeitaEm), sql`${l.id} = any(${juncao.lancamentoIds})`))
    .limit(1);
  if (j) return 'Está juntado a um movimento do banco ou a um cupom. Desfaça a junção antes.';
  if (l.faturaId) {
    const [p] = await tx
      .select({ id: lancamento.id })
      .from(lancamento)
      .where(and(eq(lancamento.faturaPagaId, l.faturaId), ne(lancamento.status, 'cancelado'), vivo(lancamento)))
      .limit(1);
    if (p) return 'A fatura do cartão já foi paga. Cancele o pagamento dela antes.';
  }
  return null;
}

async function mudarCentroCusto(db: Db, a: Acesso, l: Linha, centroCustoId: string | null): Promise<void> {
  await executarComo(db, a.usuarioId, async (tx) => {
    if (l.status === 'cancelado') throw new Error('Lançamento cancelado não pode ser alterado.');
    if (l.tipo !== 'receita' && l.tipo !== 'despesa') throw new Error('Só receita e despesa têm centro de custo.');
    if (await temRateio(tx, l.id)) throw new Error('Está dividido entre shows e centros de custo. Mude a divisão no lançamento.');
    if (l.eventoId) throw new Error('Está ligado a um show. Para mudar para um centro de custo, edite o lançamento.');
    if (centroCustoId) await conferirCentroCusto(tx, centroCustoId);
    await tx
      .update(lancamento)
      .set({ centroCustoId, atualizadoPor: a.usuarioId, atualizadoEm: new Date() })
      .where(eq(lancamento.id, l.id));
  });
}

async function voltarParaPrevisto(db: Db, a: Acesso, l: Linha): Promise<void> {
  await executarComo(db, a.usuarioId, async (tx) => {
    if (l.status !== 'pago') throw new Error('Já está previsto.');
    if (l.tipo !== 'receita' && l.tipo !== 'despesa') throw new Error('Só receita e despesa voltam para previsto.');
    if (l.cartaoId) throw new Error('Compras no cartão são pagas junto com a fatura.');
    if (l.ajusteDeId) throw new Error('Juros, multa e desconto não voltam para previsto.');
    if (l.antesDoControle) throw new Error('Foi recebido antes do início do controle.');
    if (l.pagoPorPessoaId) throw new Error('É um reembolso já feito a uma pessoa. Cancele o reembolso antes.');
    if (l.adiantamentoId) throw new Error('Faz parte de um adiantamento já acertado. Desfaça o acerto antes.');
    if (l.repasseId) throw new Error('Está num recebimento de quarta. Cancele o recebimento antes.');
    await tx
      .update(lancamento)
      .set({ status: 'previsto', dataPagamento: null, atualizadoPor: a.usuarioId, atualizadoEm: new Date() })
      .where(eq(lancamento.id, l.id));
  });
}

/**
 * Muda a categoria, o centro de custo ou a situação de vários lançamentos de uma vez (até 200).
 * Cada um passa pela mesma regra do lançamento individual; os que não podem mudar são pulados, com o motivo,
 * e os outros mudam do mesmo jeito.
 */
export async function editarEmLote(
  db: Db,
  a: Acesso,
  ids: string[],
  m: MudancaEmLote,
): Promise<{ alterados: number; pulados: { id: string; descricao: string; motivo: string }[] }> {
  exigir(a, 'financeiro', 'editar');
  const lista = [...new Set(ids)];
  if (lista.length === 0) throw new PedidoInvalido('Escolha ao menos um lançamento.');
  if (lista.some((id) => !z.uuid().safeParse(id).success)) throw new PedidoInvalido('Algum lançamento escolhido é inválido. Recarregue a página e tente de novo.');
  if (lista.length > LIMITE_LOTE) throw new PedidoInvalido(`Escolha no máximo ${LIMITE_LOTE} lançamentos por vez.`);

  let alterados = 0;
  const pulados: { id: string; descricao: string; motivo: string }[] = [];
  for (const id of lista) {
    let descricao = 'Lançamento';
    try {
      const [l] = await db.select().from(lancamento).where(and(eq(lancamento.id, id), vivo(lancamento)));
      if (!l) throw new Error('Lançamento não encontrado.');
      descricao = l.descricao;
      if (m.campo !== 'centroCusto') {
        const motivo = await travadoPor(db, l);
        if (motivo) throw new Error(motivo);
      }
      if (m.campo === 'categoria') {
        await editarLancamento(db, a, id, { categoriaId: m.categoriaId, subcategoriaId: m.subcategoriaId });
      } else if (m.campo === 'centroCusto') {
        await mudarCentroCusto(db, a, l, m.centroCustoId);
      } else if (m.status === 'pago') {
        if (l.status === 'pago') throw new Error('Já está pago.');
        if (l.tipo !== 'receita' && l.tipo !== 'despesa') throw new Error('Só receita e despesa são pagas aqui.');
        if (!l.cartaoId && !l.contaId) throw new Error('Não tem conta. Escolha a conta no lançamento antes de marcar como pago.');
        await marcarComoPago(db, a, id, { dataPagamento: m.dataPagamento });
      } else {
        await voltarParaPrevisto(db, a, l);
      }
      alterados++;
    } catch (e) {
      let motivo = motivoSeguro(e);
      if (motivo == null) {
        console.error(e);
        motivo = 'Não foi possível alterar este lançamento.';
      }
      pulados.push({ id, descricao, motivo });
    }
  }
  return { alterados, pulados };
}
