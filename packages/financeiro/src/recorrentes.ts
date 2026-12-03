import { and, asc, eq, gt, gte, isNull, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { caixa, categoria, conta, despesaModelo, lancamento } from '@djboss/db/schema';
import { escopoDoTipoCaixa } from './escopo';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { FORMAS_PAGAMENTO } from './lancamentos';
import { diaNoMes, hojeEmSaoPaulo, mesDe, ocorrenciasDoModelo, somarMeses } from './regras';
import { validar } from './validar';

export type DespesaModelo = typeof despesaModelo.$inferSelect;

/** Até onde os lançamentos recorrentes ficam gerados: o mês atual e mais 12. */
export const HORIZONTE_MESES = 12;

const data = (mensagem: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, mensagem);

export const esquemaRecorrente = z.object({
  tipo: z.enum(['fixa_mensal', 'fixa_prazo', 'parcelada', 'balao_anual'], 'Escolha o tipo de despesa.'),
  descricao: z.string().trim().min(1, 'Descreva a despesa.'),
  categoriaId: z.uuid('Escolha a categoria.'),
  subcategoriaId: z.uuid().nullish(),
  caixaId: z.uuid('Escolha o caixa.'),
  contaId: z.uuid().nullish(),
  formaPagamento: z.enum(FORMAS_PAGAMENTO, 'Escolha a forma de pagamento.'),
  valorCentavos: z.number().int().positive('Informe um valor maior que zero.').nullish(),
  diaVencimento: z.number().int().min(1, 'Dia de vencimento: de 1 a 31.').max(31, 'Dia de vencimento: de 1 a 31.'),
  mesVencimento: z.number().int().min(1).max(12).nullish(),
  inicio: data('Informe o mês de início.'),
  termino: data('Mês de término inválido.').nullish(),
  numeroParcelas: z.number().int().min(1, 'Parcelas: de 1 a 120.').max(120, 'Parcelas: de 1 a 120.').nullish(),
  chaveConfiguracao: z.string().nullish(),
});
export type NovaRecorrente = z.input<typeof esquemaRecorrente>;

function conferir(d: z.infer<typeof esquemaRecorrente>) {
  if (d.formaPagamento === 'cartao_credito') {
    throw new Error('Despesa recorrente no cartão: lance cada compra no cartão (ela entra na fatura).');
  }
  if (d.tipo === 'parcelada' && (d.valorCentavos == null || !d.numeroParcelas || d.numeroParcelas < 2)) {
    throw new Error('Parcelada precisa do valor total e de pelo menos 2 parcelas.');
  }
  if (d.tipo === 'fixa_prazo' && (!d.termino || mesDe(d.termino) < mesDe(d.inicio))) {
    throw new Error('Fixa com prazo precisa do mês de término, igual ou depois do início.');
  }
  if (d.tipo === 'balao_anual' && !d.mesVencimento) throw new Error('Balão anual precisa do mês de vencimento.');
}

const horizonte = (hoje: string) => somarMeses(mesDe(hoje), HORIZONTE_MESES);

/** Gera os lançamentos que faltam de um modelo. O índice único impede gerar o mesmo mês duas vezes. */
async function gerar(tx: Db, m: DespesaModelo, ate: string): Promise<number> {
  const ocorrencias = ocorrenciasDoModelo(m, ate);
  if (!ocorrencias.length) return 0;
  const criados = await tx
    .insert(lancamento)
    .values(
      ocorrencias.map((o) => ({
        tipo: 'despesa' as const,
        tipoDespesa: m.tipo,
        categoriaId: m.categoriaId,
        subcategoriaId: m.subcategoriaId,
        descricao: m.descricao,
        valorCentavos: o.valorCentavos,
        competencia: o.competencia,
        vencimento: o.vencimento,
        caixaId: m.caixaId,
        contaId: m.contaId,
        formaPagamento: m.formaPagamento,
        despesaModeloId: m.id,
        parcelaNumero: o.parcelaNumero ?? null,
        parcelaTotal: o.parcelaTotal ?? null,
        criadoPor: m.criadoPor,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: lancamento.id });
  return criados.length;
}

/** Cria uma despesa fixa, com prazo, parcelada ou balão anual, e já gera os lançamentos. */
export async function criarDespesaRecorrente(
  db: Db,
  acesso: Acesso,
  dados: NovaRecorrente,
  opcoes: { hoje?: string } = {},
): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaRecorrente, dados);
  conferir(d);
  const hoje = opcoes.hoje ?? hojeEmSaoPaulo();
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [cx] = await tx.select().from(caixa).where(and(eq(caixa.id, d.caixaId), eq(caixa.ativo, true)));
    if (!cx) throw new Error('Caixa não encontrado ou desativado.');
    const [cat] = await tx.select().from(categoria).where(eq(categoria.id, d.categoriaId));
    if (!cat || cat.tipo !== 'despesa') throw new Error('Escolha uma categoria de despesa.');
    if (cat.escopo !== escopoDoTipoCaixa(cx.tipo)) {
      throw new Error('Esta categoria é do outro caixa (PJ ou PF). Escolha uma categoria do mesmo caixa da despesa.');
    }
    if (d.contaId) {
      const [ct] = await tx.select().from(conta).where(eq(conta.id, d.contaId));
      if (!ct || ct.caixaId !== d.caixaId) throw new Error('A conta escolhida é de outro caixa.');
    }
    const [m] = await tx
      .insert(despesaModelo)
      .values({
        tipo: d.tipo,
        descricao: d.descricao,
        categoriaId: d.categoriaId,
        subcategoriaId: d.subcategoriaId ?? null,
        caixaId: d.caixaId,
        contaId: d.contaId ?? null,
        formaPagamento: d.formaPagamento,
        valorCentavos: d.valorCentavos ?? null,
        diaVencimento: d.diaVencimento,
        mesVencimento: d.mesVencimento ?? null,
        // Parcelada: a primeira parcela vence no mês da data informada.
        inicio: mesDe(d.inicio),
        termino: d.termino ? mesDe(d.termino) : null,
        numeroParcelas: d.tipo === 'fixa_mensal' || d.tipo === 'fixa_prazo' ? null : (d.numeroParcelas ?? 1),
        chaveConfiguracao: d.chaveConfiguracao ?? null,
        criadoPor: acesso.usuarioId,
      })
      .returning();
    await gerar(tx, m!, horizonte(hoje));
    return m!.id;
  });
}

