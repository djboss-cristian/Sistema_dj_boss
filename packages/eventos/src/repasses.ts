import { and, asc, between, desc, eq, gt, gte, inArray, isNotNull, isNull, ne, notExists, sql } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { caixa, conta, evento, eventoParcela, lancamento, repasse, transacaoBancaria } from '@djboss/db/schema';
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
  /** Valor da quarta: cachê artístico + ajuda de custo. */
  cacheCentavos: number;
  /** Ajuda de custo dentro do valor (só na última parcela). */
  ajudaCentavos: number;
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
    .where(and(isNotNull(lancamento.origemEvento), eq(lancamento.status, 'previsto'), vivo(lancamento), vivo(evento)))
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
      ajudaCentavos: 0,
      comissaoCentavos: 0,
      esperadoCentavos: 0,
    };
    if (l.origemEvento === 'cache') {
      s.cacheCentavos += l.valorCentavos ?? 0;
      if (l.parcelaNumero) {
        const n = `${l.parcelaNumero}/${l.parcelaTotal}`;
        s.parcela = s.parcela ? `${s.parcela}, ${n}` : n;
      }
    } else if (l.origemEvento === 'ajuda') {
      s.cacheCentavos += l.valorCentavos ?? 0;
      s.ajudaCentavos += l.valorCentavos ?? 0;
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
  /** Crédito do banco que é este depósito: o valor e a data passam a ser os do banco. */
  transacaoId: z.uuid().nullish(),
});
export type NovoRepasse = z.input<typeof esquemaRepasse>;

const ehQuarta = (data: string) => {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a!, m! - 1, d!)).getUTCDay() === 3;
};

/**
 * Registra o depósito da agência: o cachê, a ajuda de custo e a comissão dos shows escolhidos viram pagos.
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
    let credito: typeof transacaoBancaria.$inferSelect | undefined;
    if (d.transacaoId) {
      [credito] = await tx.select().from(transacaoBancaria).where(eq(transacaoBancaria.id, d.transacaoId));
      if (!credito) throw new Error('Movimento do banco não encontrado.');
      if (credito.repasseId || credito.lancamentoId) throw new Error('Este movimento do banco já está ligado a outro registro.');
      if (credito.valorCentavos <= 0 || credito.escopo !== 'pj' || credito.cartaoId) {
        throw new Error('Escolha um crédito na conta da empresa (PJ) para este recebimento.');
      }
      d.valorRecebidoCentavos = credito.valorCentavos;
      d.dataRecebimento = credito.data;
      d.contaId = d.contaId ?? credito.contaId;
    }
    const [cx] = d.caixaId
      ? await tx.select().from(caixa).where(and(eq(caixa.id, d.caixaId), eq(caixa.ativo, true)))
      : await tx.select().from(caixa).where(and(eq(caixa.tipo, 'operacional_pj'), eq(caixa.ativo, true)));
    if (!cx) throw new Error('Caixa não encontrado ou desativado.');
    if (d.contaId) {
      const [ct] = await tx.select().from(conta).where(eq(conta.id, d.contaId));
      if (!ct || ct.caixaId !== cx.id) throw new Error('A conta escolhida é de outro caixa.');
    }

    const ids = [...new Set(d.eventoIds)];
    const eventos = await tx.select().from(evento).where(and(inArray(evento.id, ids), vivo(evento)));
    const ls = await tx
      .select()
      .from(lancamento)
      .where(and(inArray(lancamento.eventoId, ids), isNotNull(lancamento.origemEvento), ne(lancamento.status, 'cancelado'), vivo(lancamento)));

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
        // Cachê e ajuda de custo entram (receitas); a comissão sai.
        esperado += (l.tipo === 'receita' ? 1 : -1) * (l.valorCentavos ?? 0);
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
    if (credito) {
      await tx.update(transacaoBancaria).set({ repasseId: r!.id, classe: 'conciliada' }).where(eq(transacaoBancaria.id, credito.id));
    }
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
    // O crédito do banco volta para conferir.
    await tx.update(transacaoBancaria).set({ repasseId: null, classe: 'pendente' }).where(eq(transacaoBancaria.repasseId, id));
  });
}

export interface CreditoSugerido {
  transacaoId: string;
  data: string;
  descricao: string;
  valorCentavos: number;
  /** Banco − esperado (negativo: veio a menos). */
  diferencaCentavos: number;
  /** Qual dos valores esperados este crédito parece pagar (o mais próximo). */
  esperadoCentavos: number;
}

