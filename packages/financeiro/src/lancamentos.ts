import { aliasedTable, and, asc, desc, eq, inArray, like, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import {
  anexo,
  caixa,
  cartao,
  categoria,
  centroCusto,
  cliente,
  conta,
  cupom,
  etiqueta,
  evento,
  fatura,
  juncao,
  lancamento,
  lancamentoDivisao,
  lancamentoEtiqueta,
  pessoa,
  subcategoria,
  transacaoBancaria,
} from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { escopoDoTipoCaixa, tiposDoEscopo, type Escopo } from './escopo';

import { conferirCategoria, conferirShowOuCentro, ERRO_ESCOPO } from './conferir';
import {
  diaNoMes,
  dividirEmParcelas,
  faturaDaCompra,
  hojeEmSaoPaulo,
  mesDe,
  somarMeses,
  statusExibido,
  type StatusExibido,
} from './regras';
import { validar } from './validar';
import { esquemaRateio, gravarRateio, reajustarRateio, temRateio } from './rateio';

export type Lancamento = typeof lancamento.$inferSelect;
export type Divisao = typeof lancamentoDivisao.$inferSelect;
export type Anexo = typeof anexo.$inferSelect;

export const FORMAS_PAGAMENTO = [
  'pix',
  'boleto',
  'transferencia_bancaria',
  'dinheiro',
  'cartao_debito',
  'cartao_credito',
  'debito_automatico',
] as const;
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number];

export const NOMES_FORMA: Record<FormaPagamento, string> = {
  pix: 'Pix',
  boleto: 'Boleto',
  transferencia_bancaria: 'Transferência bancária',
  dinheiro: 'Dinheiro',
  cartao_debito: 'Cartão de débito',
  cartao_credito: 'Cartão de crédito',
  debito_automatico: 'Débito automático',
};

const data = (mensagem: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, mensagem);
const uuidOpcional = z.uuid().nullish().or(z.literal('').transform(() => null));
const forma = z.enum(FORMAS_PAGAMENTO, 'Escolha a forma de pagamento.');

const esquemaDivisao = z
  .array(
    z.object({
      integrante: z.string().trim().min(1, 'Informe o nome de quem divide.'),
      percentualBp: z.number().int().min(1).max(10000).optional(),
      valorCentavos: z.number().int().positive().optional(),
    }),
  )
  .optional();

export const esquemaLancamento = z.object({
  tipo: z.enum(['receita', 'despesa'], 'Escolha receita ou despesa.'),
  descricao: z.string().trim().min(1, 'Descreva o lançamento.'),
  categoriaId: z.uuid('Escolha a categoria.'),
  subcategoriaId: uuidOpcional,
  valorCentavos: z.number().int().positive('Informe um valor maior que zero.').nullish(),
  vencimento: data('Informe a data de vencimento.'),
  competencia: data('Competência inválida.').optional(),
  pago: z.boolean().optional(),
  dataPagamento: data('Informe a data do pagamento.').optional(),
  caixaId: z.uuid('Escolha o caixa.'),
  contaId: uuidOpcional,
  cartaoId: uuidOpcional,
  dataCompra: data('Informe a data da compra.').optional(),
  parcelas: z.number().int().min(1, 'Parcelas: de 1 a 48.').max(48, 'Parcelas: de 1 a 48.').optional(),
  formaPagamento: forma,
  clienteId: uuidOpcional,
  /** Show ligado (custo do show ou receita do show). */
  eventoId: uuidOpcional,
  /** Centro de custo (Carro, Estúdio, turnê): no lugar do show, não junto. */
  centroCustoId: uuidOpcional,
  /** Dividir entre shows/centros de custo (o show direto fica vazio). Na compra parcelada, vale para cada parcela. */
  rateio: esquemaRateio.optional(),
  tipoDespesa: z.enum(['eventual', 'por_evento']).optional(),
  observacoes: z.string().trim().optional(),
  etiquetas: z.array(z.string()).optional(),
  divisao: esquemaDivisao,
  chaveOffline: z.string().trim().min(8).max(100).optional(),
  /** Reembolso: pessoa que pagou do próprio bolso. A despesa fica prevista (a reembolsar), sem conta. */
  pagoPorPessoaId: uuidOpcional,
});
export type NovoLancamento = z.input<typeof esquemaLancamento>;

const ehViolacaoUnica = (e: unknown) => {
  const erro = e as { code?: string; cause?: { code?: string } };
  return erro.code === '23505' || erro.cause?.code === '23505';
};

const mesAno = (mes: string) => `${mes.slice(5, 7)}/${mes.slice(0, 4)}`;

/** Fatura já tem pagamento ativo? */
async function pagamentoDaFatura(tx: Db, faturaId: string) {
  const [p] = await tx
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.faturaPagaId, faturaId), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
  return p;
}

async function idsPorChaveOffline(tx: Db, chave: string): Promise<string[]> {
  const linhas = await tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(or(eq(lancamento.chaveOffline, chave), like(lancamento.chaveOffline, `${chave}#%`)))
    .orderBy(asc(lancamento.parcelaNumero), asc(lancamento.criadoEm));
  return linhas.map((l) => l.id);
}

function conferirDivisao(divisao: NonNullable<z.infer<typeof esquemaDivisao>>, valor: number | null | undefined) {
  for (const d of divisao) {
    if ((d.percentualBp == null) === (d.valorCentavos == null)) {
      throw new Error('Em cada divisão, informe percentual ou valor (um dos dois).');
    }
  }
  const percentual = divisao.reduce((s, d) => s + (d.percentualBp ?? 0), 0);
  if (percentual > 10000) throw new Error('A divisão passa de 100%.');
  const fixo = divisao.reduce((s, d) => s + (d.valorCentavos ?? 0), 0);
  if (fixo > 0 && valor != null && fixo > valor) throw new Error('A divisão passa do valor do lançamento.');
}

