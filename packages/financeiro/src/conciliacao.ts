/**
 * Conciliação: confere o que o banco mostra com o que está lançado, por caixa (PJ ou PF) e período.
 * - movimento do banco sem lançamento (com sugestão de par: mesmo valor e data próxima);
 * - lançamento pago sem movimento no banco;
 * - recebimento de quarta registrado sem o crédito do banco ligado.
 * Pagamento em dinheiro e compra no cartão não passam pela conta, então não entram.
 */
import { and, asc, between, eq, inArray, isNull, notExists, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { lancamento, repasse, transacaoBancaria } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import { caixasDoEscopo, type Escopo } from './escopo';
import { listarTransacoes, type TransacaoParaConferir } from './importacao';
import { semMovimentoLigado } from './juncao';

export interface LancamentoSemMovimento {
  id: string;
  tipo: 'receita' | 'despesa';
  descricao: string;
  valorCentavos: number;
  dataPagamento: string;
}

export interface RecebimentoSemMovimento {
  id: string;
  quarta: string;
  dataRecebimento: string;
  valorRecebidoCentavos: number;
}

export interface Conciliacao {
  movimentosSemLancamento: TransacaoParaConferir[];
  lancamentosSemMovimento: LancamentoSemMovimento[];
  recebimentosSemMovimento: RecebimentoSemMovimento[];
}

export async function conciliacao(db: Db, acesso: Acesso, o: { escopo: Escopo; de: string; ate: string }): Promise<Conciliacao> {
  exigir(acesso, 'financeiro', 'ver');
  const caixas = await caixasDoEscopo(db, o.escopo);
  const movimentos = (await listarTransacoes(db, acesso, { escopo: o.escopo, classe: 'pendente', de: o.de, ate: o.ate, abertas: true })).filter(
    (t) => !t.cartaoId && !t.finalCartao,
  );
  if (!caixas.length) return { movimentosSemLancamento: movimentos, lancamentosSemMovimento: [], recebimentosSemMovimento: [] };

  const semMovimento = await db
    .select({
      id: lancamento.id,
      tipo: lancamento.tipo,
      descricao: lancamento.descricao,
      valorCentavos: lancamento.valorCentavos,
      dataPagamento: lancamento.dataPagamento,
    })
    .from(lancamento)
    .where(
      and(
        inArray(lancamento.caixaId, caixas),
        eq(lancamento.status, 'pago'),
        vivo(lancamento),
        // Pago antes do início do controle: não tem movimento no banco do período controlado.
        eq(lancamento.antesDoControle, false),
        inArray(lancamento.tipo, ['receita', 'despesa']),
        isNull(lancamento.cartaoId),
        isNull(lancamento.repasseId),
        sql`${lancamento.formaPagamento} is distinct from 'dinheiro'`,
        between(lancamento.dataPagamento, o.de, o.ate),
        // Ligado ao movimento direto, como parte de um grupo juntado ou de um cupom juntado: não entra.
        semMovimentoLigado,
      ),
    )
    .orderBy(asc(lancamento.dataPagamento), asc(lancamento.descricao));

  const recebimentos = await db
    .select({ id: repasse.id, quarta: repasse.quarta, dataRecebimento: repasse.dataRecebimento, valorRecebidoCentavos: repasse.valorRecebidoCentavos })
    .from(repasse)
    .where(
      and(
        inArray(repasse.caixaId, caixas),
        eq(repasse.cancelado, false),
        between(repasse.dataRecebimento, o.de, o.ate),
        notExists(db.select({ x: sql`1` }).from(transacaoBancaria).where(eq(transacaoBancaria.repasseId, repasse.id))),
      ),
    )
    .orderBy(asc(repasse.dataRecebimento));

  return {
    movimentosSemLancamento: movimentos,
    lancamentosSemMovimento: semMovimento
      .filter((l) => l.valorCentavos != null && l.dataPagamento)
      .map((l) => ({ ...l, tipo: l.tipo as 'receita' | 'despesa', valorCentavos: l.valorCentavos!, dataPagamento: l.dataPagamento! })),
    recebimentosSemMovimento: recebimentos,
  };
}
