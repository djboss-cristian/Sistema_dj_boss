/**
 * Ajustes de uma parcela: juros, multa, desconto e correção. Cada ajuste é um lançamento próprio,
 * pago, ligado à parcela de origem, na categoria "Ajustes e juros" do mesmo caixa (PJ ou PF).
 * O valor base da parcela não muda; o total pago dela = base + ajustes. Por ser categoria própria,
 * aparece separado no DRE e no orçamento. Um ajuste de cada tipo por parcela: lançar de novo atualiza.
 */
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { caixa, categoria, lancamento, subcategoria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { escopoDoTipoCaixa, tiposDoEscopo, type Escopo } from './escopo';
import { mesDe } from './regras';
import { validar } from './validar';

export const TIPOS_AJUSTE = ['juros', 'multa', 'desconto', 'correcao'] as const;
export type TipoAjuste = (typeof TIPOS_AJUSTE)[number];
export const NOMES_AJUSTE: Record<TipoAjuste, string> = { juros: 'Juros', multa: 'Multa', desconto: 'Desconto', correcao: 'Correção' };
export const CATEGORIA_AJUSTES = 'Ajustes e juros';

const data = (mensagem: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, mensagem);
const esquemaAjuste = z.object({
  tipo: z.enum(TIPOS_AJUSTE, 'Escolha o tipo do ajuste.'),
  /** Sempre positivo: o desconto é gravado negativo. */
  valorCentavos: z.number().int().positive('Informe um valor maior que zero.'),
  data: data('Informe a data do ajuste.'),
});

type Lanc = typeof lancamento.$inferSelect;

/** Categoria "Ajustes e juros" do escopo, com as subcategorias. Cria se faltar (pode rodar várias vezes). */
async function categoriaDeAjustes(tx: Db, escopo: Escopo): Promise<{ id: string; sub: Record<TipoAjuste, string> }> {
  await tx.insert(categoria).values({ nome: CATEGORIA_AJUSTES, tipo: 'despesa', escopo, ordem: 99 }).onConflictDoNothing();
  const [cat] = await tx
    .select({ id: categoria.id })
    .from(categoria)
    .where(and(eq(categoria.nome, CATEGORIA_AJUSTES), eq(categoria.tipo, 'despesa'), eq(categoria.escopo, escopo)));
  for (const t of TIPOS_AJUSTE) await tx.insert(subcategoria).values({ categoriaId: cat!.id, nome: NOMES_AJUSTE[t] }).onConflictDoNothing();
  const subs = await tx.select().from(subcategoria).where(eq(subcategoria.categoriaId, cat!.id));
  const sub = Object.fromEntries(TIPOS_AJUSTE.map((t) => [t, subs.find((s) => s.nome === NOMES_AJUSTE[t])!.id])) as Record<TipoAjuste, string>;
  return { id: cat!.id, sub };
}

async function parcelaDeOrigem(tx: Db, id: string): Promise<Lanc> {
  const [p] = await tx.select().from(lancamento).where(and(eq(lancamento.id, id), vivo(lancamento)));
  if (!p) throw new Error('Parcela não encontrada.');
  if (p.tipo !== 'despesa' || p.ajusteDeId) throw new Error('Ajuste só vale para uma despesa (parcela), não para outro ajuste.');
  if (p.status === 'cancelado') throw new Error('Parcela cancelada não recebe ajuste.');
  if (p.cartaoId) throw new Error('Compra no cartão: juros e multa entram na fatura do cartão.');
  return p;
}

/** Grava o ajuste: atualiza o do mesmo tipo se já existir, senão cria. */
async function gravarAjuste(tx: Db, usuarioId: string, p: Lanc, a: z.infer<typeof esquemaAjuste>): Promise<string> {
  const [cx] = await tx.select({ tipo: caixa.tipo }).from(caixa).where(eq(caixa.id, p.caixaId));
  const cat = await categoriaDeAjustes(tx, escopoDoTipoCaixa(cx!.tipo));
  const valor = a.tipo === 'desconto' ? -a.valorCentavos : a.valorCentavos;
  const parcela = p.parcelaNumero && p.parcelaTotal ? ` (${p.parcelaNumero}/${p.parcelaTotal})` : '';
  const campos = {
    valorCentavos: valor,
    competencia: mesDe(a.data),
    vencimento: a.data,
    dataPagamento: a.data,
    contaId: p.contaId,
  };
  const [existente] = await tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(eq(lancamento.ajusteDeId, p.id), eq(lancamento.tipoAjuste, a.tipo), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
  if (existente) {
    await tx.update(lancamento).set({ ...campos, atualizadoPor: usuarioId, atualizadoEm: new Date() }).where(eq(lancamento.id, existente.id));
    return existente.id;
  }
  const [novo] = await tx
    .insert(lancamento)
    .values({
      ...campos,
      tipo: 'despesa',
      status: 'pago',
      tipoDespesa: 'eventual',
      categoriaId: cat.id,
      subcategoriaId: cat.sub[a.tipo],
      descricao: `${NOMES_AJUSTE[a.tipo]}: ${p.descricao}${parcela}`,
      caixaId: p.caixaId,
      formaPagamento: p.formaPagamento,
      ajusteDeId: p.id,
      tipoAjuste: a.tipo,
      criadoPor: usuarioId,
    })
    .returning({ id: lancamento.id });
  return novo!.id;
}

/** Lança (ou atualiza) um ajuste numa parcela já paga. */
export async function registrarAjuste(db: Db, acesso: Acesso, parcelaId: string, dados: z.input<typeof esquemaAjuste>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const a = validar(esquemaAjuste, dados);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const p = await parcelaDeOrigem(tx, parcelaId);
    if (p.status !== 'pago') throw new Error('Marque a parcela como paga antes (ou use "Pagar com juros").');
    return gravarAjuste(tx, acesso.usuarioId, p, a);
  });
}

