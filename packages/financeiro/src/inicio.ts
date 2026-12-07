/**
 * Início do controle financeiro: a data em que o sistema passa a valer (PJ e PF separados),
 * o saldo de cada conta nessa data e a fatura de cartão que já estava aberta.
 *
 * - A data mora na Configuração (`data_inicio_pj` / `data_inicio_pf`); vazio = desde sempre.
 * - O saldo de abertura soma no saldo do caixa da conta e entra no fluxo no mês da data dele.
 * - O que foi pago antes do controle (`antesDoControle`) fica no histórico, fora do saldo e do fluxo.
 *   O saldo nunca depende da data de início: mudar a data não mexe no saldo.
 * - Tudo aqui é do administrador.
 * As parcelas de shows já recebidas ficam no pacote de eventos (financeiro não conhece shows).
 */
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { caixa, cartao, categoria, conta, fatura, lancamento, saldoAbertura } from '@djboss/db/schema';
import { executarComo, exigirAdministrador, type Acesso } from '@djboss/core';
import { lerConfiguracao, salvarConfiguracao } from './configuracao';
import { escopoDoTipoCaixa, tiposDoEscopo, type Escopo } from './escopo';
import { diaNoMes, mesDe, somarDias, somarMeses } from './regras';
import { validar } from './validar';

export const DESCRICAO_FATURA_ANTERIOR = 'Fatura anterior ao controle';
const CATEGORIA_ANTERIOR = 'Anterior ao controle';

const dataIso = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe uma data válida, no formato AAAA-MM-DD.')
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'Informe uma data válida, no formato AAAA-MM-DD.');

/** Data de início do controle do escopo, ou null (desde sempre). Só leitura de configuração. */
export async function lerInicio(db: Db, escopo: Escopo): Promise<string | null> {
  const v = await lerConfiguracao(db, `data_inicio_${escopo}`);
  return typeof v === 'string' && v ? v : null;
}

/**
 * Define (ou limpa, com null) a data de início do escopo. Os saldos de abertura das contas
 * do escopo passam a valer nessa nova data; o valor deles não muda.
 */
export async function definirInicio(db: Db, a: Acesso, escopo: Escopo, data: string | null): Promise<void> {
  exigirAdministrador(a);
  const d = data ? validar(dataIso, data) : null;
  await salvarConfiguracao(db, a, `data_inicio_${escopo}`, d ?? '');
  if (!d) return;
  await executarComo(db, a.usuarioId, async (tx) => {
    const contas = await tx
      .select({ id: conta.id })
      .from(conta)
      .innerJoin(caixa, eq(caixa.id, conta.caixaId))
      .where(inArray(caixa.tipo, tiposDoEscopo(escopo)));
    if (contas.length) {
      await tx.update(saldoAbertura).set({ data: d }).where(inArray(saldoAbertura.contaId, contas.map((c) => c.id)));
    }
  });
}

/** Grava o saldo da conta na data de início (pode ser negativo). Um saldo por conta: gravar de novo troca o valor. */
export async function definirSaldoAbertura(db: Db, a: Acesso, contaId: string, valorCentavos: number): Promise<void> {
  exigirAdministrador(a);
  const valor = validar(z.number('Informe o saldo.').int('Informe o saldo em centavos.'), valorCentavos);
  const [ct] = await db
    .select({ id: conta.id, tipo: caixa.tipo })
    .from(conta)
    .innerJoin(caixa, eq(caixa.id, conta.caixaId))
    .where(eq(conta.id, contaId));
  if (!ct) throw new Error('Conta não encontrada.');
  const data = await lerInicio(db, escopoDoTipoCaixa(ct.tipo));
  if (!data) throw new Error('Defina a data de início do controle antes do saldo de abertura.');
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .insert(saldoAbertura)
      .values({ contaId, data, valorCentavos: valor, criadoPor: a.usuarioId })
      .onConflictDoUpdate({ target: saldoAbertura.contaId, set: { data, valorCentavos: valor } });
  });
}

export interface SaldoDeAbertura {
  contaId: string;
  apelido: string;
  banco: string;
  caixaId: string;
  escopo: Escopo;
  /** Null enquanto a conta não tem saldo de abertura. */
  data: string | null;
  valorCentavos: number | null;
}

/** Contas ativas e o saldo de abertura de cada uma (para o assistente de início). */
export async function saldosDeAbertura(db: Db, a: Acesso): Promise<SaldoDeAbertura[]> {
  exigirAdministrador(a);
  const r = await db
    .select({
      contaId: conta.id,
      apelido: conta.apelido,
      banco: conta.banco,
      caixaId: conta.caixaId,
      tipo: caixa.tipo,
      data: saldoAbertura.data,
      valorCentavos: saldoAbertura.valorCentavos,
    })
    .from(conta)
    .innerJoin(caixa, eq(caixa.id, conta.caixaId))
    .leftJoin(saldoAbertura, eq(saldoAbertura.contaId, conta.id))
    .where(eq(conta.ativo, true))
    .orderBy(asc(caixa.criadoEm), asc(conta.criadoEm));
  return r.map(({ tipo, ...x }) => ({ ...x, escopo: escopoDoTipoCaixa(tipo) }));
}

