/**
 * Acerto pós-show: extras (receita), descontos (despesa) e reembolso do contratante (receita).
 * Cada valor vira um lançamento previsto ligado ao show, com vencimento na data do show.
 * A comissão do escritório não incide sobre extras: os lançamentos da comissão não são tocados aqui.
 */
import { and, eq, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { acertoShow, caixa, categoria, evento, lancamento } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { cancelarLancamento, criarLancamento, editarLancamento } from '@djboss/financeiro';
import { rotuloEvento } from './regras';
import { PedidoInvalido } from './recibo';

export interface AcertoDoShow {
  cacheCombinadoCentavos: number;
  extrasCentavos: number;
  descontosCentavos: number;
  reembolsoCentavos: number;
  totalCentavos: number;
  observacao: string | null;
}

const MAX_OBSERVACAO = 2000;
const MOTIVO_CANCELAMENTO = 'Acerto alterado';
const UUID = /^[0-9a-f-]{36}$/;

type Parte = 'extras' | 'descontos' | 'reembolso';

const PARTES: {
  parte: Parte;
  valor: 'extrasCentavos' | 'descontosCentavos' | 'reembolsoCentavos';
  lancamentoId: 'extrasLancamentoId' | 'descontosLancamentoId' | 'reembolsoLancamentoId';
  tipo: 'receita' | 'despesa';
  descricao: string;
  categoria: string;
  pago: string;
}[] = [
  { parte: 'extras', valor: 'extrasCentavos', lancamentoId: 'extrasLancamentoId', tipo: 'receita', descricao: 'Extra do show', categoria: 'Shows', pago: 'O extra já foi recebido; não dá para mudar o valor.' },
  { parte: 'descontos', valor: 'descontosCentavos', lancamentoId: 'descontosLancamentoId', tipo: 'despesa', descricao: 'Desconto no show', categoria: 'Shows', pago: 'O desconto já foi pago; não dá para mudar o valor.' },
  { parte: 'reembolso', valor: 'reembolsoCentavos', lancamentoId: 'reembolsoLancamentoId', tipo: 'receita', descricao: 'Reembolso do contratante', categoria: 'Outras receitas', pago: 'O reembolso já foi recebido; não dá para mudar o valor.' },
];

async function showVivo(db: Db, eventoId: string) {
  if (!UUID.test(eventoId)) throw new PedidoInvalido('Show não encontrado.');
  const [e] = await db
    .select({ id: evento.id, nome: evento.nome, data: evento.data, status: evento.status, cacheCentavos: evento.cacheCentavos })
    .from(evento)
    .where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!e) throw new PedidoInvalido('Show não encontrado.');
  return e;
}

/** Acerto do show, só para quem vê o Financeiro. Sem registro: extras, descontos e reembolso valem 0. */
export async function obterAcerto(db: Db, a: Acesso, eventoId: string): Promise<AcertoDoShow> {
  exigir(a, 'financeiro', 'ver');
  const e = await showVivo(db, eventoId);
  const [r] = await db.select().from(acertoShow).where(eq(acertoShow.eventoId, eventoId));
  const cache = e.cacheCentavos ?? 0;
  const extras = r?.extrasCentavos ?? 0;
  const descontos = r?.descontosCentavos ?? 0;
  const reembolso = r?.reembolsoCentavos ?? 0;
  return {
    cacheCombinadoCentavos: cache,
    extrasCentavos: extras,
    descontosCentavos: descontos,
    reembolsoCentavos: reembolso,
    totalCentavos: cache + extras - descontos + reembolso,
    observacao: r?.observacao ?? null,
  };
}

/** Categoria do caixa PJ, criada se faltar (mesmo caminho do cachê e da comissão do show). */
async function categoriaPj(tx: Db, nome: string, tipo: 'receita' | 'despesa'): Promise<string> {
  await tx.insert(categoria).values({ nome, tipo, escopo: 'pj' }).onConflictDoNothing();
  const [c] = await tx.select({ id: categoria.id }).from(categoria).where(and(eq(categoria.nome, nome), eq(categoria.tipo, tipo), eq(categoria.escopo, 'pj')));
  return c!.id;
}