const valorOpcional = z.number().int().min(0, 'Valor não pode ser negativo.').optional();
const esquemaPagarComJuros = z.object({
  dataPagamento: data('Informe a data do pagamento.'),
  contaId: z.uuid().nullish(),
  jurosCentavos: valorOpcional,
  multaCentavos: valorOpcional,
  descontoCentavos: valorOpcional,
});

/**
 * Paga a parcela pelo valor base e lança juros, multa e desconto como ajustes, de uma vez.
 * Se a parcela já estava paga, só lança ou atualiza os ajustes (não duplica).
 */
export async function pagarComJuros(db: Db, acesso: Acesso, parcelaId: string, dados: z.input<typeof esquemaPagarComJuros>): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaPagarComJuros, dados);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    let p = await parcelaDeOrigem(tx, parcelaId);
    if (p.valorCentavos == null) throw new Error('Informe o valor da parcela antes de pagar.');
    if (p.status !== 'pago') {
      [p] = await tx
        .update(lancamento)
        .set({
          status: 'pago',
          dataPagamento: d.dataPagamento,
          contaId: d.contaId === undefined ? p.contaId : d.contaId,
          atualizadoPor: acesso.usuarioId,
          atualizadoEm: new Date(),
        })
        .where(eq(lancamento.id, p.id))
        .returning() as [Lanc];
    }
    const itens: [TipoAjuste, number | undefined][] = [
      ['juros', d.jurosCentavos],
      ['multa', d.multaCentavos],
      ['desconto', d.descontoCentavos],
    ];
    for (const [tipo, valor] of itens) {
      if (valor) await gravarAjuste(tx, acesso.usuarioId, p, { tipo, valorCentavos: valor, data: d.dataPagamento });
    }
  });
}

export interface LinhaAjuste {
  id: string;
  data: string;
  tipo: TipoAjuste;
  /** Desconto vem negativo. */
  valorCentavos: number;
  caixaNome: string;
  parcelaId: string;
  parcelaDescricao: string;
  parcelaCompetencia: string;
  parcelaVencimento: string;
  parcela: string | null;
  /** Valor base da parcela (não muda com o ajuste). */
  parcelaValorCentavos: number | null;
}

/** Ajustes ativos, do mais recente para o mais antigo. Filtra por escopo e por data (AAAA-MM-DD). */
export async function listarAjustes(
  db: Db,
  acesso: Acesso,
  filtros: { escopo?: Escopo; de?: string; ate?: string },
): Promise<LinhaAjuste[]> {
  exigir(acesso, 'financeiro', 'ver');
  const tipos = filtros.escopo ? tiposDoEscopo(filtros.escopo) : null;
  const linhas = await db
    .select({ a: lancamento, caixaNome: caixa.nome, caixaTipo: caixa.tipo })
    .from(lancamento)
    .innerJoin(caixa, eq(caixa.id, lancamento.caixaId))
    .where(
      and(
        sql`${lancamento.ajusteDeId} is not null`,
        ne(lancamento.status, 'cancelado'),
        vivo(lancamento),
        filtros.de ? sql`${lancamento.dataPagamento} >= ${filtros.de}` : undefined,
        filtros.ate ? sql`${lancamento.dataPagamento} <= ${filtros.ate}` : undefined,
      ),
    )
    .orderBy(desc(lancamento.dataPagamento), lancamento.tipoAjuste);
  const doEscopo = tipos ? linhas.filter((l) => (tipos as readonly string[]).includes(l.caixaTipo)) : linhas;
  if (!doEscopo.length) return [];
  const origens = await db
    .select()
    .from(lancamento)
    .where(inArray(lancamento.id, [...new Set(doEscopo.map((l) => l.a.ajusteDeId!))]));
  const porId = new Map(origens.map((p) => [p.id, p]));
  return doEscopo.map(({ a, caixaNome }) => {
    const p = porId.get(a.ajusteDeId!)!;
    return {
      id: a.id,
      data: a.dataPagamento ?? a.vencimento,
      tipo: a.tipoAjuste!,
      valorCentavos: a.valorCentavos ?? 0,
      caixaNome,
      parcelaId: p.id,
      parcelaDescricao: p.descricao,
      parcelaCompetencia: p.competencia,
      parcelaVencimento: p.vencimento,
      parcela: p.parcelaNumero && p.parcelaTotal ? `${p.parcelaNumero}/${p.parcelaTotal}` : null,
      parcelaValorCentavos: p.valorCentavos,
    };
  });
}
