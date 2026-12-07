import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { dispositivo, preferencia } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, itensDoMenu, type Acesso } from './acesso';
import { FUSO } from './formatos';

/** Minutos sem uso até o bloqueio automático que a pessoa pode escolher. */
export const OPCOES_INATIVIDADE = [15, 30, 60, 120, 480] as const;

export interface ConfigInatividade {
  /** Maior tempo permitido para quem não é administrador. */
  maxOutros: number;
  /** Maior tempo permitido para o administrador. */
  maxAdmin: number;
}

/** Valores de fábrica. A Configuração da empresa (Task 9) passa a ser a fonte. */
export const CONFIG_INATIVIDADE_PADRAO: ConfigInatividade = { maxOutros: 120, maxAdmin: 480 };

export function limiteDeInatividade(a: Acesso, cfg: ConfigInatividade = CONFIG_INATIVIDADE_PADRAO): number {
  return ehAdministrador(a) ? cfg.maxAdmin : cfg.maxOutros;
}

export function opcoesDeInatividade(a: Acesso, cfg: ConfigInatividade = CONFIG_INATIVIDADE_PADRAO): number[] {
  const limite = limiteDeInatividade(a, cfg);
  return OPCOES_INATIVIDADE.filter((m) => m <= limite);
}

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:MM.');

export const TIPOS_DE_AVISO = ['contas', 'resumo', 'acessos'] as const;
export type TipoDeAviso = (typeof TIPOS_DE_AVISO)[number];

/** Nome de cada tipo de aviso na tela. */
export const NOMES_TIPO_AVISO: Record<TipoDeAviso, string> = {
  contas: 'Contas a vencer e atrasadas',
  resumo: 'Resumo da semana',
  acessos: 'Revisão mensal de acessos',
};

/** Tipo do aviso, a partir da chave que a rotina gera. */
export function tipoDoAviso(chave: string): TipoDeAviso {
  if (chave.startsWith('resumo-semanal')) return 'resumo';
  if (chave.startsWith('revisao-permissoes')) return 'acessos';
  return 'contas';
}

/** Valida cada preferência. Os minutos de inatividade têm o limite checado à parte, pois dependem da pessoa. */
export const PREFERENCIAS = {
  minutos_inatividade: z.number().int().refine((m) => (OPCOES_INATIVIDADE as readonly number[]).includes(m), 'Escolha um dos tempos da lista.'),
  tela_inicial: z.enum(['painel', 'eventos', 'financeiro']),
  escopo_inicial: z.enum(['pj', 'pf']),
  ocultar_saldos: z.boolean(),
  agenda_vista: z.enum(['calendario', 'cascata']),
  tamanho_texto: z.enum(['normal', 'grande']),
  densidade: z.enum(['confortavel', 'compacta']),
  avisos: z.object({
    tipos: z.array(z.enum(TIPOS_DE_AVISO)),
    canais: z.array(z.enum(['push', 'email'])),
    silencioDe: hhmm,
    silencioAte: hhmm,
  }),
} as const;

export type ChavePreferencia = keyof typeof PREFERENCIAS;

/**
 * Para onde a "Tela inicial" leva quem abre "/". Painel (ou tela que a pessoa não pode ver): null, fica no Painel.
 * O destino nunca é "/", então não há volta em círculo.
 */
export function destinoDaTelaInicial(a: Acesso, tela: z.infer<(typeof PREFERENCIAS)['tela_inicial']>): '/eventos' | '/financeiro' | null {
  if (tela === 'painel') return null;
  return itensDoMenu(a).includes(tela) ? (`/${tela}` as const) : null;
}
export type MinhasPreferencias = { [K in ChavePreferencia]: z.infer<(typeof PREFERENCIAS)[K]> };
export type PreferenciaDeAvisos = MinhasPreferencias['avisos'];

export const AVISOS_PADRAO: PreferenciaDeAvisos = {
  tipos: [...TIPOS_DE_AVISO],
  canais: ['push'],
  silencioDe: '22:00',
  silencioAte: '07:00',
};

function padroes(minutosPadrao: number): MinhasPreferencias {
  return {
    minutos_inatividade: minutosPadrao,
    tela_inicial: 'painel',
    escopo_inicial: 'pj',
    ocultar_saldos: true,
    agenda_vista: 'calendario',
    tamanho_texto: 'normal',
    densidade: 'confortavel',
    avisos: AVISOS_PADRAO,
  };
}

export interface OpcoesDeLeitura {
  cfg?: ConfigInatividade;
  /** Tempo de quem ainda não escolheu (vem do ambiente). */
  minutosPadrao?: number;
}

