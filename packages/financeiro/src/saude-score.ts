/**
 * Saúde financeira e score de crédito do próprio titular (PF/PJ).
 *
 * - Score: histórico imutável das consultas (digitado ou vindo de integração oficial).
 *   Nunca é de terceiros: só o titular cadastra e vê o seu (o administrador vê todos).
 * - Indicadores: traz o retrato mensal do "Saúde do caixa" (já existente) para o histórico,
 *   para mostrar evolução sem duplicar a regra de recomendação.
 * - Planos: sugestões do consultor de IA, aceitas/descartadas uma a uma. Nada financeiro
 *   (pagamento, empréstimo, renegociação) é executado daqui.
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { planoMelhoria, planoMelhoriaAcao, saudeFinanceiraHistorico, scoreCredito } from '@djboss/db/schema';
import { ehAdministrador, executarComo, exigir, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';
import { validar } from './validar';

// ---------------------------------------------------------------------------
// Regras puras (testáveis sem banco)
// ---------------------------------------------------------------------------

/** Só CPF (11 dígitos) para PF e CNPJ (14) para PJ, só números. */
export function documentoValido(escopo: Escopo, documento: string): boolean {
  const d = documento.replace(/\D/g, '');
  return escopo === 'pf' ? /^\d{11}$/.test(d) : /^\d{14}$/.test(d);
}

/** Rótulo curto do score dentro da escala oficial (quando a fonte informa a escala). */
export function faixaDoScore(pontuacao: number, minima: number | null, maxima: number | null): string {
  if (minima == null || maxima == null || maxima <= minima) return 'Sem escala informada';
  const p = (pontuacao - minima) / (maxima - minima);
  if (p < 0.33) return 'Baixa';
  if (p < 0.66) return 'Média';
  return 'Alta';
}

export interface PontoScore {
  dataConsulta: string;
  pontuacao: number;
}

export interface EvolucaoScore {
  atual: number | null;
  anterior: number | null;
  variacao: number | null;
  /** 'melhorou', 'piorou', 'estavel' ou 'semHistorico'. */
  tendencia: 'melhorou' | 'piorou' | 'estavel' | 'semHistorico';
  menor: number | null;
  maior: number | null;
}

/** Evolução (do mais antigo ao mais novo): último score, o anterior e a variação. */
export function calcularEvolucao(pontos: PontoScore[]): EvolucaoScore {
  const ordenados = [...pontos].sort((a, b) => a.dataConsulta.localeCompare(b.dataConsulta));
  if (!ordenados.length) return { atual: null, anterior: null, variacao: null, tendencia: 'semHistorico', menor: null, maior: null };
  const atual = ordenados[ordenados.length - 1]!.pontuacao;
  const anterior = ordenados.length > 1 ? ordenados[ordenados.length - 2]!.pontuacao : null;
  const variacao = anterior == null ? null : atual - anterior;
  const valores = ordenados.map((p) => p.pontuacao);
  return {
    atual,
    anterior,
    variacao,
    tendencia: variacao == null || variacao === 0 ? (variacao === 0 ? 'estavel' : 'semHistorico') : variacao > 0 ? 'melhorou' : 'piorou',
    menor: Math.min(...valores),
    maior: Math.max(...valores),
  };
}

/**
 * Lê uma pontuação digitada: inteiro de 0 a 1000 (as escalas oficiais do Serasa Score
 * vão de 0 a 1000). Recusa texto, negativo e valor acima da escala.
 */
export function lerPontuacao(texto: string): number {
  const t = texto.trim();
  if (!/^\d{1,4}$/.test(t)) throw new Error('Digite a pontuação só com números (ex.: 745).');
  const n = Number(t);
  if (n < 0 || n > 1000) throw new Error('A pontuação do Serasa Score vai de 0 a 1000.');
  return n;
}

/** Média mensal dos indicadores (saldo e gasto) para a tendência do painel. */
export function mediaMensal(historico: { saldoCentavos: number; gastoMedioCentavos: number }[]): { saldoCentavos: number; gastoMedioCentavos: number } | null {
  if (!historico.length) return null;
  const s = historico.reduce((x, h) => x + h.saldoCentavos, 0);
  const g = historico.reduce((x, h) => x + h.gastoMedioCentavos, 0);
  return { saldoCentavos: Math.round(s / historico.length), gastoMedioCentavos: Math.round(g / historico.length) };
}

// ---------------------------------------------------------------------------
// Score: cadastro e histórico
// ---------------------------------------------------------------------------

const esquemaScore = z.object({
  escopo: z.enum(['pj', 'pf']),
  documento: z.string().trim().min(11, 'Informe o CPF (PF) ou o CNPJ (PJ).').max(20),
  pontuacao: z.number().int().min(0).max(1000, 'A pontuação do Serasa Score vai de 0 a 1000.'),
  escalaMinima: z.number().int().min(0).max(1000).optional(),
  escalaMaxima: z.number().int().min(1).max(1000).optional(),
  informacoesOficiais: z.string().trim().max(4000).optional(),
  dataConsulta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Escolha a data da consulta.'),
  fonte: z.enum(['manual', 'integracao_oficial', 'documento']).default('manual'),
  fonteDetalhe: z.string().trim().max(120).optional(),
  observacoes: z.string().trim().max(4000).optional(),
});