async function guardarEtiquetas(tx: Db, ids: string[], nomes: string[] | undefined) {
  const unicos = [...new Set((nomes ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean))];
  for (const nome of unicos) {
    await tx.insert(etiqueta).values({ nome }).onConflictDoNothing();
    const [e] = await tx.select().from(etiqueta).where(eq(etiqueta.nome, nome));
    for (const id of ids) await tx.insert(lancamentoEtiqueta).values({ lancamentoId: id, etiquetaId: e!.id }).onConflictDoNothing();
  }
}

/** Busca ou cria a fatura do cartão naquele mês. */
async function faturaDoMes(tx: Db, cartaoId: string, dados: ReturnType<typeof faturaDaCompra>) {
  await tx.insert(fatura).values({ cartaoId, ...dados }).onConflictDoNothing();
  const [f] = await tx
    .select()
    .from(fatura)
    .where(and(eq(fatura.cartaoId, cartaoId), eq(fatura.mesReferencia, dados.mesReferencia)));
  return f!;
}

/**
 * Lança receita ou despesa (também compra no cartão, à vista ou parcelada).
 * Com chave offline, reenviar o mesmo lançamento devolve o que já existe, sem duplicar.
 * `interno.cupomId`: só para o próprio pacote (confirmação de cupom), fora do esquema público.
 */
export async function criarLancamento(
  db: Db,
  acesso: Acesso,
  dados: NovoLancamento,
  interno: { cupomId?: string } = {},
): Promise<{ ids: string[]; jaExistia: boolean }> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaLancamento, dados);

  if (d.chaveOffline) {
    const existentes = await idsPorChaveOffline(db, d.chaveOffline);
    if (existentes.length) return { ids: existentes, jaExistia: true };
  }
  if (d.tipo === 'receita' && d.valorCentavos == null) throw new Error('Receita precisa de valor.');
  if (d.divisao?.length) conferirDivisao(d.divisao, d.valorCentavos);
  if (d.eventoId && d.centroCustoId) throw new Error('Escolha o show ou o centro de custo, não os dois.');
  if (d.pagoPorPessoaId) {
    if (d.tipo !== 'despesa') throw new Error('Só despesa pode ser paga por outra pessoa.');
    if (d.cartaoId) throw new Error('Compra no cartão não pode ser paga por outra pessoa.');
  }
  const rateio = d.rateio?.destinos.length ? d.rateio : undefined;
  if (rateio && (d.parcelas ?? 1) > 1 && rateio.modo === 'manual' && rateio.destinos.some((x) => x.valorCentavos != null)) {
    throw new Error('Numa compra parcelada, divida em partes iguais, pelo cachê ou por percentual.');
  }

  try {
    const ids = await executarComo(db, acesso.usuarioId, async (tx) => {
      const [cx] = await tx.select().from(caixa).where(and(eq(caixa.id, d.caixaId), eq(caixa.ativo, true)));
      if (!cx) throw new Error('Caixa não encontrado ou desativado.');
      await conferirCategoria(tx, d.categoriaId, d.tipo, cx.tipo);
      if (d.pagoPorPessoaId) {
        const [p] = await tx.select({ id: pessoa.id }).from(pessoa).where(and(eq(pessoa.id, d.pagoPorPessoaId), vivo(pessoa)));
        if (!p) throw new Error('Pessoa não encontrada.');
      }
      if (d.contaId && !d.pagoPorPessoaId) {
        const [ct] = await tx.select().from(conta).where(eq(conta.id, d.contaId));
        if (!ct || ct.caixaId !== d.caixaId) throw new Error('A conta escolhida é de outro caixa.');
      }
      await conferirShowOuCentro(tx, d.eventoId ?? null, d.centroCustoId ?? null);

      const comum = {
        tipo: d.tipo,
        tipoDespesa: d.tipo === 'despesa' ? (d.tipoDespesa ?? 'eventual') : null,
        categoriaId: d.categoriaId,
        subcategoriaId: d.subcategoriaId ?? null,
        descricao: d.descricao,
        caixaId: d.caixaId,
        clienteId: d.clienteId ?? null,
        eventoId: rateio ? null : (d.eventoId ?? null),
        centroCustoId: rateio ? null : (d.centroCustoId ?? null),
        observacoes: d.observacoes || null,
        cupomId: interno.cupomId ?? null,
        criadoPor: acesso.usuarioId,
      };

      let criados: string[];
      if (d.cartaoId) {
        if (d.tipo !== 'despesa') throw new Error('No cartão só entram despesas.');
        if (d.valorCentavos == null) throw new Error('Compra no cartão precisa de valor.');
        const [k] = await tx.select().from(cartao).where(and(eq(cartao.id, d.cartaoId), eq(cartao.ativo, true)));
        if (!k) throw new Error('Cartão não encontrado ou desativado.');
        if (k.caixaId !== d.caixaId) throw new Error('O cartão é de outro caixa. Cartão PJ fica no caixa PJ; cartão PF, no caixa PF.');

        const compra = d.dataCompra ?? d.vencimento;
        const n = d.parcelas ?? 1;
        const valores = dividirEmParcelas(d.valorCentavos, n);
        criados = [];
        for (let i = 0; i < n; i++) {
          const dataParcela = diaNoMes(somarMeses(mesDe(compra), i), Number(compra.slice(8, 10)));
          const f = await faturaDoMes(tx, k.id, faturaDaCompra(dataParcela, k));
          if (await pagamentoDaFatura(tx, f.id)) {
            throw new Error(
              `A fatura de ${mesAno(f.mesReferencia)} já foi paga. Cancele o pagamento dela antes de incluir esta compra.`,
            );
          }
          const [l] = await tx
            .insert(lancamento)
            .values({
              ...comum,
              valorCentavos: valores[i]!,
              competencia: mesDe(dataParcela),
              vencimento: f.vencimento,
              dataCompra: dataParcela,
              cartaoId: k.id,
              faturaId: f.id,
              formaPagamento: 'cartao_credito',
              parcelaNumero: n > 1 ? i + 1 : null,
              parcelaTotal: n > 1 ? n : null,
              chaveOffline: d.chaveOffline ? (i === 0 ? d.chaveOffline : `${d.chaveOffline}#${i + 1}`) : null,
            })
            .returning({ id: lancamento.id });
          criados.push(l!.id);
        }
      } else {
        if (d.formaPagamento === 'cartao_credito') throw new Error('Para cartão de crédito, escolha o cartão.');
        // Pago por outra pessoa: fica previsto (a reembolsar), sem conta e sem data de pagamento.
        const pagoPor = d.pagoPorPessoaId ?? null;
        const pago = !pagoPor && Boolean(d.pago);
        if (pago && d.valorCentavos == null) throw new Error('Informe o valor antes de marcar como pago.');
        const [l] = await tx
          .insert(lancamento)
          .values({
            ...comum,
            valorCentavos: d.valorCentavos ?? null,
            competencia: d.competencia ? mesDe(d.competencia) : mesDe(d.vencimento),
            vencimento: d.vencimento,
            status: pago ? 'pago' : 'previsto',
            dataPagamento: pago ? (d.dataPagamento ?? d.vencimento) : null,
            contaId: pagoPor ? null : (d.contaId ?? null),
            pagoPorPessoaId: pagoPor,
            formaPagamento: d.formaPagamento,
            chaveOffline: d.chaveOffline ?? null,
          })
          .returning({ id: lancamento.id });
        criados = [l!.id];
      }

      if (d.divisao?.length) {
        await tx.insert(lancamentoDivisao).values(
          d.divisao.map((x) => ({
            lancamentoId: criados[0]!,
            integrante: x.integrante,
            percentualBp: x.percentualBp ?? null,
            valorCentavos: x.valorCentavos ?? null,
          })),
        );
      }
      if (rateio) {
        for (const id of criados) {
          const [l] = await tx.select().from(lancamento).where(eq(lancamento.id, id));
          await gravarRateio(tx, acesso.usuarioId, l!, rateio.destinos, rateio.modo);
        }
      }
      await guardarEtiquetas(tx, criados, d.etiquetas);
      return criados;
    });
    return { ids, jaExistia: false };
  } catch (e) {
    // Dois envios do mesmo lançamento offline ao mesmo tempo: devolve o que ficou gravado.
    if (d.chaveOffline && ehViolacaoUnica(e)) {
      const existentes = await idsPorChaveOffline(db, d.chaveOffline);
      if (existentes.length) return { ids: existentes, jaExistia: true };
    }
    throw e;
  }
}