/**
 * Parcelas de shows (do CRM ou direto) ainda não recebidas, com o valor em aberto e vencimento na
 * janela de uma quarta. Entram junto com os repasses na sugestão do crédito do banco.
 */
export async function parcelasParaQuarta(
  db: Db,
  a: Acesso,
  quarta: string,
): Promise<{ eventoId: string; eventoNome: string; numero: number; total: number; vencimento: string; valorCentavos: number }[]> {
  exigir(a, 'financeiro', 'ver');
  const linhas = await db
    .select({
      eventoId: eventoParcela.eventoId,
      eventoNome: evento.nome,
      numero: eventoParcela.numero,
      total: eventoParcela.total,
      vencimento: eventoParcela.vencimento,
      valorCentavos: eventoParcela.valorCentavos,
    })
    .from(eventoParcela)
    .innerJoin(evento, eq(evento.id, eventoParcela.eventoId))
    .where(
      and(
        eq(eventoParcela.ativo, true),
        eq(eventoParcela.recebidaAntesDoControle, false),
        vivo(evento),
        between(eventoParcela.vencimento, somarDias(quarta, -JANELA_CREDITO.antes), somarDias(quarta, JANELA_CREDITO.depois)),
        // Sem lançamento de cachê pago para esta parcela: ela ainda não entrou.
        notExists(
          db
            .select({ x: sql`1` })
            .from(lancamento)
            .where(
              and(
                eq(lancamento.eventoId, eventoParcela.eventoId),
                eq(lancamento.parcelaNumero, eventoParcela.numero),
                eq(lancamento.origemEvento, 'cache'),
                eq(lancamento.status, 'pago'),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(eventoParcela.vencimento), asc(evento.nome));
  return linhas;
}

/** Janela em que o depósito da agência costuma aparecer: 2 dias antes até 7 dias depois da quarta. */
export const JANELA_CREDITO = { antes: 2, depois: 7 } as const;
/** Sem o valor exato, aceita como sugestão um crédito até 10% diferente do esperado. */
export const TOLERANCIA_CREDITO = 0.1;

/**
 * Crédito da conta PJ, ainda sem lançamento e sem recebimento, que parece ser um depósito da quarta:
 * primeiro o valor exato, senão o mais próximo (até 10%), e entre iguais o mais perto da quarta.
 * Recebe um valor esperado ou uma lista (repasse dos shows + parcelas do CRM), e devolve qual deles.
 */
export async function creditoParaQuarta(
  db: Db,
  a: Acesso,
  quarta: string,
  esperado: number | { valorCentavos: number }[],
): Promise<CreditoSugerido | null> {
  exigir(a, 'financeiro', 'ver');
  const esperados = (Array.isArray(esperado) ? esperado.map((e) => e.valorCentavos) : [esperado]).filter((v) => v > 0);
  if (!esperados.length) return null;
  const candidatos = await db
    .select()
    .from(transacaoBancaria)
    .where(
      and(
        eq(transacaoBancaria.escopo, 'pj'),
        gt(transacaoBancaria.valorCentavos, 0),
        eq(transacaoBancaria.classe, 'pendente'),
        isNull(transacaoBancaria.lancamentoId),
        isNull(transacaoBancaria.repasseId),
        isNull(transacaoBancaria.cartaoId),
        between(transacaoBancaria.data, somarDias(quarta, -JANELA_CREDITO.antes), somarDias(quarta, JANELA_CREDITO.depois)),
      ),
    );
  const distancia = (d: string) => Math.abs(Date.parse(`${d}T00:00:00Z`) - Date.parse(`${quarta}T00:00:00Z`));
  // Para cada crédito, o valor esperado mais próximo que esteja dentro da tolerância.
  const pares = candidatos
    .flatMap((t) => esperados.map((alvo) => ({ t, alvo, dif: Math.abs(t.valorCentavos - alvo) })))
    .filter((p) => p.dif <= p.alvo * TOLERANCIA_CREDITO)
    .sort((x, y) => x.dif - y.dif || distancia(x.t.data) - distancia(y.t.data));
  const melhor = pares[0];
  if (!melhor) return null;
  return {
    transacaoId: melhor.t.id,
    data: melhor.t.data,
    descricao: melhor.t.descricao,
    valorCentavos: melhor.t.valorCentavos,
    diferencaCentavos: melhor.t.valorCentavos - melhor.alvo,
    esperadoCentavos: melhor.alvo,
  };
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
    .where(and(inArray(lancamento.repasseId, rs.map((r) => r.id)), eq(lancamento.origemEvento, 'cache'), vivo(lancamento), vivo(evento)));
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