/**
 * Completa os lançamentos de todas as despesas recorrentes ativas até o horizonte.
 * Roda no servidor (ao abrir o financeiro); pode ser chamado quantas vezes quiser.
 */
export async function sincronizarRecorrentes(db: Db, usuarioId: string, opcoes: { hoje?: string } = {}): Promise<number> {
  const ate = horizonte(opcoes.hoje ?? hojeEmSaoPaulo());
  return executarComo(db, usuarioId, async (tx) => {
    const modelos = await tx.select().from(despesaModelo).where(eq(despesaModelo.ativo, true));
    let total = 0;
    for (const m of modelos) total += await gerar(tx, m, ate);
    return total;
  });
}

export interface LinhaRecorrente extends DespesaModelo {
  categoriaNome: string;
  caixaNome: string;
}

export async function listarDespesasRecorrentes(db: Db, acesso: Acesso): Promise<LinhaRecorrente[]> {
  exigir(acesso, 'financeiro', 'ver');
  const linhas = await db
    .select({ m: despesaModelo, categoriaNome: categoria.nome, caixaNome: caixa.nome })
    .from(despesaModelo)
    .innerJoin(categoria, eq(categoria.id, despesaModelo.categoriaId))
    .innerJoin(caixa, eq(caixa.id, despesaModelo.caixaId))
    .orderBy(asc(despesaModelo.descricao));
  return (linhas as { m: DespesaModelo; categoriaNome: string; caixaNome: string }[]).map((l) => ({
    ...l.m,
    categoriaNome: l.categoriaNome,
    caixaNome: l.caixaNome,
  }));
}

