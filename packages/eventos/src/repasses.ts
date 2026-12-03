import { and, asc, desc, eq, gte, inArray, isNotNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { caixa, conta, evento, lancamento, repasse } from '@djboss/db/schema';
import { executarComo, exigir, tem, type Acesso } from '@djboss/core';
import { somarDias, validar } from '@djboss/financeiro';
import { rotuloEvento } from './regras';

export interface ShowDoRepasse {
  eventoId: string;
  nome: string;
  data: string;
  rotulo: string;
  /** Venda parcelada: "2/3". À vista: null. */
  parcela: string | null;
  cacheCentavos: number;
  comissaoCentavos: number;
  esperadoCentavos: number;
}

export interface QuartaDeRepasse {
  quarta: string;
  shows: ShowDoRepasse[];
  esperadoCentavos: number;
}

/**
 * Cachês ainda não recebidos, agrupados pela quarta em que a agência deve depositar.
 * Show parcelado aparece uma vez por parcela, na quarta de cada uma.
 */
export async function quartasDeRepasse(db: Db, a: Acesso): Promise<QuartaDeRepasse[]> {
  exigir(a, 'financeiro', 'ver');
  const linhas = await db
    .select({ l: lancamento, e: evento })
    .from(lancamento)
    .innerJoin(evento, eq(evento.id, lancamento.eventoId))
    .where(and(isNotNull(lancamento.origemEvento), eq(lancamento.status, 'previsto')))
    .orderBy(asc(lancamento.vencimento), asc(evento.data), asc(evento.inicio), asc(lancamento.parcelaNumero));

  const shows = new Map<string, ShowDoRepasse & { quarta: string }>();
  for (const { l, e } of linhas) {
    const chave = `${e.id}|${l.vencimento}`;
    const s = shows.get(chave) ?? {
      eventoId: e.id,
      nome: e.nome,
      data: e.data,
      rotulo: rotuloEvento(e),
      parcela: null,
      quarta: l.vencimento,
      cacheCentavos: 0,
      comissaoCentavos: 0,
      esperadoCentavos: 0,
    };
    if (l.origemEvento === 'cache') {
      s.cacheCentavos += l.valorCentavos ?? 0;
      if (l.parcelaNumero) {
        const n = `${l.parcelaNumero}/${l.parcelaTotal}`;
        s.parcela = s.parcela ? `${s.parcela}, ${n}` : n;
      }
    } else s.comissaoCentavos += l.valorCentavos ?? 0;
    s.esperadoCentavos = s.cacheCentavos - s.comissaoCentavos;
    shows.set(chave, s);
  }

  const quartas = new Map<string, QuartaDeRepasse>();
  for (const { quarta, ...s } of shows.values()) {
    if (s.cacheCentavos === 0) continue; // só a comissão sobrando não é repasse
    const q = quartas.get(quarta) ?? { quarta, shows: [], esperadoCentavos: 0 };
    q.shows.push(s);
    q.esperadoCentavos += s.esperadoCentavos;
    quartas.set(quarta, q);
  }
  return [...quartas.values()].sort((x, y) => x.quarta.localeCompare(y.quarta));
}

const dataTexto = (mensagem: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, mensagem);
const esquemaRepasse = z.object({
  quarta: dataTexto('Informe a quarta do recebimento.'),
  dataRecebimento: dataTexto('Informe a data em que o dinheiro entrou.'),
  valorRecebidoCentavos: z.number().int().positive('Informe o valor recebido.'),
  caixaId: z.uuid().nullish(),
  contaId: z.uuid().nullish().or(z.literal('').transform(() => null)),
  eventoIds: z.array(z.uuid()).min(1, 'Escolha os shows deste recebimento.'),
  observacoes: z.string().trim().nullish(),
});
export type NovoRepasse = z.input<typeof esquemaRepasse>;

const ehQuarta = (data: string) => {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a!, m! - 1, d!)).getUTCDay() === 3;
};

/**
 * Registra o depósito da agência: o cachê e a comissão dos shows escolhidos viram pagos.
 * A diferença entre recebido e esperado fica marcada (não é ajustada sozinha).
 */