/** Junta o que está salvo com os padrões; valor salvo que não vale mais cai para o padrão. */
function mesclar(linhas: { chave: string; valor: unknown }[], base: MinhasPreferencias): MinhasPreferencias {
  const r: Record<string, unknown> = { ...base };
  for (const l of linhas) {
    if (!(l.chave in PREFERENCIAS)) continue;
    const ok = PREFERENCIAS[l.chave as ChavePreferencia].safeParse(l.valor);
    if (ok.success) r[l.chave] = ok.data;
  }
  return r as MinhasPreferencias;
}

/** Preferências da própria pessoa, com padrão para o que ela não escolheu. */
export async function lerMinhasPreferencias(db: Db, a: Acesso, opcoes: OpcoesDeLeitura = {}): Promise<MinhasPreferencias> {
  const cfg = opcoes.cfg ?? CONFIG_INATIVIDADE_PADRAO;
  const linhas = await db.select({ chave: preferencia.chave, valor: preferencia.valor }).from(preferencia).where(eq(preferencia.usuarioId, a.usuarioId));
  const p = mesclar(linhas, padroes(opcoes.minutosPadrao ?? 30));
  // Se o limite caiu depois da escolha (ou o padrão do ambiente passa dele), vale o limite.
  const limite = limiteDeInatividade(a, cfg);
  if (p.minutos_inatividade > limite) p.minutos_inatividade = limite;
  return p;
}

/** Preferência de avisos de uma pessoa, para a rotina de envio (sem sessão). */
export async function lerPreferenciaDeAvisos(db: Db, usuarioId: string): Promise<PreferenciaDeAvisos> {
  const [l] = await db
    .select({ valor: preferencia.valor })
    .from(preferencia)
    .where(and(eq(preferencia.usuarioId, usuarioId), eq(preferencia.chave, 'avisos')));
  const ok = l ? PREFERENCIAS.avisos.safeParse(l.valor) : null;
  return ok?.success ? ok.data : AVISOS_PADRAO;
}

/** Grava uma preferência da própria pessoa. Recusa chave desconhecida, valor inválido e minutos acima do limite. */
export async function salvarMinhaPreferencia(
  db: Db,
  a: Acesso,
  chave: string,
  valor: unknown,
  cfg: ConfigInatividade = CONFIG_INATIVIDADE_PADRAO,
): Promise<void> {
  if (!a.ativo) throw new AcessoNegado();
  if (!(chave in PREFERENCIAS)) throw new Error('Preferência desconhecida.');
  const ok = PREFERENCIAS[chave as ChavePreferencia].safeParse(valor);
  if (!ok.success) throw new Error(ok.error.issues[0]?.message ?? 'Valor inválido.');
  if (chave === 'minutos_inatividade') {
    const limite = limiteDeInatividade(a, cfg);
    if ((ok.data as number) > limite) throw new Error(`O tempo sem uso pode ser de no máximo ${limite} minutos.`);
  }
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .insert(preferencia)
      .values({ usuarioId: a.usuarioId, chave, valor: ok.data })
      .onConflictDoUpdate({ target: [preferencia.usuarioId, preferencia.chave], set: { valor: ok.data, atualizadoEm: new Date() } }),
  );
}

const emMinutos = (hhmmTexto: string) => Number(hhmmTexto.slice(0, 2)) * 60 + Number(hhmmTexto.slice(3, 5));

/** Verdadeiro dentro do horário de silêncio. A janela pode atravessar a meia-noite (22:00 a 07:00). */
export function emSilencio(agoraHHMM: string, de: string, ate: string): boolean {
  const agora = emMinutos(agoraHHMM);
  const ini = emMinutos(de);
  const fim = emMinutos(ate);
  if (ini === fim) return false;
  return ini < fim ? agora >= ini && agora < fim : agora >= ini || agora < fim;
}

/** Hora atual de São Paulo no formato HH:MM. */
export function agoraEmSaoPaulo(quando: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(quando);
}

/**
 * "Sair dos outros aparelhos": desconecta todos os aparelhos da pessoa, menos o atual.
 * Devolve quantos foram desconectados.
 */
export async function desconectarOutrosAparelhos(db: Db, a: Acesso, identificadorAtual: string): Promise<number> {
  if (!a.ativo) throw new AcessoNegado();
  if (!identificadorAtual) throw new Error('Não foi possível identificar este aparelho. Entre de novo.');
  const r = await executarComo(db, a.usuarioId, (tx) =>
    tx
      .update(dispositivo)
      .set({ revogadoEm: sql`now()` })
      .where(and(eq(dispositivo.usuarioId, a.usuarioId), ne(dispositivo.identificador, identificadorAtual), isNull(dispositivo.revogadoEm)))
      .returning({ id: dispositivo.id }),
  );
  return r.length;
}
