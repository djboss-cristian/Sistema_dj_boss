import { and, asc, eq, gt, gte, isNull, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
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
    const modelos = await tx.select().from(despesaModelo).where(and(eq(despesaModelo.ativo, true), vivo(despesaModelo)));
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
    .where(vivo(despesaModelo))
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
    const [m] = await tx.select().from(despesaModelo).where(and(eq(despesaModelo.id, modeloId), vivo(despesaModelo)));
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
          vivo(lancamento),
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
    const [m] = await tx.update(despesaModelo).set({ valorFinanciadoCentavos: valor }).where(and(eq(despesaModelo.id, modeloId), vivo(despesaModelo))).returning({ id: despesaModelo.id });
    if (!m) throw new Error('Dívida não encontrada.');
  });
}

/** Observação das parcelas atrasadas lançadas sem valor. */
export const OBS_A_LEVANTAR = 'Parcela atrasada: valor a levantar.';

/**
 * Lança como despesas comuns, vencidas e sem valor ("a levantar"), os meses de uma despesa fixa
 * ou balão que ficaram para trás. Mês que já existe não é mexido: pode rodar várias vezes.
 */
export async function lancarParcelasAtrasadas(
  db: Db,
  acesso: Acesso,
  modeloId: string,
  periodo: { de: string; ate: string },
  opcoes: { hoje?: string } = {},
): Promise<number> {
  exigir(acesso, 'financeiro', 'editar');
  const de = mesDe(validar(data('Informe o primeiro mês atrasado.'), periodo.de));
  const ate = mesDe(validar(data('Informe o último mês atrasado.'), periodo.ate));
  const hoje = opcoes.hoje ?? hojeEmSaoPaulo();
  if (ate < de) throw new Error('O último mês atrasado precisa ser igual ou depois do primeiro.');
  if (ate > mesDe(hoje)) throw new Error('Só entram parcelas vencidas: o último mês não pode ser futuro.');
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx.select().from(despesaModelo).where(and(eq(despesaModelo.id, modeloId), vivo(despesaModelo)));
    if (!m) throw new Error('Despesa recorrente não encontrada.');
    if (m.tipo === 'parcelada') throw new Error('Parcelada já tem todas as parcelas lançadas.');
    // Mesmo calendário do modelo, a partir do primeiro mês atrasado e sem valor.
    const ocorrencias = ocorrenciasDoModelo({ ...m, inicio: de, termino: null, tipo: m.tipo === 'fixa_prazo' ? 'fixa_mensal' : m.tipo, valorCentavos: null }, ate);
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
          valorCentavos: null,
          competencia: o.competencia,
          vencimento: o.vencimento,
          caixaId: m.caixaId,
          contaId: m.contaId,
          formaPagamento: m.formaPagamento,
          despesaModeloId: m.id,
          parcelaNumero: o.parcelaNumero ?? null,
          parcelaTotal: o.parcelaTotal ?? null,
          observacoes: OBS_A_LEVANTAR,
          criadoPor: acesso.usuarioId,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: lancamento.id });
    return criados.length;
  });
}

const esquemaCorrecao = z
  .object({
    forma: z.enum(['percentual', 'valor'], 'Escolha percentual ou valor.'),
    /** Percentual em centésimos de % (1000 = 10%); valor em centavos. */
    valor: z.number().int().positive('Informe uma correção maior que zero.'),
  })
  .nullable();

/** Cadastra (ou apaga, com null) a correção anual de um balão. Não aplica: só guarda. */
export async function definirCorrecaoBalao(
  db: Db,
  acesso: Acesso,
  modeloId: string,
  correcao: z.input<typeof esquemaCorrecao>,
): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const c = validar(esquemaCorrecao, correcao);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx.select().from(despesaModelo).where(and(eq(despesaModelo.id, modeloId), vivo(despesaModelo)));
    if (!m) throw new Error('Despesa recorrente não encontrada.');
    if (m.tipo !== 'balao_anual') throw new Error('Correção anual é só para balão anual.');
    await tx
      .update(despesaModelo)
      .set({ correcaoForma: c?.forma ?? null, correcaoValor: c?.valor ?? null })
      .where(eq(despesaModelo.id, modeloId));
  });
}

export interface ResultadoCorrecao {
  /** Ano do ciclo corrigido (o ciclo começa no mês de vencimento do balão). */
  ciclo: number;
  /** False quando este ciclo já tinha recebido a correção (nada mudou). */
  aplicada: boolean;
  totalAnteriorCentavos: number;
  novoTotalCentavos: number;
}