const esquemaTransferencia = z.object({
  caixaOrigemId: z.uuid('Escolha o caixa de origem.'),
  caixaDestinoId: z.uuid('Escolha o caixa de destino.'),
  contaOrigemId: uuidOpcional,
  contaDestinoId: uuidOpcional,
  valorCentavos: z.number().int().positive('Informe um valor maior que zero.'),
  data: data('Informe a data.'),
  formaPagamento: forma,
  descricao: z.string().trim().optional(),
  observacoes: z.string().trim().optional(),
  chaveOffline: z.string().trim().min(8).max(100).optional(),
});

/** Transferência entre caixas: um único lançamento explícito; não é receita nem despesa. */
export async function criarTransferencia(
  db: Db,
  acesso: Acesso,
  dados: z.input<typeof esquemaTransferencia>,
): Promise<{ ids: string[]; jaExistia: boolean }> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaTransferencia, dados);
  if (d.caixaOrigemId === d.caixaDestinoId) throw new Error('Escolha caixas diferentes para transferir.');
  if (d.chaveOffline) {
    const existentes = await idsPorChaveOffline(db, d.chaveOffline);
    if (existentes.length) return { ids: existentes, jaExistia: true };
  }
  const id = await executarComo(db, acesso.usuarioId, async (tx) => {
    const caixas = await tx.select().from(caixa).where(inArray(caixa.id, [d.caixaOrigemId, d.caixaDestinoId]));
    const origem = caixas.find((c) => c.id === d.caixaOrigemId);
    const destino = caixas.find((c) => c.id === d.caixaDestinoId);
    if (!origem?.ativo || !destino?.ativo) throw new Error('Caixa não encontrado ou desativado.');
    const [l] = await tx
      .insert(lancamento)
      .values({
        tipo: 'transferencia',
        descricao: d.descricao || `Transferência de ${origem.nome} para ${destino.nome}`,
        valorCentavos: d.valorCentavos,
        competencia: mesDe(d.data),
        vencimento: d.data,
        dataPagamento: d.data,
        status: 'pago',
        caixaId: origem.id,
        contaId: d.contaOrigemId ?? null,
        caixaDestinoId: destino.id,
        contaDestinoId: d.contaDestinoId ?? null,
        formaPagamento: d.formaPagamento,
        observacoes: d.observacoes || null,
        chaveOffline: d.chaveOffline ?? null,
        criadoPor: acesso.usuarioId,
      })
      .returning({ id: lancamento.id });
    return l!.id;
  });
  return { ids: [id], jaExistia: false };
}

async function carregar(tx: Db, id: string): Promise<Lancamento> {
  const [l] = await tx.select().from(lancamento).where(and(eq(lancamento.id, id), vivo(lancamento)));
  if (!l) throw new Error('Lançamento não encontrado.');
  return l;
}

/** Informa o valor de um lançamento (por exemplo, um item que estava pendente de valor). */
export async function informarValor(db: Db, acesso: Acesso, id: string, valorCentavos: number): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const v = validar(z.number().int().positive('Informe um valor maior que zero.'), valorCentavos);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const l = await carregar(tx, id);
    if (l.status === 'cancelado') throw new Error('Lançamento cancelado não pode ser alterado.');
    if (l.cartaoId) throw new Error('Para mudar o valor de uma compra no cartão, cancele e lance de novo.');
    await tx
      .update(lancamento)
      .set({ valorCentavos: v, atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() })
      .where(eq(lancamento.id, id));
  });
}

