/**
 * Conciliação: confere o que o banco mostra com o que está lançado, por caixa (PJ ou PF) e período.
 * - movimento do banco sem lançamento (com sugestão de par: mesmo valor e data próxima);
 * - lançamento pago sem movimento no banco;
 * - recebimento de quarta registrado sem o crédito do banco ligado.
 * Pagamento em dinheiro e compra no cartão não passam pela conta, então não entram.
 */
import { and, asc, between, eq, inArray, isNull, notExists, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { lancamento, repasse, transacaoBancaria, conta, saldoAbertura } from '@djboss/db/schema';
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

// ---------------------------------------------------------------------------
// Fechamento mensal por conta
// ---------------------------------------------------------------------------

export interface FechamentoConta {
  contaId: string;
  contaApelido: string;
  banco: string;
  ultimosDigitos: string;
  saldoAberturaCentavos: number;
  entradasCentavos: number;
  saidasCentavos: number;
  saldoSistemaCentavos: number;
  saldoBancoCentavos: number;
  diferencaCentavos: number;
  movimentosConciliados: number;
  movimentosNaoConciliados: number;
}

export interface FechamentoMensal {
  mes: string; // YYYY-MM
  contas: FechamentoConta[];
  totalSaldoAbertura: number;
  totalEntradas: number;
  totalSaidas: number;
  totalSaldoSistema: number;
  totalSaldoBanco: number;
  totalDiferenca: number;
}

export interface MovimentoSistemaFechamento {
  id: string;
  tipo: 'receita' | 'despesa' | 'transferencia' | 'pagamento_fatura' | 'adiantamento' | 'acerto';
  descricao: string;
  data: string;
  valorCentavos: number; // sinal positivo = entra, negativo = sai
}

export interface MovimentoBancoFechamento {
  id: string;
  data: string;
  descricao: string;
  valorCentavos: number;
  classe: string;
  lancamentoId: string | null;
}

export interface DetalheFechamentoConta {
  contaId: string;
  mes: string;
  sistema: MovimentoSistemaFechamento[];
  banco: MovimentoBancoFechamento[];
}

/**
 * Calcula o fechamento mensal por conta:
 * saldo de abertura + entradas realizadas - saídas realizadas = saldo final do sistema
 * Compara com o saldo do banco (soma das transações bancárias do período).
 */
export async function fechamentoMensalPorConta(
  db: Db,
  acesso: Acesso,
  o: { escopo: Escopo; mes: string }, // mes = 'YYYY-MM'
): Promise<FechamentoMensal> {
  exigir(acesso, 'financeiro', 'ver');

  const mes = o.mes;
  const primeiroDia = `${mes}-01`;
  const [ano, mesNum] = mes.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(ano!, mesNum!, 0)).toISOString().slice(0, 10);

  const caixas = await caixasDoEscopo(db, o.escopo);
  if (!caixas.length) {
    return {
      mes,
      contas: [],
      totalSaldoAbertura: 0,
      totalEntradas: 0,
      totalSaidas: 0,
      totalSaldoSistema: 0,
      totalSaldoBanco: 0,
      totalDiferenca: 0,
    };
  }

  // 1. Saldo de abertura de cada conta
  const saldosAbertura = await db
    .select({
      contaId: saldoAbertura.contaId,
      data: saldoAbertura.data,
      valorCentavos: saldoAbertura.valorCentavos,
    })
    .from(saldoAbertura)
    .where(sql`${saldoAbertura.data} <= ${ultimoDia}`);

  const mapaAbertura = new Map<string, { data: string; valor: number }>();
  for (const s of saldosAbertura) {
    mapaAbertura.set(s.contaId, { data: s.data, valor: Number(s.valorCentavos) });
  }

  // 2. Contas do escopo
  const contasDoEscopo = await db
    .select({
      id: conta.id,
      apelido: conta.apelido,
      banco: conta.banco,
      ultimosDigitos: conta.ultimosDigitos,
      caixaId: conta.caixaId,
    })
    .from(conta)
    .where(and(eq(conta.ativo, true), inArray(conta.caixaId, caixas)))
    .orderBy(conta.apelido);

  // 3. Lançamentos pagos no mês (por conta de origem)
  const movimentos = await db
    .select({
      contaId: lancamento.contaId,
      contaDestinoId: lancamento.contaDestinoId,
      tipo: lancamento.tipo,
      valorCentavos: lancamento.valorCentavos,
    })
    .from(lancamento)
    .where(
      and(
        inArray(lancamento.caixaId, caixas),
        eq(lancamento.status, 'pago'),
        vivo(lancamento),
        eq(lancamento.antesDoControle, false),
        inArray(lancamento.tipo, ['receita', 'despesa', 'transferencia', 'pagamento_fatura']),
        isNull(lancamento.cartaoId),
        sql`${lancamento.formaPagamento} is distinct from 'dinheiro'`,
        isNull(lancamento.adiantamentoId),
        between(lancamento.dataPagamento, primeiroDia, ultimoDia),
      ),
    );

  // 3b. Adiantamentos pagos no mês (saem da conta)
  const adiantamentos = await db
    .select({
      contaId: sql<string>`"adiantamento"."conta_id"`.as('conta_id'),
      valorCentavos: sql<number>`"adiantamento"."valor_centavos"`.as('valor_centavos'),
    })
    .from(sql`"adiantamento"`)
    .where(
      and(
        inArray(sql`"adiantamento"."caixa_id"`, caixas),
        sql`"adiantamento"."apagado_em" is null`,
        between(sql`"adiantamento"."data"`, primeiroDia, ultimoDia),
      ),
    );

  // 3c. Acertos de adiantamento no mês (devolução entra, complemento sai)
  const acertos = await db
    .select({
      contaId: sql<string>`"adiantamento"."acerto_conta_id"`.as('acerto_conta_id'),
      tipo: sql<string>`"adiantamento"."acerto_tipo"`.as('acerto_tipo'),
      valorCentavos: sql<number>`"adiantamento"."acerto_valor_centavos"`.as('acerto_valor_centavos'),
    })
    .from(sql`"adiantamento"`)
    .where(
      and(
        inArray(sql`"adiantamento"."caixa_id"`, caixas),
        sql`"adiantamento"."apagado_em" is null`,
        sql`"adiantamento"."acertado_em" is not null`,
        between(sql`"adiantamento"."acerto_data"`, primeiroDia, ultimoDia),
      ),
    );

  const mapaMovimentos = new Map<string, { entradas: number; saidas: number }>();
  const somar = (contaId: string | null, campo: 'entradas' | 'saidas', valor: number) => {
    if (!contaId) return;
    const atual = mapaMovimentos.get(contaId) ?? { entradas: 0, saidas: 0 };
    atual[campo] += valor;
    mapaMovimentos.set(contaId, atual);
  };

  for (const m of movimentos) {
    const valor = Number(m.valorCentavos);
    if (m.tipo === 'receita') somar(m.contaId, 'entradas', valor);
    else if (m.tipo === 'despesa' || m.tipo === 'pagamento_fatura') somar(m.contaId, 'saidas', valor);
    else if (m.tipo === 'transferencia') {
      somar(m.contaId, 'saidas', valor);
      somar(m.contaDestinoId, 'entradas', valor);
    }
  }
  for (const a of adiantamentos) somar(a.contaId, 'saidas', Number(a.valorCentavos));
  for (const a of acertos) {
    const valor = Number(a.valorCentavos);
    if (a.tipo === 'devolucao') somar(a.contaId, 'entradas', valor);
    if (a.tipo === 'complemento') somar(a.contaId, 'saidas', valor);
  }

  // 4. Transações bancárias do mês (para calcular saldo do banco) - por conta
  const transacoes = await db
    .select({
      contaId: transacaoBancaria.contaId,
      valorCentavos: transacaoBancaria.valorCentavos,
      classe: transacaoBancaria.classe,
    })
    .from(transacaoBancaria)
    .where(
      and(
        eq(transacaoBancaria.escopo, o.escopo),
        isNull(transacaoBancaria.cartaoId),
        isNull(transacaoBancaria.finalCartao),
        between(transacaoBancaria.data, primeiroDia, ultimoDia),
      ),
    );

  const mapaTransacoes = new Map<string, { total: number; conciliadas: number; naoConciliadas: number }>();
  for (const t of transacoes) {
    if (!t.contaId) continue;
    const atual = mapaTransacoes.get(t.contaId) ?? { total: 0, conciliadas: 0, naoConciliadas: 0 };
    atual.total += Number(t.valorCentavos);
    if (t.classe === 'conciliada') atual.conciliadas++;
    else atual.naoConciliadas++;
    mapaTransacoes.set(t.contaId, atual);
  }

  // 5. Monta resultado por conta
  const contas: FechamentoConta[] = contasDoEscopo.map((c) => {
    const abertura = mapaAbertura.get(c.id);
    const saldoAbertura = abertura?.valor ?? 0;
    const mov = mapaMovimentos.get(c.id) ?? { entradas: 0, saidas: 0 };
    const tx = mapaTransacoes.get(c.id) ?? { total: 0, conciliadas: 0, naoConciliadas: 0 };
    const saldoSistema = saldoAbertura + mov.entradas - mov.saidas;
    const saldoBanco = saldoAbertura + tx.total;
    const diferenca = saldoSistema - saldoBanco;

    return {
      contaId: c.id,
      contaApelido: c.apelido,
      banco: c.banco,
      ultimosDigitos: c.ultimosDigitos,
      saldoAberturaCentavos: saldoAbertura,
      entradasCentavos: mov.entradas,
      saidasCentavos: mov.saidas,
      saldoSistemaCentavos: saldoSistema,
      saldoBancoCentavos: saldoBanco,
      diferencaCentavos: diferenca,
      movimentosConciliados: tx.conciliadas,
      movimentosNaoConciliados: tx.naoConciliadas,
    };
  });

  // Totais
  const totalSaldoAbertura = contas.reduce((s, c) => s + c.saldoAberturaCentavos, 0);
  const totalEntradas = contas.reduce((s, c) => s + c.entradasCentavos, 0);
  const totalSaidas = contas.reduce((s, c) => s + c.saidasCentavos, 0);
  const totalSaldoSistema = contas.reduce((s, c) => s + c.saldoSistemaCentavos, 0);
  const totalSaldoBanco = contas.reduce((s, c) => s + c.saldoBancoCentavos, 0);
  const totalDiferenca = contas.reduce((s, c) => s + c.diferencaCentavos, 0);

  return {
    mes,
    contas,
    totalSaldoAbertura,
    totalEntradas,
    totalSaidas,
    totalSaldoSistema,
    totalSaldoBanco,
    totalDiferenca,
  };
}