/**
 * Muda o valor (e, se informado, o dia) de uma despesa recorrente. Atualiza os lançamentos
 * ainda não pagos que estão pendentes de valor ou vencem de hoje em diante. Pagos não mudam.
 */
export async function atualizarValorRecorrente(
  db: Db,
  acesso: Acesso,
  modeloId: string,
  valorCentavos: number | null,
  opcoes: { hoje?: string; dia?: number } = {},
): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const valor = validar(z.number().int().positive('Informe um valor maior que zero.').nullable(), valorCentavos);
  const dia = opcoes.dia == null ? undefined : validar(z.number().int().min(1).max(31, 'Dia de vencimento: de 1 a 31.'), opcoes.dia);
  const hoje = opcoes.hoje ?? hojeEmSaoPaulo();
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx.select().from(despesaModelo).where(eq(despesaModelo.id, modeloId));
    if (!m) throw new Error('Despesa recorrente não encontrada.');
    if (m.tipo === 'parcelada' && valor == null) throw new Error('Parcelada precisa de valor.');
    const [atualizado] = await tx
      .update(despesaModelo)
      .set({ valorCentavos: valor, ...(dia !== undefined && { diaVencimento: dia }) })
      .where(eq(despesaModelo.id, modeloId))
      .returning();

    // Valor de cada mês recalculado (parcelada e balão dividem o total).
    const porMes = new Map(
      ocorrenciasDoModelo(atualizado!, horizonte(hoje)).map((o) => [o.competencia, o] as const),
    );
    const abertos = await tx
      .select()
      .from(lancamento)
      .where(
        and(
          eq(lancamento.despesaModeloId, modeloId),
          eq(lancamento.status, 'previsto'),
          or(isNull(lancamento.valorCentavos), gte(lancamento.vencimento, hoje)),
        ),
      );
    for (const l of abertos) {
      const o = porMes.get(l.competencia);
      await tx
        .update(lancamento)
        .set({
          valorCentavos: o ? o.valorCentavos : valor,
          ...(dia !== undefined && { vencimento: diaNoMes(l.competencia, dia) }),
          atualizadoPor: acesso.usuarioId,
          atualizadoEm: new Date(),
        })
        .where(eq(lancamento.id, l.id));
    }
    await gerar(tx, atualizado!, horizonte(hoje));
  });
}

/** Valor financiado de uma dívida (parcelada, com prazo ou balão). Vazio apaga. Serve para calcular os juros. */
export async function definirValorFinanciado(db: Db, acesso: Acesso, modeloId: string, valorCentavos: number | null): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const valor = validar(z.number().int().positive('Informe um valor maior que zero.').nullable(), valorCentavos);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx.update(despesaModelo).set({ valorFinanciadoCentavos: valor }).where(eq(despesaModelo.id, modeloId)).returning({ id: despesaModelo.id });
    if (!m) throw new Error('Dívida não encontrada.');
  });
}

/** Encerra a despesa: o último mês continua; os seguintes são cancelados com motivo. */
export async function encerrarDespesaRecorrente(db: Db, acesso: Acesso, modeloId: string, ultimoMes: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const fim = mesDe(validar(data('Informe o último mês.'), ultimoMes));
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx.select().from(despesaModelo).where(eq(despesaModelo.id, modeloId));
    if (!m) throw new Error('Despesa recorrente não encontrada.');
    await tx.update(despesaModelo).set({ ativo: false, termino: fim }).where(eq(despesaModelo.id, modeloId));
    await tx
      .update(lancamento)
      .set({
        status: 'cancelado',
        motivoCancelamento: `Despesa recorrente encerrada em ${fim.slice(5, 7)}/${fim.slice(0, 4)}.`,
        canceladoEm: new Date(),
        canceladoPor: acesso.usuarioId,
      })
      .where(
        and(
          eq(lancamento.despesaModeloId, modeloId),
          ne(lancamento.status, 'cancelado'),
          ne(lancamento.status, 'pago'),
          gt(lancamento.competencia, fim),
        ),
      );
  });
}
