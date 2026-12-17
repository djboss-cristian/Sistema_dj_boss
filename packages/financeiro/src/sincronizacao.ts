/**
 * Busca de movimentos de uma conexão (botão "Buscar movimentos agora" e rotina diária).
 * Quem chama passa a função que conversa com o banco; aqui ficam as regras:
 * período (desde a última busca, com folga), consentimento vencido pausa a busca,
 * repetidos são ignorados e o resultado fica registrado na conexão.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { conexaoBancaria } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import { diasAvisoConsentimento, obterConexao, registrarSincronizacao, situacaoConsentimento, type Conexao } from './conexoes';
import { importarTransacoes, type TransacaoExterna } from './importacao';
import { hojeEmSaoPaulo, somarDias } from './regras';

export type BuscarMovimentos = (c: Conexao, de: string, ate: string) => Promise<TransacaoExterna[]>;

/** Primeira busca: 90 dias. Depois, desde o dia da última busca menos 5 dias (banco que lança atrasado). */
export const DIAS_PRIMEIRA_BUSCA = 90;
export const DIAS_FOLGA_BUSCA = 5;

export function periodoDeBusca(ultima: Date | null, hoje: string): { de: string; ate: string } {
  const de = ultima ? somarDias(hojeEmSaoPaulo(ultima), -DIAS_FOLGA_BUSCA) : somarDias(hoje, -DIAS_PRIMEIRA_BUSCA);
  return { de: de < somarDias(hoje, -DIAS_PRIMEIRA_BUSCA) ? somarDias(hoje, -DIAS_PRIMEIRA_BUSCA) : de, ate: hoje };
}

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Quantas vezes a busca do banco é tentada antes de desistir (provedor instável responde 5xx sem perder nada). */
export const TENTATIVAS_BUSCA = 3;
/** Espera entre tentativas: 1s, 2s (dobra). Injetável para o teste não dormir. */
export const ESPERA_BASE_MS = 1000;

/**
 * Busca com retentativa controlada. Só tenta de novo quando a falha pode ser passageira
 * (ver `valeTentarDeNovo`); erro de configuração ou credencial falha na hora.
 * Como a importação descarta repetidos (idExterno + provedor únicos), tentar de novo nunca duplica.
 */
export async function buscarComRetentativa(
  buscar: () => Promise<TransacaoExterna[]>,
  opcoes: { tentativas?: number; esperar?: (ms: number) => Promise<void>; erroDe?: (e: unknown) => string } = {},
): Promise<TransacaoExterna[]> {
  const tentativas = Math.max(1, opcoes.tentativas ?? TENTATIVAS_BUSCA);
  const esperar = opcoes.esperar ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let ultimo: unknown;
  for (let n = 1; n <= tentativas; n++) {
    try {
      return await buscar();
    } catch (e) {
      ultimo = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (n === tentativas || !valeTentarDeNovo(msg)) break;
      await esperar(ESPERA_BASE_MS * 2 ** (n - 1));
    }
  }
  throw ultimo instanceof Error ? ultimo : new Error('Falha ao buscar no banco.');
}

/** 5xx, tempo esgotado ou queda de rede: pode passar na próxima. 4xx, chave, autorização, arquivo: não. */
export function valeTentarDeNovo(mensagem: string): boolean {
  if (/vencid|autoriza|credencia|chave|configur|arquivo|não encontr|permiss/i.test(mensagem)) return false;
  return /(respondeu|status|recusou|timeout|tempo|ECONN|ETIMEDOUT|fetch failed|\b50[0-9]\b|\b429\b)/i.test(mensagem);
}

export async function sincronizarConexao(
  db: Db,
  acesso: Acesso,
  conexaoId: string,
  hoje: string,
  buscar: BuscarMovimentos,
  opcoes: { esperar?: (ms: number) => Promise<void> } = {},
): Promise<{ novas: number; repetidas: number; cartoesNaoIdentificados: string[] }> {
  exigir(acesso, 'financeiro', 'editar');
  const c = await obterConexao(db, acesso, conexaoId);
  if (!c.ativo) throw new Error('Esta conexão está desligada.');
  if (c.provedor === 'ofx' || c.provedor === 'csv') throw new Error('Esta conexão é por arquivo: use a importação de arquivo.');
  const s = situacaoConsentimento(c.consentimentoExpiraEm, hoje, await diasAvisoConsentimento(db));
  if (s.situacao === 'vencido') {
    throw new Error(
      `Autorização vencida em ${dataBR(c.consentimentoExpiraEm!)}: a busca está pausada até você renovar. Os movimentos já importados continuam aqui.`,
    );
  }
  const { de, ate } = periodoDeBusca(c.ultimaSincronizacao, hoje);
  let transacoes: TransacaoExterna[];
  try {
    transacoes = await buscarComRetentativa(() => buscar(c, de, ate), opcoes.esperar ? { esperar: opcoes.esperar } : {});
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Erro desconhecido ao buscar no banco.';
    await registrarSincronizacao(db, acesso, c.id, msg);
    throw e;
  }
  const r = await importarTransacoes(db, acesso, {
    provedor: c.provedor,
    escopo: c.escopo,
    conexaoId: c.id,
    contaId: c.contaId,
    transacoes,
  });
  await registrarSincronizacao(db, acesso, c.id, null);
  return r;
}

/** Conexões automáticas ligadas (usado pela rotina diária, que roda sem ninguém logado). */
export async function conexoesAutomaticas(db: Db): Promise<Conexao[]> {
  return db
    .select()
    .from(conexaoBancaria)
    .where(and(eq(conexaoBancaria.ativo, true), inArray(conexaoBancaria.provedor, ['pluggy', 'inter_pj', 'sicredi_pj'])));
}