export async function marcarComoPago(
  db: Db,
  acesso: Acesso,
  id: string,
  dados: { dataPagamento: string; valorCentavos?: number; contaId?: string | null },
): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const dataPagamento = validar(data('Informe a data do pagamento.'), dados.dataPagamento);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const l = await carregar(tx, id);
    if (l.status === 'cancelado') throw new Error('Lançamento cancelado não pode ser pago.');
    if (l.cartaoId) throw new Error('Compras no cartão são pagas junto com a fatura.');
    const valor = dados.valorCentavos ?? l.valorCentavos;
    if (valor == null) throw new Error('Informe o valor antes de marcar como pago.');
    await tx
      .update(lancamento)
      .set({
        status: 'pago',
        valorCentavos: valor,
        dataPagamento,
        contaId: dados.contaId === undefined ? l.contaId : dados.contaId,
        atualizadoPor: acesso.usuarioId,
        atualizadoEm: new Date(),
      })
      .where(eq(lancamento.id, id));
    if (valor !== l.valorCentavos) await reajustarRateio(tx, id, l.valorCentavos, valor);
  });
}

const esquemaEdicao = z.object({
  descricao: z.string().trim().min(1, 'Descreva o lançamento.').optional(),
  categoriaId: z.uuid().optional(),
  subcategoriaId: uuidOpcional,
  valorCentavos: z.number().int().positive('Informe um valor maior que zero.').nullish(),
  vencimento: data('Data de vencimento inválida.').optional(),
  observacoes: z.string().trim().optional(),
});

/** Corrige dados de um lançamento. A auditoria guarda o antes e o depois. */
export async function editarLancamento(db: Db, acesso: Acesso, id: string, dados: z.input<typeof esquemaEdicao>): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaEdicao, dados);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const l = await carregar(tx, id);
    if (l.status === 'cancelado') throw new Error('Lançamento cancelado não pode ser alterado.');
    if (l.cartaoId && (d.valorCentavos !== undefined || d.vencimento)) {
      throw new Error('Valor e data de compra no cartão não mudam: cancele e lance de novo.');
    }
    if (l.tipo !== 'despesa' && d.valorCentavos === null) throw new Error('Este lançamento precisa de valor.');
    if (l.status === 'pago' && d.valorCentavos === null) throw new Error('Lançamento pago precisa de valor.');
    if (d.valorCentavos === null && (await temRateio(tx, id))) {
      throw new Error('Este gasto está dividido entre shows: ele precisa de valor.');
    }
    if (d.categoriaId) {
      const [cat] = await tx.select().from(categoria).where(eq(categoria.id, d.categoriaId));
      if (!cat || cat.tipo !== l.tipo) throw new Error('Categoria incompatível com o lançamento.');
      const [cx] = await tx.select({ tipo: caixa.tipo }).from(caixa).where(eq(caixa.id, l.caixaId));
      if (cx && cat.escopo !== escopoDoTipoCaixa(cx.tipo)) throw new Error(ERRO_ESCOPO);
    }
    await tx
      .update(lancamento)
      .set({
        ...(d.descricao !== undefined && { descricao: d.descricao }),
        ...(d.categoriaId !== undefined && { categoriaId: d.categoriaId }),
        ...(d.subcategoriaId !== undefined && { subcategoriaId: d.subcategoriaId }),
        ...(d.valorCentavos !== undefined && { valorCentavos: d.valorCentavos }),
        ...(d.vencimento !== undefined && { vencimento: d.vencimento }),
        ...(d.observacoes !== undefined && { observacoes: d.observacoes || null }),
        atualizadoPor: acesso.usuarioId,
        atualizadoEm: new Date(),
      })
      .where(eq(lancamento.id, id));
    // O valor mudou: as partes do rateio acompanham, na mesma proporção.
    if (d.valorCentavos != null && d.valorCentavos !== l.valorCentavos) await reajustarRateio(tx, id, l.valorCentavos, d.valorCentavos);
  });
}

async function conciliadoComExtrato(tx: Db, id: string): Promise<boolean> {
  const [t] = await tx.select({ id: transacaoBancaria.id }).from(transacaoBancaria).where(eq(transacaoBancaria.lancamentoId, id));
  return Boolean(t);
}

const esquemaDatas = z.object({
  competencia: data('Data de competência inválida.').optional(),
  vencimento: data('Data de vencimento inválida.').optional(),
  dataPagamento: data('Data de pagamento inválida.').optional(),
});

/**
 * Corrige as datas de um lançamento: o previsto muda competência e vencimento; o pago muda só a data
 * do pagamento. Recebimento de quarta, conciliação com o extrato, compra no cartão, pagamento de fatura, lançamento
 * recebido antes do controle e vencimento de despesa fixa/cachê de show têm regras próprias.
 */
export async function editarDatas(
  db: Db,
  acesso: Acesso,
  id: string,
  dados: { competencia?: string; vencimento?: string; dataPagamento?: string },
): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaDatas, dados);
  if (!d.competencia && !d.vencimento && !d.dataPagamento) throw new Error('Informe a data que quer mudar.');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const l = await carregar(tx, id);
    if (l.status === 'cancelado') throw new Error('Lançamento cancelado não pode ser alterado.');
    if (l.antesDoControle) throw new Error('Este valor foi recebido antes do início do controle. As datas dele não mudam.');
    if (l.cartaoId) throw new Error('Compra no cartão: valor e datas não mudam. Cancele e lance de novo.');
    if (l.faturaPagaId) throw new Error('Pagamento de fatura: cancele o pagamento e pague de novo na data certa.');
    if (l.status === 'pago' && (d.vencimento || d.competencia)) throw new Error('Este lançamento já foi pago: só a data do pagamento muda.');
    if (d.dataPagamento && l.repasseId) throw new Error('Este lançamento está num recebimento de quarta. Cancele o recebimento antes de mudar a data.');
    if (d.dataPagamento && (await conciliadoComExtrato(tx, id))) {
      throw new Error('Este lançamento está conciliado com o extrato. Desfaça a conciliação antes de mudar a data.');
    }
    if (l.status !== 'pago' && d.dataPagamento) throw new Error('Este lançamento ainda não foi pago: ele só tem vencimento e competência.');
    if (l.origemEvento && l.status !== 'pago' && (d.vencimento || d.competencia)) {
      throw new Error('As datas vêm do show. Corrija a data (ou as parcelas) no show.');
    }
    if (l.despesaModeloId && d.competencia && mesDe(d.competencia) !== l.competencia) {
      throw new Error('Despesa fixa: a competência segue o mês dela. Mude só o vencimento.');
    }
    try {
      await tx
        .update(lancamento)
        .set({
          ...(d.competencia && { competencia: mesDe(d.competencia) }),
          ...(d.vencimento && { vencimento: d.vencimento }),
          ...(d.dataPagamento && { dataPagamento: d.dataPagamento }),
          atualizadoPor: acesso.usuarioId,
          atualizadoEm: new Date(),
        })
        .where(eq(lancamento.id, id));
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new Error('Já existe um lançamento deste mês para essa despesa fixa.');
      throw e;
    }
  });
}