/** Detalhe dos movimentos que compõem o fechamento de uma conta no mês. */
export async function detalheFechamentoConta(
  db: Db,
  acesso: Acesso,
  o: { escopo: Escopo; mes: string; contaId: string },
): Promise<DetalheFechamentoConta> {
  exigir(acesso, 'financeiro', 'ver');
  const mes = o.mes;
  const [ano, mesNum] = mes.split('-').map(Number);
  const primeiroDia = `${mes}-01`;
  const ultimoDia = new Date(Date.UTC(ano!, mesNum!, 0)).toISOString().slice(0, 10);
  const caixas = await caixasDoEscopo(db, o.escopo);

  const lancs = await db
    .select({
      id: lancamento.id,
      tipo: lancamento.tipo,
      descricao: lancamento.descricao,
      dataPagamento: lancamento.dataPagamento,
      valorCentavos: lancamento.valorCentavos,
      contaId: lancamento.contaId,
      contaDestinoId: lancamento.contaDestinoId,
    })
    .from(lancamento)
    .where(
      and(
        inArray(lancamento.caixaId, caixas.length ? caixas : ['00000000-0000-0000-0000-000000000000']),
        eq(lancamento.status, 'pago'),
        vivo(lancamento),
        eq(lancamento.antesDoControle, false),
        inArray(lancamento.tipo, ['receita', 'despesa', 'transferencia', 'pagamento_fatura']),
        isNull(lancamento.cartaoId),
        sql`${lancamento.formaPagamento} is distinct from 'dinheiro'`,
        isNull(lancamento.adiantamentoId),
        between(lancamento.dataPagamento, primeiroDia, ultimoDia),
        sql`(${lancamento.contaId} = ${o.contaId} or ${lancamento.contaDestinoId} = ${o.contaId})`,
      ),
    )
    .orderBy(asc(lancamento.dataPagamento), asc(lancamento.descricao));

  const sistema: MovimentoSistemaFechamento[] = lancs.map((l) => {
    const valor = Number(l.valorCentavos ?? 0);
    let sinal = 0;
    if (l.tipo === 'receita') sinal = l.contaId === o.contaId ? valor : 0;
    else if (l.tipo === 'despesa' || l.tipo === 'pagamento_fatura') sinal = l.contaId === o.contaId ? -valor : 0;
    else if (l.tipo === 'transferencia') {
      if (l.contaId === o.contaId) sinal = -valor;
      else if (l.contaDestinoId === o.contaId) sinal = valor;
    }
    return {
      id: l.id,
      tipo: l.tipo as MovimentoSistemaFechamento['tipo'],
      descricao: l.descricao,
      data: l.dataPagamento!,
      valorCentavos: sinal,
    };
  }).filter((m) => m.valorCentavos !== 0);

  // adiantamentos e acertos
  const adRows = await db
    .select({
      id: sql<string>`"adiantamento"."id"`.as('id'),
      data: sql<string>`"adiantamento"."data"`.as('data'),
      descricao: sql<string>`"adiantamento"."descricao"`.as('descricao'),
      valorCentavos: sql<number>`"adiantamento"."valor_centavos"`.as('valor_centavos'),
    })
    .from(sql`"adiantamento"`)
    .where(and(inArray(sql`"adiantamento"."caixa_id"`, caixas.length ? caixas : ['00000000-0000-0000-0000-000000000000']), sql`"adiantamento"."apagado_em" is null`, sql`"adiantamento"."conta_id" = ${o.contaId}`, between(sql`"adiantamento"."data"`, primeiroDia, ultimoDia)));
  for (const a of adRows) {
    sistema.push({ id: String(a.id), tipo: 'adiantamento', descricao: String(a.descricao), data: String(a.data), valorCentavos: -Number(a.valorCentavos) });
  }
  const acRows = await db
    .select({
      id: sql<string>`"adiantamento"."id"`.as('id'),
      data: sql<string>`"adiantamento"."acerto_data"`.as('data'),
      tipo: sql<string>`"adiantamento"."acerto_tipo"`.as('tipo'),
      valorCentavos: sql<number>`"adiantamento"."acerto_valor_centavos"`.as('valor_centavos'),
      descricao: sql<string>`"adiantamento"."descricao"`.as('descricao'),
    })
    .from(sql`"adiantamento"`)
    .where(and(inArray(sql`"adiantamento"."caixa_id"`, caixas.length ? caixas : ['00000000-0000-0000-0000-000000000000']), sql`"adiantamento"."apagado_em" is null`, sql`"adiantamento"."acertado_em" is not null`, sql`"adiantamento"."acerto_conta_id" = ${o.contaId}`, between(sql`"adiantamento"."acerto_data"`, primeiroDia, ultimoDia)));
  for (const a of acRows) {
    const v = Number(a.valorCentavos);
    sistema.push({ id: String(a.id), tipo: 'acerto', descricao: `Acerto adiantamento: ${String(a.descricao)}`, data: String(a.data), valorCentavos: String(a.tipo) === 'devolucao' ? v : -v });
  }
  sistema.sort((a, b) => a.data.localeCompare(b.data) || a.descricao.localeCompare(b.descricao));

  const txs = await db
    .select({
      id: transacaoBancaria.id,
      data: transacaoBancaria.data,
      descricao: transacaoBancaria.descricao,
      valorCentavos: transacaoBancaria.valorCentavos,
      classe: transacaoBancaria.classe,
      lancamentoId: transacaoBancaria.lancamentoId,
    })
    .from(transacaoBancaria)
    .where(
      and(
        eq(transacaoBancaria.escopo, o.escopo),
        eq(transacaoBancaria.contaId, o.contaId),
        isNull(transacaoBancaria.cartaoId),
        isNull(transacaoBancaria.finalCartao),
        between(transacaoBancaria.data, primeiroDia, ultimoDia),
      ),
    )
    .orderBy(asc(transacaoBancaria.data), asc(transacaoBancaria.descricao));

  const banco: MovimentoBancoFechamento[] = txs.map((t) => ({
    id: t.id,
    data: t.data,
    descricao: t.descricao,
    valorCentavos: Number(t.valorCentavos),
    classe: t.classe,
    lancamentoId: t.lancamentoId,
  }));

  return { contaId: o.contaId, mes, sistema, banco };
}