/**
 * Grava o acerto e acerta os lançamentos: valor novo cria, valor diferente atualiza o previsto, volta a 0 cancela.
 * Lançamento já pago não muda de valor (a observação ainda salva). Tudo ou nada: se um valor é recusado, nada muda.
 */
export async function salvarAcerto(
  db: Db,
  a: Acesso,
  eventoId: string,
  d: { extrasCentavos: number; descontosCentavos: number; reembolsoCentavos: number; observacao?: string | null },
): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  for (const p of PARTES) {
    const v = d[p.valor];
    if (!Number.isSafeInteger(v) || v < 0 || v > 100_000_000_00) throw new PedidoInvalido('Informe valores de zero para cima, em reais e centavos.');
  }
  const observacao = d.observacao?.trim() || null;
  if (observacao && observacao.length > MAX_OBSERVACAO) throw new PedidoInvalido(`A observação passa de ${MAX_OBSERVACAO} letras.`);
  const e = await showVivo(db, eventoId);
  if (e.status !== 'verde') throw new PedidoInvalido('O acerto só vale para show confirmado (verde).');

  await executarComo(db, a.usuarioId, async (tx) => {
    // Duplo envio do formulário: o segundo espera o primeiro e então vê o que ele criou.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`acerto:${eventoId}`}))`);
    const [atual] = await tx.select().from(acertoShow).where(eq(acertoShow.eventoId, eventoId));
    const ids: Record<Parte, string | null> = {
      extras: atual?.extrasLancamentoId ?? null,
      descontos: atual?.descontosLancamentoId ?? null,
      reembolso: atual?.reembolsoLancamentoId ?? null,
    };

    // Primeiro confere tudo (um pago com valor novo recusa o acerto inteiro), depois mexe.
    const vivos = new Map<Parte, typeof lancamento.$inferSelect>();
    for (const p of PARTES) {
      const id = ids[p.parte];
      if (!id) continue;
      const [l] = await tx.select().from(lancamento).where(and(eq(lancamento.id, id), vivo(lancamento)));
      if (!l || l.status === 'cancelado') continue;
      vivos.set(p.parte, l);
      if (l.status === 'pago' && (l.valorCentavos ?? 0) !== d[p.valor]) throw new PedidoInvalido(p.pago);
    }

    const [pj] = await tx.select({ id: caixa.id }).from(caixa).where(and(eq(caixa.tipo, 'operacional_pj'), eq(caixa.ativo, true)));
    for (const p of PARTES) {
      const novo = d[p.valor];
      const l = vivos.get(p.parte);
      if (l) {
        if ((l.valorCentavos ?? 0) === novo) continue;
        if (novo === 0) {
          await cancelarLancamento(tx, a, l.id, MOTIVO_CANCELAMENTO);
          ids[p.parte] = null;
        } else {
          await editarLancamento(tx, a, l.id, { valorCentavos: novo });
        }
        continue;
      }
      ids[p.parte] = null;
      if (novo === 0) continue;
      if (!pj) throw new PedidoInvalido('Cadastre o caixa Operacional PJ no Financeiro antes de registrar o acerto.');
      const { ids: criados } = await criarLancamento(tx, a, {
        tipo: p.tipo,
        ...(p.tipo === 'despesa' ? { tipoDespesa: 'por_evento' as const } : {}),
        descricao: `${p.descricao}: ${rotuloEvento(e)}`,
        categoriaId: await categoriaPj(tx, p.categoria, p.tipo),
        valorCentavos: novo,
        vencimento: e.data,
        caixaId: pj.id,
        formaPagamento: 'pix',
        eventoId,
      });
      ids[p.parte] = criados[0]!;
    }

    const valores = {
      extrasCentavos: d.extrasCentavos,
      descontosCentavos: d.descontosCentavos,
      reembolsoCentavos: d.reembolsoCentavos,
      observacao,
      extrasLancamentoId: ids.extras,
      descontosLancamentoId: ids.descontos,
      reembolsoLancamentoId: ids.reembolso,
    };
    if (atual) {
      await tx.update(acertoShow).set({ ...valores, atualizadoPor: a.usuarioId, atualizadoEm: new Date() }).where(eq(acertoShow.id, atual.id));
    } else {
      await tx.insert(acertoShow).values({ eventoId, ...valores, registradoPor: a.usuarioId });
    }
  });
}