/** Novo total do ano depois da correção. */
export function corrigirTotal(total: number, forma: 'percentual' | 'valor', valor: number): number {
  return forma === 'percentual' ? Math.round((total * (10_000 + valor)) / 10_000) : total + valor;
}

/**
 * Aplica a correção anual ao próximo ciclo do balão (o primeiro que ainda não começou e não tem
 * parcela paga). Muda só as parcelas não pagas desse ciclo em diante e gera as que faltam.
 * Ciclos anteriores e parcelas pagas ficam como estão. Aplicar de novo no mesmo ciclo não muda nada.
 */
export async function aplicarCorrecaoBalao(
  db: Db,
  acesso: Acesso,
  modeloId: string,
  opcoes: { hoje?: string } = {},
): Promise<ResultadoCorrecao> {
  exigir(acesso, 'financeiro', 'editar');
  const hoje = opcoes.hoje ?? hojeEmSaoPaulo();
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx.select().from(despesaModelo).where(and(eq(despesaModelo.id, modeloId), vivo(despesaModelo)));
    if (!m) throw new Error('Despesa recorrente não encontrada.');
    if (m.tipo !== 'balao_anual' || !m.mesVencimento) throw new Error('Correção anual é só para balão anual.');
    if (!m.correcaoForma || !m.correcaoValor) throw new Error('Cadastre a correção anual (percentual ou valor) antes de aplicar.');
    if (m.valorCentavos == null) throw new Error('Informe o valor do balão antes de aplicar a correção.');

    const inicioDoCiclo = (ano: number) => `${ano}-${String(m.mesVencimento).padStart(2, '0')}-01`;
    const lancs = await tx
      .select({ competencia: lancamento.competencia, status: lancamento.status })
      .from(lancamento)
      .where(and(eq(lancamento.despesaModeloId, modeloId), vivo(lancamento)));
    const n = m.numeroParcelas ?? 1;
    const temPaga = (ano: number) => {
      const fim = somarMeses(inicioDoCiclo(ano), n - 1);
      return lancs.some((l) => l.status === 'pago' && l.competencia >= inicioDoCiclo(ano) && l.competencia <= fim);
    };
    let ciclo = Number(hoje.slice(0, 4));
    if (inicioDoCiclo(ciclo) < mesDe(hoje)) ciclo++;
    while (temPaga(ciclo)) ciclo++;

    if (m.correcaoCicloAplicado != null && m.correcaoCicloAplicado >= ciclo) {
      return { ciclo: m.correcaoCicloAplicado, aplicada: false, totalAnteriorCentavos: m.valorCentavos, novoTotalCentavos: m.valorCentavos };
    }
    const novo = corrigirTotal(m.valorCentavos, m.correcaoForma, m.correcaoValor);
    const [atualizado] = await tx
      .update(despesaModelo)
      .set({ valorCentavos: novo, correcaoCicloAplicado: ciclo })
      .where(eq(despesaModelo.id, modeloId))
      .returning();
    const porMes = new Map(ocorrenciasDoModelo(atualizado!, horizonte(hoje)).map((o) => [o.competencia, o.valorCentavos] as const));
    const abertos = await tx
      .select({ id: lancamento.id, competencia: lancamento.competencia })
      .from(lancamento)
      .where(
        and(
          eq(lancamento.despesaModeloId, modeloId),
          eq(lancamento.status, 'previsto'),
          vivo(lancamento),
          gte(lancamento.competencia, inicioDoCiclo(ciclo)),
        ),
      );
    for (const l of abertos) {
      if (!porMes.has(l.competencia)) continue;
      await tx
        .update(lancamento)
        .set({ valorCentavos: porMes.get(l.competencia)!, atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() })
        .where(eq(lancamento.id, l.id));
    }
    await gerar(tx, atualizado!, horizonte(hoje));
    return { ciclo, aplicada: true, totalAnteriorCentavos: m.valorCentavos, novoTotalCentavos: novo };
  });
}

/** Encerra a despesa: o último mês continua; os seguintes são cancelados com motivo. */
export async function encerrarDespesaRecorrente(db: Db, acesso: Acesso, modeloId: string, ultimoMes: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const fim = mesDe(validar(data('Informe o último mês.'), ultimoMes));
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx.select().from(despesaModelo).where(and(eq(despesaModelo.id, modeloId), vivo(despesaModelo)));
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
          vivo(lancamento),
          gt(lancamento.competencia, fim),
        ),
      );
  });
}
