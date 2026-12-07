/**
 * Início do controle financeiro, do lado dos shows (o financeiro não conhece shows):
 * - parcelas de shows já vendidos que o dono recebeu antes da data de início ("Recebi parcela 1 ☑");
 * - shows inteiros antes da data viram histórico, sem financeiro (com confirmação).
 * A data de início é a do caixa PJ (shows são sempre da empresa). Tudo aqui é do administrador.
 */
import { and, asc, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { evento, eventoParcela, lancamento } from '@djboss/db/schema';
import { executarComo, exigirAdministrador, type Acesso } from '@djboss/core';
import { lerInicio } from '@djboss/financeiro';
import { sincronizarFinanceiro } from './eventos';
import { rotuloEvento } from './regras';

export interface ParcelaParaMarcar {
  id: string;
  numero: number;
  total: number;
  vencimento: string;
  valorCentavos: number;
  recebida: boolean;
}

export interface ShowComParcelas {
  eventoId: string;
  rotulo: string;
  parcelas: ParcelaParaMarcar[];
}

/** Shows confirmados com alguma parcela vencendo antes da data de início, com todas as parcelas deles. */
export async function parcelasParaMarcar(db: Db, a: Acesso): Promise<ShowComParcelas[]> {
  exigirAdministrador(a);
  const inicio = await lerInicio(db, 'pj');
  if (!inicio) return [];
  const linhas = await db
    .select({ e: evento, p: eventoParcela })
    .from(eventoParcela)
    .innerJoin(evento, eq(evento.id, eventoParcela.eventoId))
    .where(and(eq(eventoParcela.ativo, true), eq(evento.status, 'verde'), eq(evento.semFinanceiro, false), vivo(evento)))
    .orderBy(asc(evento.data), asc(evento.nome), asc(eventoParcela.numero));
  const comAntiga = new Set(linhas.filter((l) => l.p.vencimento < inicio).map((l) => l.e.id));
  const porShow = new Map<string, ShowComParcelas>();
  for (const { e, p } of linhas) {
    if (!comAntiga.has(e.id)) continue;
    const s = porShow.get(e.id) ?? { eventoId: e.id, rotulo: rotuloEvento(e), parcelas: [] };
    s.parcelas.push({ id: p.id, numero: p.numero, total: p.total, vencimento: p.vencimento, valorCentavos: p.valorCentavos, recebida: p.recebidaAntesDoControle });
    porShow.set(e.id, s);
  }
  return [...porShow.values()];
}

const JA_RECEBIDA = 'Esta parcela já tem recebimento registrado no sistema. Cancele o recebimento antes.';

/**
 * Marca (ou desmarca) a parcela como recebida antes do controle.
 * Marcada: o cachê e a comissão dela ficam pagos no vencimento, fora do saldo e do fluxo.
 * Desmarcada: os mesmos lançamentos voltam a "a receber".
 */
export async function marcarParcelaRecebida(db: Db, a: Acesso, parcelaId: string, recebida: boolean): Promise<void> {
  exigirAdministrador(a);
  await executarComo(db, a.usuarioId, async (tx) => {
    const [p] = await tx.select().from(eventoParcela).where(and(eq(eventoParcela.id, parcelaId), eq(eventoParcela.ativo, true)));
    if (!p) throw new Error('Parcela não encontrada.');
    const [e] = await tx.select().from(evento).where(and(eq(evento.id, p.eventoId), vivo(evento)));
    if (!e) throw new Error('Show não encontrado.');
    if (e.semFinanceiro) throw new Error('Este show é histórico, sem financeiro.');
    if (e.status !== 'verde') throw new Error('Só show confirmado (verde) tem parcelas a receber.');
    const ls = await tx
      .select()
      .from(lancamento)
      .where(
        and(
          eq(lancamento.eventoId, e.id),
          isNotNull(lancamento.origemEvento),
          eq(lancamento.parcelaNumero, p.numero),
          ne(lancamento.status, 'cancelado'),
          vivo(lancamento),
        ),
      );
    if (ls.some((l) => l.status === 'pago' && !l.antesDoControle)) throw new Error(JA_RECEBIDA);
    if (p.recebidaAntesDoControle !== recebida) {
      await tx.update(eventoParcela).set({ recebidaAntesDoControle: recebida }).where(eq(eventoParcela.id, p.id));
    }
    await sincronizarFinanceiro(tx, a, e);
  });
}

export interface ShowAntesDoInicio {
  eventoId: string;
  rotulo: string;
  data: string;
  cacheCentavos: number | null;
}

/** Shows (não cancelados, ainda com financeiro) antes da data de início, sem parcela nem lançamento do show vencendo depois dela. */
export async function showsAntesDoInicio(db: Db, a: Acesso): Promise<ShowAntesDoInicio[]> {
  exigirAdministrador(a);
  const inicio = await lerInicio(db, 'pj');
  if (!inicio) return [];
  return (await candidatos(db, inicio)).map((e) => ({ eventoId: e.id, rotulo: rotuloEvento(e), data: e.data, cacheCentavos: e.cacheCentavos }));
}

async function candidatos(db: Db, inicio: string, ids?: string[]) {
  const eventos = await db
    .select()
    .from(evento)
    .where(and(eq(evento.semFinanceiro, false), ne(evento.status, 'cinza'), vivo(evento), ids ? inArray(evento.id, ids) : undefined))
    .orderBy(asc(evento.data), asc(evento.nome));
  const antes = eventos.filter((e) => e.data < inicio);
  if (!antes.length) return [];
  const parcelas = await db
    .select({ eventoId: eventoParcela.eventoId, vencimento: eventoParcela.vencimento })
    .from(eventoParcela)
    .where(and(eq(eventoParcela.ativo, true), inArray(eventoParcela.eventoId, antes.map((e) => e.id))));
  // O que conta é quando o dinheiro vence (a quarta do repasse), não a data do show: um show à vista
  // no sábado antes do início tem o repasse na quarta depois dele, e ainda vai ser recebido.
  const lancamentos = await db
    .select({ eventoId: lancamento.eventoId, vencimento: lancamento.vencimento })
    .from(lancamento)
    .where(
      and(
        inArray(lancamento.eventoId, antes.map((e) => e.id)),
        isNotNull(lancamento.origemEvento),
        ne(lancamento.status, 'cancelado'),
        vivo(lancamento),
      ),
    );
  const depois = new Set(
    [...parcelas, ...lancamentos].filter((p) => p.vencimento != null && p.vencimento >= inicio).map((p) => p.eventoId),
  );
  return antes.filter((e) => !depois.has(e.id));
}

/**
 * Confirmação do dono: os shows viram histórico (ficam na agenda e no CRM, sem financeiro).
 * O cachê e a comissão ainda a receber são cancelados; o que foi marcado como recebido antes
 * do controle fica no histórico do show. Show com recebimento registrado no sistema não muda.
 */
export async function marcarSemFinanceiro(db: Db, a: Acesso, eventoIds: string[]): Promise<number> {
  exigirAdministrador(a);
  const ids = [...new Set(eventoIds)];
  if (!ids.length) return 0;
  const inicio = await lerInicio(db, 'pj');
  if (!inicio) throw new Error('Defina a data de início do controle (PJ) antes.');
  return executarComo(db, a.usuarioId, async (tx) => {
    const validos = await candidatos(tx, inicio, ids);
    if (validos.length !== ids.length) throw new Error('Só shows inteiros antes da data de início viram histórico.');
    const ls = await tx
      .select()
      .from(lancamento)
      .where(and(inArray(lancamento.eventoId, ids), isNotNull(lancamento.origemEvento), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
    for (const e of validos) {
      if (ls.some((l) => l.eventoId === e.id && l.status === 'pago' && !l.antesDoControle)) {
        throw new Error(`O show ${rotuloEvento(e)} já tem recebimento registrado no sistema.`);
      }
    }
    const aCancelar = ls.filter((l) => l.status === 'previsto').map((l) => l.id);
    if (aCancelar.length) {
      await tx
        .update(lancamento)
        .set({ status: 'cancelado', motivoCancelamento: 'Show anterior ao início do controle financeiro.', canceladoEm: new Date(), canceladoPor: a.usuarioId })
        .where(inArray(lancamento.id, aCancelar));
    }
    await tx
      .update(evento)
      .set({ semFinanceiro: true, atualizadoPor: a.usuarioId, atualizadoEm: new Date() })
      .where(inArray(evento.id, ids));
    return validos.length;
  });
}