export interface ScoreRegistrado {
  id: string;
  escopo: Escopo;
  pontuacao: number;
  dataConsulta: string;
  fonte: string;
}

/**
 * Registra a consulta do próprio titular. No mesmo dia, para o mesmo documento, o valor é
 * atualizado (uma consulta por dia). Só o titular cadastra o seu; o administrador também pode.
 */
export async function registrarScore(db: Db, a: Acesso, dados: z.input<typeof esquemaScore>): Promise<ScoreRegistrado> {
  exigir(a, 'financeiro', 'editar');
  const d = validar(esquemaScore, dados);
  const documento = d.documento.replace(/\D/g, '');
  if (!documentoValido(d.escopo, documento)) {
    throw new Error(d.escopo === 'pf' ? 'O CPF tem 11 números.' : 'O CNPJ tem 14 números.');
  }
  if (d.escalaMinima != null && d.escalaMaxima != null && d.escalaMinima >= d.escalaMaxima) {
    throw new Error('A escala mínima precisa ser menor que a máxima.');
  }
  if (d.escalaMaxima != null && d.pontuacao > d.escalaMaxima) throw new Error('A pontuação passou da escala máxima informada.');
  return executarComo(db, a.usuarioId, async (tx) => {
    const [linha] = await tx
      .insert(scoreCredito)
      .values({
        escopo: d.escopo,
        titularId: a.usuarioId,
        documento,
        pontuacao: d.pontuacao,
        escalaMinima: d.escalaMinima ?? null,
        escalaMaxima: d.escalaMaxima ?? null,
        informacoesOficiais: d.informacoesOficiais ?? null,
        dataConsulta: d.dataConsulta,
        fonte: d.fonte,
        fonteDetalhe: d.fonteDetalhe ?? null,
        observacoes: d.observacoes ?? null,
        criadoPor: a.usuarioId,
      })
      .onConflictDoUpdate({
        target: [scoreCredito.titularId, scoreCredito.escopo, scoreCredito.documento, scoreCredito.dataConsulta],
        set: {
          pontuacao: d.pontuacao,
          escalaMinima: d.escalaMinima ?? null,
          escalaMaxima: d.escalaMaxima ?? null,
          informacoesOficiais: d.informacoesOficiais ?? null,
          fonte: d.fonte,
          fonteDetalhe: d.fonteDetalhe ?? null,
          observacoes: d.observacoes ?? null,
        },
      })
      .returning({ id: scoreCredito.id, escopo: scoreCredito.escopo, pontuacao: scoreCredito.pontuacao, dataConsulta: scoreCredito.dataConsulta, fonte: scoreCredito.fonte });
    return { ...linha!, escopo: linha!.escopo as Escopo };
  });
}

/** Consultas de um escopo do titular (o administrador vê as de todos), da mais nova à mais antiga. */
export async function listarScores(db: Db, a: Acesso, escopo: Escopo): Promise<
  { id: string; pontuacao: number; dataConsulta: string; fonte: string; fonteDetalhe: string | null; informacoesOficiais: string | null; observacoes: string | null; titularId: string; titularNome: string; escalaMinima: number | null; escalaMaxima: number | null }[]
> {
  exigir(a, 'financeiro', 'ver');
  const r = await db
    .select({
      id: scoreCredito.id,
      pontuacao: scoreCredito.pontuacao,
      dataConsulta: scoreCredito.dataConsulta,
      fonte: scoreCredito.fonte,
      fonteDetalhe: scoreCredito.fonteDetalhe,
      informacoesOficiais: scoreCredito.informacoesOficiais,
      observacoes: scoreCredito.observacoes,
      titularId: scoreCredito.titularId,
      titularNome: sql<string>`(select nome from usuario where id = ${scoreCredito.titularId})`,
      escalaMinima: scoreCredito.escalaMinima,
      escalaMaxima: scoreCredito.escalaMaxima,
    })
    .from(scoreCredito)
    .where(and(eq(scoreCredito.escopo, escopo), ehAdministrador(a) ? undefined : eq(scoreCredito.titularId, a.usuarioId)))
    .orderBy(desc(scoreCredito.dataConsulta));
  return r;
}

// ---------------------------------------------------------------------------
// Indicadores mensais (retrato do Saúde do caixa)
// ---------------------------------------------------------------------------