/** Cancela com motivo. Nada é apagado. Cancelar o pagamento de uma fatura a reabre. */
export async function cancelarLancamento(db: Db, acesso: Acesso, id: string, motivo: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const m = validar(z.string().trim().min(1, 'Informe o motivo do cancelamento.'), motivo ?? '');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const l = await carregar(tx, id);
    if (l.status === 'cancelado') throw new Error('Este lançamento já está cancelado.');
    if (l.faturaId && (await pagamentoDaFatura(tx, l.faturaId))) {
      throw new Error('A fatura desta compra já foi paga. Cancele o pagamento da fatura antes.');
    }
    await tx
      .update(lancamento)
      .set({ status: 'cancelado', motivoCancelamento: m, canceladoEm: new Date(), canceladoPor: acesso.usuarioId })
      .where(eq(lancamento.id, id));
    // Os ajustes (juros, multa...) da parcela cancelada também saem.
    await tx
      .update(lancamento)
      .set({ status: 'cancelado', motivoCancelamento: `Parcela de origem cancelada: ${m}`, canceladoEm: new Date(), canceladoPor: acesso.usuarioId })
      .where(and(eq(lancamento.ajusteDeId, id), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
    if (l.tipo === 'pagamento_fatura' && l.faturaPagaId) {
      await tx
        .update(lancamento)
        .set({ status: 'previsto', dataPagamento: null, atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() })
        .where(and(eq(lancamento.faturaId, l.faturaPagaId), eq(lancamento.status, 'pago'), vivo(lancamento)));
    }
  });
}

// ---------------------------------------------------------------------------
// Faturas
// ---------------------------------------------------------------------------

export interface ResumoFatura {
  id: string;
  cartaoId: string;
  mesReferencia: string;
  fechamento: string;
  vencimento: string;
  totalCentavos: number;
  quantidadeCompras: number;
  paga: boolean;
  pagamentoId: string | null;
  dataPagamento: string | null;
}

export async function faturasDoCartao(db: Db, acesso: Acesso, cartaoId: string): Promise<ResumoFatura[]> {
  exigir(acesso, 'financeiro', 'ver');
  const pagamento = aliasedTable(lancamento, 'pagamento');
  const linhas = await db
    .select({
      id: fatura.id,
      cartaoId: fatura.cartaoId,
      mesReferencia: fatura.mesReferencia,
      fechamento: fatura.fechamento,
      vencimento: fatura.vencimento,
      totalCentavos: sql<number>`coalesce((select sum(c.valor_centavos) from lancamento c where c.fatura_id = ${fatura.id} and c.status <> 'cancelado' and c.apagado_em is null), 0)`.mapWith(Number),
      quantidadeCompras: sql<number>`(select count(*) from lancamento c where c.fatura_id = ${fatura.id} and c.status <> 'cancelado' and c.apagado_em is null)`.mapWith(Number),
      pagamentoId: pagamento.id,
      dataPagamento: pagamento.dataPagamento,
    })
    .from(fatura)
    .leftJoin(pagamento, and(eq(pagamento.faturaPagaId, fatura.id), ne(pagamento.status, 'cancelado'), vivo(pagamento)))
    .where(eq(fatura.cartaoId, cartaoId))
    .orderBy(desc(fatura.mesReferencia));
  return linhas.map((f) => ({ ...f, paga: f.pagamentoId != null }));
}

const esquemaPagamentoFatura = z.object({
  faturaId: z.uuid(),
  dataPagamento: data('Informe a data do pagamento.'),
  formaPagamento: forma,
  contaId: uuidOpcional,
  chaveOffline: z.string().trim().min(8).max(100).optional(),
});

/**
 * Paga a fatura inteira. O pagamento sai do caixa do cartão e nunca entra como despesa
 * (as compras já contaram uma a uma). Uma fatura só pode ter um pagamento ativo.
 */
