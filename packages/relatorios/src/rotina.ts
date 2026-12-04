/**
 * O que a rotina diária (/api/avisos/enviar) manda para cada pessoa:
 * - os avisos de vencimento do Financeiro (quem tem Financeiro);
 * - na segunda, o resumo semanal (cada um vê só o que pode; sem Financeiro, sem valores);
 * - no dia 1º, o lembrete de revisar usuários e permissões (só o administrador).
 * Cada aviso sai uma vez por pessoa: rodar a rotina de novo não repete.
 */
import type { Db } from '@djboss/db';
import { carregarAcesso, ehAdministrador, podeVerRelatorioFinanceiro, tem, type Acesso } from '@djboss/core';
import { alertasDeRepasse, listarEventos, podeVerAgenda, quartasDeRepasse, resumoDeEventos } from '@djboss/eventos';
import { avisosDoDia, registrarAviso, resumoDoPainel, somarDias, type Aviso, type Escopo } from '@djboss/financeiro';
import { relatorioDoPeriodo } from './financeiro';
import { inicioDaSemana, type Intervalo } from './periodos';

export interface ResumoSemanal {
  /** Esta semana (segunda a domingo). */
  semana: Intervalo;
  semanaPassada: Intervalo;
  comValores: boolean;
  /** Resultado da semana passada por caixa. Null sem Financeiro e Relatórios. */
  resultados: { escopo: Escopo; entradasCentavos: number; saidasCentavos: number; resultadoCentavos: number }[] | null;
  /** Shows (não cancelados) desta semana. Null sem acesso à agenda. */
  shows: { id: string; nome: string; data: string; cidade: string; status: 'verde' | 'amarelo' | 'cinza' }[] | null;
  /** Contas desta semana (e as atrasadas) por caixa. Null sem Financeiro. */
  contas:
    | { escopo: Escopo; pagarQuantidade: number; pagarCentavos: number; receberQuantidade: number; receberCentavos: number; atrasadas: number }[]
    | null;
  /** Recebimento da agência esperado na quarta desta semana. Null sem Financeiro. */
  quarta: { data: string; esperadoCentavos: number } | null;
  /** Alertas abertos, em texto curto. */
  alertas: string[];
}

const ESCOPOS: Escopo[] = ['pj', 'pf'];
const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export async function resumoSemanal(db: Db, a: Acesso, hoje: string): Promise<ResumoSemanal> {
  const segunda = inicioDaSemana(hoje);
  const semana = { de: segunda, ate: somarDias(segunda, 6) };
  const semanaPassada = { de: somarDias(segunda, -7), ate: somarDias(segunda, -1) };
  const financeiro = tem(a, 'financeiro', 'ver');
  const alertas: string[] = [];

  const resultados =
    podeVerRelatorioFinanceiro(a)
      ? await Promise.all(
          ESCOPOS.map(async (escopo) => {
            const r = await relatorioDoPeriodo(db, a, { escopo, granularidade: 'semana', referencia: semanaPassada.de });
            return { escopo, entradasCentavos: r.atual.entradasCentavos, saidasCentavos: r.atual.saidasCentavos, resultadoCentavos: r.atual.resultadoCentavos };
          }),
        )
      : null;

  let contas: ResumoSemanal['contas'] = null;
  let quarta: ResumoSemanal['quarta'] = null;
  if (financeiro) {
    const dias = Math.max(0, (Date.parse(semana.ate) - Date.parse(hoje)) / 86_400_000);
    contas = await Promise.all(
      ESCOPOS.map(async (escopo) => {
        const p = await resumoDoPainel(db, a, hoje, escopo, dias);
        const pagar = [...p.pagarAtrasadas, ...p.pagarProximas];
        const receber = [...p.receberAtrasadas, ...p.receberProximas];
        return {
          escopo,
          pagarQuantidade: pagar.length,
          pagarCentavos: pagar.reduce((s, i) => s + i.valorCentavos, 0),
          receberQuantidade: receber.length,
          receberCentavos: receber.reduce((s, i) => s + i.valorCentavos, 0),
          atrasadas: p.pagarAtrasadas.length,
        };
      }),
    );
    const atrasadas = contas.reduce((s, x) => s + x.atrasadas, 0);
    if (atrasadas) alertas.push(plural(atrasadas, 'conta atrasada', 'contas atrasadas'));
    const q = (await quartasDeRepasse(db, a)).find((x) => x.quarta >= semana.de && x.quarta <= semana.ate);
    if (q) quarta = { data: q.quarta, esperadoCentavos: q.esperadoCentavos };
    const semCorrespondencia = await alertasDeRepasse(db, a, hoje);
    if (semCorrespondencia.length) alertas.push(plural(semCorrespondencia.length, 'recebimento de quarta sem correspondência', 'recebimentos de quarta sem correspondência'));
  }

  let shows: ResumoSemanal['shows'] = null;
  if (podeVerAgenda(a)) {
    const eventos = await listarEventos(db, a, semana);
    shows = eventos
      .filter((e) => e.status !== 'cinza')
      .map((e) => ({ id: e.id, nome: e.nome, data: e.data, cidade: e.uf ? `${e.cidade} (${e.uf})` : e.cidade, status: e.status }));
    const reservas = (await resumoDeEventos(db, a, hoje)).reservasVencendo.length;
    if (reservas) alertas.push(plural(reservas, 'reserva com prazo vencendo', 'reservas com prazo vencendo'));
  }

  return { semana, semanaPassada, comValores: financeiro, resultados, shows, contas, quarta, alertas };
}