/** Grava (ou atualiza) o retrato do mês atual: chamado ao abrir a área de saúde. */
export async function registrarRetratoSaude(
  db: Db,
  a: Acesso,
  escopo: Escopo,
  dados: { competencia: string; saldoCentavos: number; gastoMedioCentavos: number; folegoDecimos: number | null; nivel: string },
): Promise<void> {
  exigir(a, 'financeiro', 'ver');
  if (!['critico', 'atencao', 'bom'].includes(dados.nivel)) throw new Error('Nível inválido.');
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .insert(saudeFinanceiraHistorico)
      .values({
        escopo,
        competencia: dados.competencia,
        saldoCentavos: dados.saldoCentavos,
        gastoMedioCentavos: dados.gastoMedioCentavos,
        folegoDecimos: dados.folegoDecimos,
        nivel: dados.nivel,
      })
      .onConflictDoUpdate({
        target: [saudeFinanceiraHistorico.escopo, saudeFinanceiraHistorico.competencia],
        set: {
          saldoCentavos: dados.saldoCentavos,
          gastoMedioCentavos: dados.gastoMedioCentavos,
          folegoDecimos: dados.folegoDecimos,
          nivel: dados.nivel,
        },
      }),
  );
}

export async function historicoSaude(db: Db, a: Acesso, escopo: Escopo, meses = 12) {
  exigir(a, 'financeiro', 'ver');
  return db
    .select()
    .from(saudeFinanceiraHistorico)
    .where(eq(saudeFinanceiraHistorico.escopo, escopo))
    .orderBy(desc(saudeFinanceiraHistorico.competencia))
    .limit(meses);
}

// ---------------------------------------------------------------------------
// Planos de melhoria
// ---------------------------------------------------------------------------

const esquemaAcao = z.object({
  problema: z.string().trim().min(1).max(500),
  evidencia: z.string().trim().min(1).max(800),
  impacto: z.string().trim().min(1).max(500),
  acao: z.string().trim().min(1).max(800),
  prioridade: z.enum(['alta', 'media', 'baixa']).default('media'),
  prazoSugerido: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  acompanhamento: z.string().trim().min(1).max(500),
});

const esquemaPlano = z.object({
  escopo: z.enum(['pj', 'pf']),
  titulo: z.string().trim().min(1, 'Dê um título ao plano.').max(120),
  dias: z.union([z.literal(30), z.literal(60), z.literal(90)]),
  inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  acoes: z.array(esquemaAcao).min(1, 'O plano precisa de pelo menos uma ação.').max(30),
});

/** Salva um plano sugerido (pelo Cloud) com suas ações. Só o titular do seu escopo. */
export async function salvarPlanoMelhoria(db: Db, a: Acesso, dados: z.input<typeof esquemaPlano>): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  const d = validar(esquemaPlano, dados);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [p] = await tx
      .insert(planoMelhoria)
      .values({ escopo: d.escopo, titularId: a.usuarioId, titulo: d.titulo, dias: d.dias, inicio: d.inicio, criadoPor: a.usuarioId })
      .returning({ id: planoMelhoria.id });
    await tx.insert(planoMelhoriaAcao).values(
      d.acoes.map((x, i) => ({
        planoId: p!.id,
        ordem: i,
        problema: x.problema,
        evidencia: x.evidencia,
        impacto: x.impacto,
        acao: x.acao,
        prioridade: x.prioridade,
        prazoSugerido: x.prazoSugerido ?? null,
        acompanhamento: x.acompanhamento,
      })),
    );
    return p!.id;
  });
}

/** Ações que a pessoa aceitou (pendentes) ou já fez; descartadas não aparecem. */
export async function acoesDoPlano(db: Db, a: Acesso, planoId: string) {
  exigir(a, 'financeiro', 'ver');
  return db
    .select()
    .from(planoMelhoriaAcao)
    .where(and(eq(planoMelhoriaAcao.planoId, planoId), sql`${planoMelhoriaAcao.situacao} <> 'descartada'`))
    .orderBy(asc(planoMelhoriaAcao.ordem));
}

export async function listarPlanos(db: Db, a: Acesso, escopo: Escopo) {
  exigir(a, 'financeiro', 'ver');
  return db
    .select()
    .from(planoMelhoria)
    .where(and(eq(planoMelhoria.escopo, escopo), eq(planoMelhoria.titularId, a.usuarioId)))
    .orderBy(desc(planoMelhoria.criadoEm));
}

/** Marca uma ação como feita (com data) ou descartada. Nada é apagado. */
export async function decidirAcaoPlano(db: Db, a: Acesso, acaoId: string, decisao: 'feita' | 'descartada' | 'pendente'): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  await executarComo(db, a.usuarioId, async (tx) => {
    const [linha] = await tx
      .select({ titularId: planoMelhoria.titularId })
      .from(planoMelhoriaAcao)
      .innerJoin(planoMelhoria, eq(planoMelhoria.id, planoMelhoriaAcao.planoId))
      .where(eq(planoMelhoriaAcao.id, acaoId));
    if (!linha) throw new Error('Ação não encontrada.');
    if (linha.titularId !== a.usuarioId && !ehAdministrador(a)) throw new Error('Esta ação não é sua.');
    await tx
      .update(planoMelhoriaAcao)
      .set({ situacao: decisao, feitoEm: decisao === 'feita' ? new Date() : null })
      .where(eq(planoMelhoriaAcao.id, acaoId));
  });
}