/** Categoria de despesa do escopo para o que veio de antes do controle (criada se faltar). */
async function categoriaAnterior(tx: Db, escopo: Escopo): Promise<string> {
  await tx.insert(categoria).values({ nome: CATEGORIA_ANTERIOR, tipo: 'despesa', escopo }).onConflictDoNothing();
  const [c] = await tx
    .select({ id: categoria.id })
    .from(categoria)
    .where(and(eq(categoria.nome, CATEGORIA_ANTERIOR), eq(categoria.tipo, 'despesa'), eq(categoria.escopo, escopo)));
  return c!.id;
}

async function faturaPaga(tx: Db, faturaId: string): Promise<boolean> {
  const [p] = await tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(eq(lancamento.faturaPagaId, faturaId), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
  return Boolean(p);
}

/**
 * A fatura do cartão que já estava aberta no início do controle vira um lançamento único,
 * "Fatura anterior ao controle", na fatura que vence nessa data, com a compra em
 * min(fechamento − 1, início − 1). Ela é paga junto com a fatura,
 * como qualquer compra. Gravar de novo no mesmo cartão atualiza o valor e o vencimento.
 */
export async function registrarFaturaAnterior(
  db: Db,
  a: Acesso,
  cartaoId: string,
  valorCentavos: number,
  vencimento: string,
): Promise<string> {
  exigirAdministrador(a);
  const valor = validar(z.number('Informe o valor da fatura.').int('Valor inválido.').positive('Informe um valor maior que zero.'), valorCentavos);
  const venc = validar(dataIso, vencimento);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [k] = await tx.select().from(cartao).where(eq(cartao.id, cartaoId));
    if (!k) throw new Error('Cartão não encontrado.');
    const [cx] = await tx.select().from(caixa).where(eq(caixa.id, k.caixaId));
    const escopo = escopoDoTipoCaixa(cx!.tipo);

    // A fatura que vence nesse mês: o fechamento é no mesmo mês ou no anterior.
    const mesVencimento = mesDe(venc);
    const mesReferencia = k.diaVencimento > k.diaFechamento ? mesVencimento : somarMeses(mesVencimento, -1);
    const fechamento = diaNoMes(mesReferencia, k.diaFechamento);
    await tx.insert(fatura).values({ cartaoId: k.id, mesReferencia, fechamento, vencimento: venc }).onConflictDoNothing();
    const [f] = await tx.select().from(fatura).where(and(eq(fatura.cartaoId, k.id), eq(fatura.mesReferencia, mesReferencia)));
    if (await faturaPaga(tx, f!.id)) throw new Error('Esta fatura já foi paga. Cancele o pagamento dela antes.');
    // A compra é anterior ao controle: a véspera do fechamento ou a véspera do início, o que vier antes
    // (a fatura aberta no início pode fechar depois dele e não deve cair no 1º mês controlado).
    const inicio = await lerInicio(tx, escopo);
    const vesperaFechamento = somarDias(f!.fechamento, -1);
    const dataCompra = inicio && somarDias(inicio, -1) < vesperaFechamento ? somarDias(inicio, -1) : vesperaFechamento;

    const [atual] = await tx
      .select()
      .from(lancamento)
      .where(
        and(
          eq(lancamento.cartaoId, k.id),
          eq(lancamento.antesDoControle, true),
          eq(lancamento.descricao, DESCRICAO_FATURA_ANTERIOR),
          ne(lancamento.status, 'cancelado'),
          vivo(lancamento),
        ),
      );
    if (atual) {
      if (atual.faturaId && atual.faturaId !== f!.id && (await faturaPaga(tx, atual.faturaId))) {
        throw new Error('A fatura anterior já foi paga. Cancele o pagamento dela antes.');
      }
      await tx
        .update(lancamento)
        .set({
          valorCentavos: valor,
          faturaId: f!.id,
          vencimento: f!.vencimento,
          dataCompra,
          competencia: mesDe(dataCompra),
          atualizadoPor: a.usuarioId,
          atualizadoEm: new Date(),
        })
        .where(eq(lancamento.id, atual.id));
      return atual.id;
    }
    const [l] = await tx
      .insert(lancamento)
      .values({
        tipo: 'despesa',
        tipoDespesa: 'eventual',
        categoriaId: await categoriaAnterior(tx, escopo),
        descricao: DESCRICAO_FATURA_ANTERIOR,
        valorCentavos: valor,
        competencia: mesDe(dataCompra),
        vencimento: f!.vencimento,
        dataCompra,
        caixaId: k.caixaId,
        cartaoId: k.id,
        faturaId: f!.id,
        formaPagamento: 'cartao_credito',
        antesDoControle: true,
        criadoPor: a.usuarioId,
      })
      .returning({ id: lancamento.id });
    return l!.id;
  });
}

export interface FaturaAnterior {
  lancamentoId: string;
  cartaoId: string;
  valorCentavos: number;
  vencimento: string;
}

/** Faturas anteriores ao controle já registradas (uma por cartão). */
export async function faturasAnteriores(db: Db, a: Acesso): Promise<FaturaAnterior[]> {
  exigirAdministrador(a);
  const r = await db
    .select({ lancamentoId: lancamento.id, cartaoId: lancamento.cartaoId, valorCentavos: lancamento.valorCentavos, vencimento: lancamento.vencimento })
    .from(lancamento)
    .where(
      and(eq(lancamento.antesDoControle, true), eq(lancamento.descricao, DESCRICAO_FATURA_ANTERIOR), ne(lancamento.status, 'cancelado'), vivo(lancamento)),
    );
  return r.map((x) => ({ lancamentoId: x.lancamentoId, cartaoId: x.cartaoId!, valorCentavos: x.valorCentavos ?? 0, vencimento: x.vencimento }));
}