/** Texto do aviso do resumo (push). Sem valores para quem não tem Financeiro. */
export function avisoDoResumo(r: ResumoSemanal): Aviso {
  const partes: string[] = [];
  if (r.resultados) {
    partes.push(`Semana passada: ${r.resultados.map((x) => `${x.escopo.toUpperCase()} ${x.resultadoCentavos >= 0 ? '+' : '−'}${reais(Math.abs(x.resultadoCentavos))}`).join(', ')}.`);
  }
  if (r.shows) partes.push(`Esta semana: ${plural(r.shows.length, 'show', 'shows')}.`);
  if (r.contas) {
    const n = r.contas.reduce((s, x) => s + x.pagarQuantidade, 0);
    const v = r.contas.reduce((s, x) => s + x.pagarCentavos, 0);
    partes.push(`${plural(n, 'conta', 'contas')} a pagar (${reais(v)}).`);
  }
  if (r.quarta) partes.push(`Quarta ${dm(r.quarta.data)}: ${reais(r.quarta.esperadoCentavos)} esperados da agência.`);
  if (r.alertas.length) partes.push(`Atenção: ${r.alertas.join('; ')}.`);
  return {
    chave: `resumo-semanal:${r.semana.de}`,
    titulo: `Resumo da semana (${dm(r.semana.de)} a ${dm(r.semana.ate)})`,
    corpo: partes.join(' ') || 'Nada novo para esta semana.',
    url: '/',
  };
}

/** No dia 1º, o administrador recebe o lembrete de revisar quem tem acesso a quê. */
export function lembreteDePermissoes(a: Acesso, hoje: string): Aviso | null {
  if (!ehAdministrador(a) || hoje.slice(8, 10) !== '01') return null;
  return {
    chave: `revisao-permissoes:${hoje.slice(0, 7)}`,
    titulo: 'Revisão mensal de acessos',
    corpo: 'Confira quem está ativo e as permissões de cada pessoa em Usuários. Desligue quem não trabalha mais com você.',
    url: '/usuarios',
  };
}

const ehSegunda = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() === 1;

/** Todos os avisos do dia para a pessoa (sem controle de repetição). */
export async function avisosDaRotina(db: Db, a: Acesso, hoje: string): Promise<Aviso[]> {
  const avisos: Aviso[] = [];
  if (tem(a, 'financeiro', 'ver')) avisos.push(...(await avisosDoDia(db, a, hoje)));
  if (ehSegunda(hoje)) avisos.push(avisoDoResumo(await resumoSemanal(db, a, hoje)));
  const lembrete = lembreteDePermissoes(a, hoje);
  if (lembrete) avisos.push(lembrete);
  return avisos;
}

/** Os avisos que ainda não saíram para a pessoa; já ficam marcados como enviados. */
export async function avisosParaEnviar(db: Db, usuarioId: string, hoje: string): Promise<Aviso[]> {
  const a = await carregarAcesso(db, usuarioId).catch(() => null);
  if (!a?.ativo) return [];
  const novos: Aviso[] = [];
  for (const aviso of await avisosDaRotina(db, a, hoje)) {
    if (await registrarAviso(db, `${usuarioId}:${aviso.chave}`)) novos.push(aviso);
  }
  return novos;
}