export async function pagarFatura(db: Db, acesso: Acesso, dados: z.input<typeof esquemaPagamentoFatura>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaPagamentoFatura, dados);
  if (d.formaPagamento === 'cartao_credito') throw new Error('Fatura não pode ser paga com cartão de crédito.');
  try {
    return await executarComo(db, acesso.usuarioId, async (tx) => {
      const [f] = await tx.select().from(fatura).where(eq(fatura.id, d.faturaId));
      if (!f) throw new Error('Fatura não encontrada.');
      if (await pagamentoDaFatura(tx, f.id)) throw new Error('Esta fatura já foi paga.');
      const [k] = await tx.select().from(cartao).where(eq(cartao.id, f.cartaoId));
      const [{ total }] = (await tx
        .select({ total: sql<number>`coalesce(sum(${lancamento.valorCentavos}), 0)`.mapWith(Number) })
        .from(lancamento)
        .where(and(eq(lancamento.faturaId, f.id), ne(lancamento.status, 'cancelado'), vivo(lancamento)))) as [{ total: number }];
      if (total <= 0) throw new Error('A fatura não tem compras para pagar.');
      const [p] = await tx
        .insert(lancamento)
        .values({
          tipo: 'pagamento_fatura',
          descricao: `Fatura ${k!.apelido} ${mesAno(f.mesReferencia)}`,
          valorCentavos: total,
          competencia: f.mesReferencia,
          vencimento: f.vencimento,
          dataPagamento: d.dataPagamento,
          status: 'pago',
          caixaId: k!.caixaId,
          contaId: d.contaId ?? null,
          faturaPagaId: f.id,
          formaPagamento: d.formaPagamento,
          chaveOffline: d.chaveOffline ?? null,
          criadoPor: acesso.usuarioId,
        })
        .returning({ id: lancamento.id });
      await tx
        .update(lancamento)
        .set({ status: 'pago', dataPagamento: d.dataPagamento, atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() })
        .where(and(eq(lancamento.faturaId, f.id), eq(lancamento.status, 'previsto'), vivo(lancamento)));
      return p!.id;
    });
  } catch (e) {
    if (ehViolacaoUnica(e)) throw new Error('Esta fatura já foi paga.');
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

export interface LinhaLancamento extends Lancamento {
  statusExibido: StatusExibido;
  categoriaNome: string | null;
  subcategoriaNome: string | null;
  caixaNome: string;
  caixaDestinoNome: string | null;
  cartaoApelido: string | null;
  contaApelido: string | null;
  ultimosDigitos: string | null;
  // Campos do LancamentoDetalhado para compatibilidade
  ajustes?: Lancamento[];
  divisao?: typeof lancamentoDivisao.$inferSelect[];
  etiquetas?: string[];
  anexos?: typeof anexo.$inferSelect[];
  totalPagoCentavos?: number | null;
  datasTravadas?: boolean;
  cupomCaminho?: string | null;
  origem?: OrigemLancamento;
  transacaoId?: string | null;
  centroCustoNome?: string | null;
  clienteNome?: string | null;
  pagoPorPessoaNome?: string | null;
  lidoEm?: Date | string | null;
  modelo?: string | null;
  tokensUsados?: number;
}

export interface FiltrosLancamento {
  /** Mês de competência (AAAA-MM-01). */
  mes?: string;
  /** Intervalo de competência (meses AAAA-MM-01, inclusive). */
  de?: string;
  ate?: string;
  /** Só os caixas do PJ ou do PF. */
  escopo?: Escopo;
  caixaId?: string;
  tipo?: Lancamento['tipo'];
  status?: StatusExibido;
  busca?: string;
  /** Compras de uma fatura (de qualquer mês de competência). */
  faturaId?: string;
  hoje?: string;
}

export async function listarLancamentos(db: Db, acesso: Acesso, filtros: FiltrosLancamento): Promise<LinhaLancamento[]> {
  exigir(acesso, 'financeiro', 'ver');
  const condicoes = and(
    filtros.mes ? eq(lancamento.competencia, mesDe(filtros.mes)) : undefined,
    filtros.de ? sql`${lancamento.competencia} >= ${mesDe(filtros.de)}` : undefined,
    filtros.ate ? sql`${lancamento.competencia} <= ${mesDe(filtros.ate)}` : undefined,
    filtros.escopo
      ? (() => {
          const tipos = sql.join(
            tiposDoEscopo(filtros.escopo).map((t) => sql`${t}`),
            sql`, `,
          );
          // Transferência que chega neste caixa também aparece (ela mexe no saldo dele).
          return sql`(${lancamento.caixaId} in (select id from caixa where tipo::text in (${tipos}))
            or ${lancamento.caixaDestinoId} in (select id from caixa where tipo::text in (${tipos})))`;
        })()
      : undefined,
    filtros.caixaId ? or(eq(lancamento.caixaId, filtros.caixaId), eq(lancamento.caixaDestinoId, filtros.caixaId)) : undefined,
    filtros.tipo ? eq(lancamento.tipo, filtros.tipo) : undefined,
    filtros.faturaId ? eq(lancamento.faturaId, filtros.faturaId) : undefined,
    filtros.busca ? sql`${lancamento.descricao} ilike ${'%' + filtros.busca.replace(/[%_\\]/g, '') + '%'}` : undefined,
  );
  const resultado = await buscar(db, condicoes, filtros.hoje ?? hojeEmSaoPaulo());
  return filtros.status ? resultado.filter((l) => l.statusExibido === filtros.status) : resultado;
}

export type OrigemLancamento =
  | 'manual'
  | 'cupom'
  | 'extrato'
  | 'open_finance'
  | 'system_one'
  | 'crm'
  | 'recorrencia'
  | 'ajuste'
  | 'adiantamento';

export interface LancamentoDetalhado extends LinhaLancamento {
  divisao: Divisao[];
  etiquetas: string[];
  anexos: Anexo[];
  /** Juros, multa, desconto e correção desta parcela (ativos). */
  ajustes: Lancamento[];
  /** Valor base + ajustes. Null enquanto a parcela está sem valor. */
  totalPagoCentavos: number | null;
  /** Está em recebimento de quarta ou conciliado com o extrato: a data de pagamento não muda aqui. */
  datasTravadas: boolean;
  /** Foto do cupom ligado (cupomId), quando ela não está entre os anexos (ex.: cupom juntado a um lançamento que já existia). */
  cupomCaminho: string | null;
  /** Origem do lançamento, derivada dos vínculos. */
  origem: OrigemLancamento;
  /** ID da transação bancária ligada (para conciliação). */
  transacaoId: string | null;
  /** Nome do centro de custo (para exibição). */
  centroCustoNome: string | null;
  /** Nome do cliente (para exibição). */
  clienteNome: string | null;
  /** Nome da pessoa que pagou (reembolso). */
  pagoPorPessoaNome: string | null;
}

export async function obterLancamento(db: Db, acesso: Acesso, id: string, hoje = hojeEmSaoPaulo()): Promise<LancamentoDetalhado> {
  exigir(acesso, 'financeiro', 'ver');
  const l = await carregar(db, id);
  const [nomes] = await buscar(db, eq(lancamento.id, id), hoje);
  const divisao = await db.select().from(lancamentoDivisao).where(eq(lancamentoDivisao.lancamentoId, id));
  const etiquetas = await db
    .select({ nome: etiqueta.nome })
    .from(lancamentoEtiqueta)
    .innerJoin(etiqueta, eq(etiqueta.id, lancamentoEtiqueta.etiquetaId))
    .where(eq(lancamentoEtiqueta.lancamentoId, id));
  const anexos = await db.select().from(anexo).where(eq(anexo.lancamentoId, id)).orderBy(asc(anexo.criadoEm));
  const ajustes = await db
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.ajusteDeId, id), ne(lancamento.status, 'cancelado'), vivo(lancamento)))
    .orderBy(asc(lancamento.tipoAjuste));
  const totalPagoCentavos = l.valorCentavos == null ? null : ajustes.reduce((s, a) => s + (a.valorCentavos ?? 0), l.valorCentavos);
  const datasTravadas = l.repasseId != null || (await conciliadoComExtrato(db, id));
  let cupomCaminho: string | null = null;
  if (l.cupomId) {
    const [cp] = await db.select({ caminho: cupom.caminho }).from(cupom).where(eq(cupom.id, l.cupomId));
    if (cp && !anexos.some((a) => a.caminho === cp.caminho)) cupomCaminho = cp.caminho;
  }

  // Verificar se há transação ligada via juncao (simplificado: busca por cupom)
  let transacaoId: string | null = null;
  if (l.cupomId) {
    const [j] = await db
      .select({ transacaoId: juncao.transacaoId })
      .from(juncao)
      .where(and(eq(juncao.tipo, 'cupom'), eq(juncao.cupomId, l.cupomId), eq(juncao.automatica, true)));
    transacaoId = j?.transacaoId ?? null;
  }

  // Calcular origem
  let origem: OrigemLancamento = 'manual';
  if (l.cupomId) origem = 'cupom';
  else if (transacaoId) origem = 'extrato';
  else if (l.origemEvento) origem = 'crm';
  else if (l.despesaModeloId) origem = 'recorrencia';
  else if (l.ajusteDeId) origem = 'ajuste';
  else if (l.adiantamentoId) origem = 'adiantamento';

  // Buscar nomes extras
  let centroCustoNome: string | null = null;
  if (l.centroCustoId) {
    const [cc] = await db.select({ nome: centroCusto.nome }).from(centroCusto).where(eq(centroCusto.id, l.centroCustoId));
    centroCustoNome = cc?.nome ?? null;
  }
  let clienteNome: string | null = null;
  if (l.clienteId) {
    const [cli] = await db.select({ nome: cliente.nome }).from(cliente).where(eq(cliente.id, l.clienteId));
    clienteNome = cli?.nome ?? null;
  }
  let pagoPorPessoaNome: string | null = null;
  if (l.pagoPorPessoaId) {
    const [p] = await db.select({ nomeCompleto: pessoa.nomeCompleto }).from(pessoa).where(eq(pessoa.id, l.pagoPorPessoaId));
    pagoPorPessoaNome = p?.nomeCompleto ?? null;
  }

  return { ...l, ...nomes!, divisao, etiquetas: etiquetas.map((e) => e.nome), anexos, ajustes, totalPagoCentavos, datasTravadas, cupomCaminho, origem, transacaoId, centroCustoNome, clienteNome, pagoPorPessoaNome };
}

