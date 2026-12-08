/**
 * Adiantamento de viagem: dinheiro entregue a uma pessoa para gastar. Não é despesa.
 * Os gastos são despesas pagas em dinheiro, sem conta, ligadas ao adiantamento (caixa, show e centro de custo vêm dele).
 * Saldo = valor − gastos: positivo é "a devolver", negativo é "a completar". O acerto registra a devolução
 * (entra na conta) ou o complemento (sai da conta). O saldo do caixa conta a entrega e o acerto, nunca os gastos.
 */
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { adiantamento, caixa, conta, lancamento, pessoa, transacaoBancaria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { conferirCategoria, conferirShowOuCentro } from './conferir';
import { caixasDoEscopo, type Escopo } from './escopo';
import { juntarTransacoesSozinho } from './juncao';
import { mesDe, somarDias } from './regras';
import { validar } from './validar';

export interface SituacaoAdiantamento {
  id: string;
  pessoaNome: string;
  valorCentavos: number;
  gastoCentavos: number;
  saldoCentavos: number;
  situacao: 'a_devolver' | 'a_completar' | 'zerado';
  acertado: boolean;
  descricao: string;
  data: string;
  caixaId: string;
}

export interface GastoDoAdiantamento {
  id: string;
  descricao: string;
  valorCentavos: number;
  data: string;
  categoriaId: string | null;
}

const MENSAGEM_ACERTADO = 'Esse adiantamento já foi acertado.';
const MENSAGEM_CONTA = 'A conta escolhida é de outro caixa.';
const data = (mensagem: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, mensagem);
const uuidOpcional = z.uuid().nullish().or(z.literal('').transform(() => null));

const esquemaAdiantamento = z.object({
  pessoaId: z.uuid('Escolha a pessoa.'),
  caixaId: z.uuid('Escolha o caixa.'),
  contaId: z.uuid('Escolha a conta de onde saiu o dinheiro.'),
  valorCentavos: z.number().int().positive('Informe um valor maior que zero.'),
  data: data('Informe a data.'),
  descricao: z.string().trim().min(1, 'Descreva o adiantamento.'),
  eventoId: uuidOpcional,
  centroCustoId: uuidOpcional,
});

const esquemaGasto = z.object({
  descricao: z.string().trim().min(1, 'Descreva o gasto.'),
  categoriaId: z.uuid('Escolha a categoria.'),
  valorCentavos: z.number().int().positive('Informe um valor maior que zero.'),
  data: data('Informe a data do gasto.'),
});

const esquemaAcerto = z.object({
  data: data('Informe a data do acerto.'),
  contaId: z.uuid('Escolha a conta do acerto.'),
});

/** Entre as movimentações do banco ainda em aberto, liga as que casam com o adiantamento (nunca lança erro). */
async function conciliarComOBanco(db: Db, contaId: string, valoresCentavos: number[], datas: string[]) {
  try {
    const abertas = await db
      .select({ id: transacaoBancaria.id, valor: transacaoBancaria.valorCentavos, data: transacaoBancaria.data })
      .from(transacaoBancaria)
      .where(
        and(
          eq(transacaoBancaria.contaId, contaId),
          eq(transacaoBancaria.classe, 'pendente'),
          isNull(transacaoBancaria.lancamentoId),
          isNull(transacaoBancaria.repasseId),
          isNull(transacaoBancaria.adiantamentoId),
        ),
      )
      .limit(2000);
    const ids = abertas
      .filter((t) => valoresCentavos.includes(Math.abs(t.valor)) && datas.some((d) => t.data >= somarDias(d, -3) && t.data <= somarDias(d, 3)))
      .map((t) => t.id);
    if (ids.length) await juntarTransacoesSozinho(db, ids);
  } catch (e) {
    console.error('Adiantamento: não consegui conciliar com o banco.', e);
  }
}

/** Entrega o adiantamento. O dinheiro sai da conta na data, mas não é despesa. */
export async function criarAdiantamento(
  db: Db,
  a: Acesso,
  d: { pessoaId: string; caixaId: string; contaId: string; valorCentavos: number; data: string; descricao: string; eventoId?: string | null; centroCustoId?: string | null },
): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  const v = validar(esquemaAdiantamento, d);
  if (v.eventoId && v.centroCustoId) throw new Error('Escolha o show ou o centro de custo, não os dois.');
  const id = await executarComo(db, a.usuarioId, async (tx) => {
    const [cx] = await tx.select().from(caixa).where(and(eq(caixa.id, v.caixaId), eq(caixa.ativo, true)));
    if (!cx) throw new Error('Caixa não encontrado ou desativado.');
    const [p] = await tx.select({ id: pessoa.id }).from(pessoa).where(and(eq(pessoa.id, v.pessoaId), vivo(pessoa)));
    if (!p) throw new Error('Pessoa não encontrada.');
    const [ct] = await tx.select().from(conta).where(eq(conta.id, v.contaId));
    if (!ct || ct.caixaId !== v.caixaId) throw new Error(MENSAGEM_CONTA);
    await conferirShowOuCentro(tx, v.eventoId ?? null, v.centroCustoId ?? null);
    const [r] = await tx
      .insert(adiantamento)
      .values({
        pessoaId: v.pessoaId,
        caixaId: v.caixaId,
        contaId: v.contaId,
        valorCentavos: v.valorCentavos,
        data: v.data,
        descricao: v.descricao,
        eventoId: v.eventoId ?? null,
        centroCustoId: v.centroCustoId ?? null,
        criadoPor: a.usuarioId,
      })
      .returning({ id: adiantamento.id });
    return r!.id;
  });
  await conciliarComOBanco(db, v.contaId, [v.valorCentavos], [v.data]);
  return id;
}