export async function registrarRepasse(
  db: Db,
  a: Acesso,
  dados: NovoRepasse,
): Promise<{ id: string; esperadoCentavos: number; diferencaCentavos: number }> {
  exigir(a, 'financeiro', 'editar');
  const d = validar(esquemaRepasse, dados);
  if (!ehQuarta(d.quarta)) throw new Error('A data do recebimento precisa ser uma quarta-feira.');

  return executarComo(db, a.usuarioId, async (tx) => {
    const [cx] = d.caixaId
      ? await tx.select().from(caixa).where(and(eq(caixa.id, d.caixaId), eq(caixa.ativo, true)))
      : await tx.select().from(caixa).where(and(eq(caixa.tipo, 'operacional_pj'), eq(caixa.ativo, true)));
    if (!cx) throw new Error('Caixa não encontrado ou desativado.');
    if (d.contaId) {
      const [ct] = await tx.select().from(conta).where(eq(conta.id, d.contaId));
      if (!ct || ct.caixaId !== cx.id) throw new Error('A conta escolhida é de outro caixa.');
    }

    const ids = [...new Set(d.eventoIds)];
    const eventos = await tx.select().from(evento).where(inArray(evento.id, ids));
    const ls = await tx
      .select()
      .from(lancamento)
      .where(and(inArray(lancamento.eventoId, ids), isNotNull(lancamento.origemEvento), ne(lancamento.status, 'cancelado')));

    let esperado = 0;
    const pagar: string[] = [];
    for (const id of ids) {
      const e = eventos.find((x) => x.id === id);
      if (!e) throw new Error('Show não encontrado.');
      const doShow = ls.filter((l) => l.eventoId === id);
      const previstos = doShow.filter((l) => l.status === 'previsto');
      const ehCache = (l: (typeof ls)[number]) => l.origemEvento === 'cache';
      // A parcela desta quarta; se não houver, a mais antiga ainda em aberto (depósito atrasado ou adiantado).
      let escolhidos = previstos.filter((l) => l.vencimento === d.quarta);
      if (!escolhidos.some(ehCache)) {
        const jaPagoNaQuarta = doShow.some((l) => ehCache(l) && l.status === 'pago' && l.vencimento === d.quarta);
        const abertos = previstos.filter(ehCache).sort((x, y) => x.vencimento.localeCompare(y.vencimento));
        if (jaPagoNaQuarta || (!abertos.length && doShow.some((l) => l.status === 'pago'))) {
          throw new Error(`O show ${rotuloEvento(e)} já tem recebimento registrado.`);
        }
        if (!abertos.length) throw new Error(`O show ${rotuloEvento(e)} está sem cachê previsto (só show confirmado tem recebimento).`);
        escolhidos = previstos.filter((l) => l.vencimento === abertos[0]!.vencimento);
      }
      for (const l of escolhidos) {
        esperado += (ehCache(l) ? 1 : -1) * (l.valorCentavos ?? 0);
        pagar.push(l.id);
      }
    }
    if (esperado <= 0) throw new Error('O valor esperado deste recebimento é zero.');

    const [r] = await tx
      .insert(repasse)
      .values({
        quarta: d.quarta,
        dataRecebimento: d.dataRecebimento,
        valorRecebidoCentavos: d.valorRecebidoCentavos,
        valorEsperadoCentavos: esperado,
        caixaId: cx.id,
        contaId: d.contaId ?? null,
        observacoes: d.observacoes || null,
        criadoPor: a.usuarioId,
      })
      .returning({ id: repasse.id });
    await tx
      .update(lancamento)
      .set({
        status: 'pago',
        dataPagamento: d.dataRecebimento,
        repasseId: r!.id,
        contaId: d.contaId ?? null,
        atualizadoPor: a.usuarioId,
        atualizadoEm: new Date(),
      })
      .where(inArray(lancamento.id, pagar));
    return { id: r!.id, esperadoCentavos: esperado, diferencaCentavos: d.valorRecebidoCentavos - esperado };
  });
}