/** Lançamentos com os nomes de categoria, caixa e cartão, e o status que a tela mostra. */
async function buscar(db: Db, onde: SQL | undefined, hoje: string): Promise<LinhaLancamento[]> {
  const destino = aliasedTable(caixa, 'destino');
  const linhas = await db
    .select({
      l: lancamento,
      categoriaNome: categoria.nome,
      subcategoriaNome: subcategoria.nome,
      caixaNome: caixa.nome,
      caixaDestinoNome: destino.nome,
      cartaoApelido: cartao.apelido,
    })
    .from(lancamento)
    .innerJoin(caixa, eq(caixa.id, lancamento.caixaId))
    .leftJoin(destino, eq(destino.id, lancamento.caixaDestinoId))
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .leftJoin(subcategoria, eq(subcategoria.id, lancamento.subcategoriaId))
    .leftJoin(cartao, eq(cartao.id, lancamento.cartaoId))
    .where(and(vivo(lancamento), onde))
    .orderBy(asc(lancamento.vencimento), asc(lancamento.criadoEm));
  type Linha = Omit<LinhaLancamento, keyof Lancamento | 'statusExibido'> & { l: Lancamento };
  return (linhas as Linha[]).map(({ l, ...nomes }) => ({ ...l, ...nomes, statusExibido: statusExibido(l, hoje) }));
}

/** Registra um comprovante já enviado ao armazenamento privado. */
export async function registrarAnexo(
  db: Db,
  acesso: Acesso,
  dados: { lancamentoId: string; caminho: string; nomeArquivo: string; tipoMime: string; tamanhoBytes: number },
): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const l = await carregar(tx, dados.lancamentoId);
    if (l.status === 'cancelado') throw new Error('Lançamento cancelado não recebe comprovante.');
    const [a] = await tx.insert(anexo).values({ ...dados, criadoPor: acesso.usuarioId }).returning({ id: anexo.id });
    return a!.id;
  });
}

export async function obterAnexo(db: Db, acesso: Acesso, anexoId: string): Promise<Anexo> {
  exigir(acesso, 'financeiro', 'ver');
  const [a] = await db.select().from(anexo).where(eq(anexo.id, anexoId));
  if (!a) throw new Error('Comprovante não encontrado.');
  return a;
}

// ---------------------------------------------------------------------------
// Cartão: compra parcelada, compra no débito e fatura aberta ao vivo
// ---------------------------------------------------------------------------