/** Trava o adiantamento e confere que existe e ainda não foi acertado. */
async function travar(tx: Db, id: string, aceitaAcertado = false) {
  const [ad] = await tx.select().from(adiantamento).where(and(eq(adiantamento.id, id), vivo(adiantamento))).for('update');
  if (!ad) throw new Error('Adiantamento não encontrado.');
  if (ad.acertadoEm && !aceitaAcertado) throw new Error(MENSAGEM_ACERTADO);
  return ad;
}

const gastosDe = (tx: Db, id: string) =>
  tx
    .select({ total: sql<number>`coalesce(sum(${lancamento.valorCentavos}), 0)::bigint`.mapWith(Number) })
    .from(lancamento)
    .where(and(eq(lancamento.adiantamentoId, id), vivo(lancamento), sql`${lancamento.status} <> 'cancelado'`));

/** Lança um gasto: despesa paga em dinheiro, sem conta, com o caixa, o show e o centro de custo do adiantamento. */
export async function lancarGastoDoAdiantamento(
  db: Db,
  a: Acesso,
  adiantamentoId: string,
  d: { descricao: string; categoriaId: string; valorCentavos: number; data: string },
): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  const v = validar(esquemaGasto, d);
  return executarComo(db, a.usuarioId, async (tx) => {
    const ad = await travar(tx, adiantamentoId);
    const [cx] = await tx.select().from(caixa).where(eq(caixa.id, ad.caixaId));
    await conferirCategoria(tx, v.categoriaId, 'despesa', cx!.tipo);
    const [l] = await tx
      .insert(lancamento)
      .values({
        tipo: 'despesa',
        tipoDespesa: 'eventual',
        categoriaId: v.categoriaId,
        descricao: v.descricao,
        caixaId: ad.caixaId,
        eventoId: ad.eventoId,
        centroCustoId: ad.centroCustoId,
        valorCentavos: v.valorCentavos,
        competencia: mesDe(v.data),
        vencimento: v.data,
        status: 'pago',
        dataPagamento: v.data,
        contaId: null,
        formaPagamento: 'dinheiro',
        adiantamentoId: ad.id,
        criadoPor: a.usuarioId,
      })
      .returning({ id: lancamento.id });
    return l!.id;
  });
}

function situacaoDe(valor: number, gasto: number) {
  const saldo = valor - gasto;
  return { saldoCentavos: saldo, situacao: (saldo > 0 ? 'a_devolver' : saldo < 0 ? 'a_completar' : 'zerado') as SituacaoAdiantamento['situacao'] };
}

const colunasSituacao = {
  id: adiantamento.id,
  pessoaNome: pessoa.nomeCompleto,
  valorCentavos: adiantamento.valorCentavos,
  descricao: adiantamento.descricao,
  data: adiantamento.data,
  caixaId: adiantamento.caixaId,
  acertadoEm: adiantamento.acertadoEm,
  gasto: sql<number>`coalesce((select sum(l.valor_centavos) from lancamento l where l.adiantamento_id = ${adiantamento.id} and l.apagado_em is null and l.status <> 'cancelado'), 0)::bigint`.mapWith(Number),
};