/** Repasse registrado por engano: cancela com motivo e os lançamentos voltam a previstos. */
export async function cancelarRepasse(db: Db, a: Acesso, id: string, motivo: string): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  const m = validar(z.string().trim().min(1, 'Informe o motivo do cancelamento.'), motivo ?? '');
  await executarComo(db, a.usuarioId, async (tx) => {
    const [r] = await tx.select().from(repasse).where(eq(repasse.id, id));
    if (!r) throw new Error('Recebimento não encontrado.');
    if (r.cancelado) throw new Error('Este recebimento já está cancelado.');
    await tx
      .update(repasse)
      .set({ cancelado: true, motivoCancelamento: m, canceladoEm: new Date(), canceladoPor: a.usuarioId })
      .where(eq(repasse.id, id));
    await tx
      .update(lancamento)
      .set({ status: 'previsto', dataPagamento: null, repasseId: null, atualizadoPor: a.usuarioId, atualizadoEm: new Date() })
      .where(eq(lancamento.repasseId, id));
  });
}

export interface LinhaRepasse {
  id: string;
  quarta: string;
  dataRecebimento: string;
  valorRecebidoCentavos: number;
  valorEsperadoCentavos: number;
  diferencaCentavos: number;
  cancelado: boolean;
  motivoCancelamento: string | null;
  shows: string[];
}

export async function listarRepasses(db: Db, a: Acesso): Promise<LinhaRepasse[]> {
  exigir(a, 'financeiro', 'ver');
  const rs = await db.select().from(repasse).orderBy(desc(repasse.quarta), desc(repasse.criadoEm));
  if (!rs.length) return [];
  // Shows de cada repasse: os ativos apontam para ele; os de repasses cancelados ficam sem vínculo.
  const ligados = await db
    .select({ repasseId: lancamento.repasseId, e: evento })
    .from(lancamento)
    .innerJoin(evento, eq(evento.id, lancamento.eventoId))
    .where(and(inArray(lancamento.repasseId, rs.map((r) => r.id)), eq(lancamento.origemEvento, 'cache')));
  return rs.map((r) => ({
    id: r.id,
    quarta: r.quarta,
    dataRecebimento: r.dataRecebimento,
    valorRecebidoCentavos: r.valorRecebidoCentavos,
    valorEsperadoCentavos: r.valorEsperadoCentavos,
    diferencaCentavos: r.valorRecebidoCentavos - r.valorEsperadoCentavos,
    cancelado: r.cancelado,
    motivoCancelamento: r.motivoCancelamento,
    shows: ligados.filter((x) => x.repasseId === r.id).map((x) => rotuloEvento(x.e)),
  }));
}

export type AlertaRepasse =
  | { tipo: 'sem_repasse'; quarta: string; esperadoCentavos: number; shows: number }
  | { tipo: 'diferenca'; quarta: string; repasseId: string; diferencaCentavos: number };

/** Dias em que um repasse com diferença continua avisando no painel. */
export const DIAS_ALERTA_DIFERENCA = 30;

/**
 * "Repasse de quarta sem correspondência": quarta que já passou com show esperado e sem repasse,
 * ou repasse registrado com diferença (nos últimos 30 dias). Sem Financeiro, nenhum alerta.
 */
export async function alertasDeRepasse(db: Db, a: Acesso, hoje: string): Promise<AlertaRepasse[]> {
  if (!tem(a, 'financeiro', 'ver')) return [];
  const alertas: AlertaRepasse[] = (await quartasDeRepasse(db, a))
    .filter((q) => q.quarta < hoje)
    .map((q) => ({ tipo: 'sem_repasse', quarta: q.quarta, esperadoCentavos: q.esperadoCentavos, shows: q.shows.length }));
  const recentes = await db
    .select()
    .from(repasse)
    .where(and(eq(repasse.cancelado, false), gte(repasse.quarta, somarDias(hoje, -DIAS_ALERTA_DIFERENCA))))
    .orderBy(asc(repasse.quarta));
  for (const r of recentes) {
    const diferenca = r.valorRecebidoCentavos - r.valorEsperadoCentavos;
    if (diferenca !== 0) alertas.push({ tipo: 'diferenca', quarta: r.quarta, repasseId: r.id, diferencaCentavos: diferenca });
  }
  return alertas;
}