/**
 * Compra parcelada no cartão de crédito: uma parcela em cada fatura seguinte
 * (parcelaNumero/parcelaTotal). Usa o mesmo caminho de `criarLancamento`, então rateio,
 * chave offline e a regra de fatura já paga valem igual.
 */
export async function lancarCompraParcelada(
  db: Db,
  acesso: Acesso,
  dados: Omit<NovoLancamento, 'formaPagamento' | 'pago' | 'cartaoId'> & { cartaoId: string | null | undefined; parcelas: number },
): Promise<{ ids: string[]; jaExistia: boolean }> {
  exigir(acesso, 'financeiro', 'editar');
  if (!dados.cartaoId) throw new Error('Escolha o cartão da compra.');
  return criarLancamento(db, acesso, { ...dados, cartaoId: dados.cartaoId, formaPagamento: 'cartao_credito' });
}

/**
 * Compra no débito do cartão: lançamento pago na data, na conta do débito do cartão.
 * Sai do saldo da conta no dia e não passa por fatura. A data é `dataCompra` (ou o vencimento).
 */
export async function lancarDebito(
  db: Db,
  acesso: Acesso,
  dados: Omit<NovoLancamento, 'formaPagamento' | 'pago' | 'cartaoId' | 'contaId' | 'caixaId' | 'parcelas' | 'dataPagamento'> & {
    cartaoId: string;
  },
): Promise<{ ids: string[]; jaExistia: boolean }> {
  exigir(acesso, 'financeiro', 'editar');
  const [k] = await db.select().from(cartao).where(and(eq(cartao.id, dados.cartaoId), eq(cartao.ativo, true)));
  if (!k) throw new Error('Cartão não encontrado ou desativado.');
  if (!k.contaDebitoId) throw new Error('Esse cartão não tem débito cadastrado');
  const dia = dados.dataCompra ?? dados.vencimento;
  return criarLancamento(db, acesso, {
    ...dados,
    cartaoId: null,
    caixaId: k.caixaId,
    contaId: k.contaDebitoId,
    formaPagamento: 'cartao_debito',
    pago: true,
    dataCompra: undefined,
    vencimento: dia,
    dataPagamento: dia,
  });
}

export interface ResumoFaturaAberta {
  /** Fatura em que uma compra de hoje cairia. Nula enquanto não há compra nela. */
  faturaId: string | null;
  /** Total da fatura aberta. */
  totalCentavos: number;
  /** Parte da fatura aberta que é de show (direto ou por rateio). */
  deShowsCentavos: number;
  /** O resto: gasto geral e centros de custo. */
  geralCentavos: number;
  /** Limite do cartão; nulo quando não informado. */
  limiteCentavos: number | null;
  /** Quanto do limite está comprometido: compras de todas as faturas ainda não pagas, parcelas futuras incluídas. */
  usadoCentavos: number;
  /** Percentual do limite usado (inteiro, pode passar de 100). Nulo sem limite. */
  usadoPct: number | null;
  alertaLimitePct: number;
  /** O usado chegou ao percentual de aviso do cartão. */
  alerta: boolean;
}

async function linhasDe<T>(db: Db, consulta: SQL): Promise<T[]> {
  const r = (await db.execute(consulta)) as unknown as T[] | { rows: T[] };
  return Array.isArray(r) ? r : r.rows;
}

const naoCancelado = sql`c.status <> 'cancelado' and c.apagado_em is null`;

/** Fatura aberta do cartão ao vivo: total, parte de shows e quanto do limite já foi usado. */
export async function resumoFaturaAberta(db: Db, acesso: Acesso, cartaoId: string, hoje: string): Promise<ResumoFaturaAberta> {
  exigir(acesso, 'financeiro', 'ver');
  const [k] = await db.select().from(cartao).where(eq(cartao.id, cartaoId));
  if (!k) throw new Error('Cartão não encontrado.');

  const aberta = faturaDaCompra(hoje, k);
  const [f] = await db
    .select({ id: fatura.id })
    .from(fatura)
    .where(and(eq(fatura.cartaoId, cartaoId), eq(fatura.mesReferencia, aberta.mesReferencia)));

  let totalCentavos = 0;
  let deShowsCentavos = 0;
  if (f) {
    const [linha] = await linhasDe<{ total: string | number; shows: string | number }>(
      db,
      sql`
      select
        coalesce(sum(c.valor_centavos), 0)::bigint as total,
        coalesce(sum(case
          when c.evento_id is not null then c.valor_centavos
          else (select coalesce(sum(r.valor_centavos), 0) from lancamento_rateio r where r.lancamento_id = c.id and r.evento_id is not null)
        end), 0)::bigint as shows
      from lancamento c
      where c.fatura_id = ${f.id} and ${naoCancelado}`,
    );
    totalCentavos = Number(linha!.total);
    deShowsCentavos = Number(linha!.shows);
  }

  const [u] = await linhasDe<{ usado: string | number }>(
    db,
    sql`
    select coalesce(sum(c.valor_centavos), 0)::bigint as usado
    from lancamento c
    join fatura fa on fa.id = c.fatura_id
    where fa.cartao_id = ${cartaoId} and ${naoCancelado}
      and not exists (
        select 1 from lancamento p
        where p.fatura_paga_id = fa.id and p.status <> 'cancelado' and p.apagado_em is null
      )`,
  );
  const usadoCentavos = Number(u!.usado);

  const limiteCentavos = k.limiteCentavos ?? null;
  const usadoPct = limiteCentavos ? Math.round((usadoCentavos * 100) / limiteCentavos) : null;
  return {
    faturaId: f?.id ?? null,
    totalCentavos,
    deShowsCentavos,
    geralCentavos: totalCentavos - deShowsCentavos,
    limiteCentavos,
    usadoCentavos,
    usadoPct,
    alertaLimitePct: k.alertaLimitePct,
    alerta: usadoPct != null && usadoPct >= k.alertaLimitePct,
  };
}