type LinhaSituacao = { id: string; pessoaNome: string; valorCentavos: number; descricao: string; data: string; caixaId: string; acertadoEm: Date | null; gasto: number };
const montar = (r: LinhaSituacao): SituacaoAdiantamento => ({
  id: r.id,
  pessoaNome: r.pessoaNome,
  valorCentavos: r.valorCentavos,
  gastoCentavos: r.gasto,
  ...situacaoDe(r.valorCentavos, r.gasto),
  acertado: r.acertadoEm != null,
  descricao: r.descricao,
  data: r.data,
  caixaId: r.caixaId,
});

export async function situacaoDoAdiantamento(db: Db, a: Acesso, id: string): Promise<SituacaoAdiantamento> {
  exigir(a, 'financeiro', 'ver');
  const [r] = await db
    .select(colunasSituacao)
    .from(adiantamento)
    .innerJoin(pessoa, eq(pessoa.id, adiantamento.pessoaId))
    .where(and(eq(adiantamento.id, id), vivo(adiantamento)));
  if (!r) throw new Error('Adiantamento não encontrado.');
  return montar(r);
}

/** Adiantamentos dos caixas do escopo: os em aberto primeiro, do mais recente ao mais antigo. */
export async function listarAdiantamentos(db: Db, a: Acesso, escopo: Escopo): Promise<SituacaoAdiantamento[]> {
  exigir(a, 'financeiro', 'ver');
  const caixas = await caixasDoEscopo(db, escopo);
  if (!caixas.length) return [];
  const linhas = await db
    .select(colunasSituacao)
    .from(adiantamento)
    .innerJoin(pessoa, eq(pessoa.id, adiantamento.pessoaId))
    .where(and(inArray(adiantamento.caixaId, caixas), vivo(adiantamento)))
    .orderBy(sql`(${adiantamento.acertadoEm} is not null)`, desc(adiantamento.data), desc(adiantamento.criadoEm));
  return linhas.map(montar);
}

/** Gastos feitos com o adiantamento, do mais antigo ao mais novo. */
export async function gastosDoAdiantamento(db: Db, a: Acesso, id: string): Promise<GastoDoAdiantamento[]> {
  exigir(a, 'financeiro', 'ver');
  const r = await db
    .select({ id: lancamento.id, descricao: lancamento.descricao, valorCentavos: lancamento.valorCentavos, data: lancamento.dataPagamento, categoriaId: lancamento.categoriaId })
    .from(lancamento)
    .where(and(eq(lancamento.adiantamentoId, id), vivo(lancamento), sql`${lancamento.status} <> 'cancelado'`))
    .orderBy(asc(lancamento.dataPagamento), asc(lancamento.criadoEm));
  return r.map((g) => ({ ...g, valorCentavos: g.valorCentavos ?? 0, data: g.data ?? '' }));
}

/**
 * Acerta o adiantamento: sobra vira devolução (entra na conta), falta vira complemento (sai da conta).
 * Saldo zero só marca como acertado. Depois do acerto, não entram mais gastos.
 */
export async function acertarAdiantamento(db: Db, a: Acesso, id: string, d: { data: string; contaId: string }): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  const v = validar(esquemaAcerto, d);
  const ad = await executarComo(db, a.usuarioId, async (tx) => {
    const ad = await travar(tx, id);
    const [ct] = await tx.select().from(conta).where(eq(conta.id, v.contaId));
    if (!ct || ct.caixaId !== ad.caixaId) throw new Error(MENSAGEM_CONTA);
    const [{ total }] = (await gastosDe(tx, id)) as [{ total: number }];
    const saldo = ad.valorCentavos - total;
    await tx
      .update(adiantamento)
      .set({
        acertoTipo: saldo > 0 ? 'devolucao' : saldo < 0 ? 'complemento' : null,
        acertoValorCentavos: Math.abs(saldo),
        acertoData: v.data,
        acertoContaId: v.contaId,
        acertadoEm: new Date(),
      })
      .where(eq(adiantamento.id, id));
    return { ...ad, saldo };
  });
  if (ad.saldo !== 0) await conciliarComOBanco(db, v.contaId, [Math.abs(ad.saldo)], [v.data]);
}
