/**
 * Integração do Open Finance com o financeiro (comando mestre, Fase 8):
 * - por conexão: quantos movimentos entraram e quantos já foram tratados (lançados, conciliados ou ignorados);
 * - por provedor: o mesmo, somado;
 * - fechamento: o que ainda está pendente de conferência atrapalha o fechamento do mês.
 *
 * Só contagens e valores somados: nada de descrição, contraparte ou dado de conta sai daqui.
 * Regras puras (testáveis sem banco) separadas da consulta.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { conexaoBancaria, transacaoBancaria } from '@djboss/db/schema';
import { exigir, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';

export interface LinhaMovimento {
  provedor: string;
  conexaoId: string | null;
  classe: string;
  valorCentavos: number;
  /** Já virou (ou foi ligado a) um lançamento financeiro. */
  temLancamento?: boolean;
}

export interface ResumoDeOrigem {
  total: number;
  tratados: number;
  pendentes: number;
  entradasCentavos: number;
  saidasCentavos: number;
}

export interface ResumoBancario {
  geral: ResumoDeOrigem;
  porProvedor: Record<string, ResumoDeOrigem>;
  porConexao: Record<string, ResumoDeOrigem>;
  /** Movimentos pendentes de conferência (não zeram o fechamento do mês). */
  pendentesFechamento: number;
}

const CLASSE_TRATADA = new Set(['conciliada', 'ignorada']);
const ehTratada = (l: LinhaMovimento) => CLASSE_TRATADA.has(l.classe) || l.temLancamento === true;

function vazio(): ResumoDeOrigem {
  return { total: 0, tratados: 0, pendentes: 0, entradasCentavos: 0, saidasCentavos: 0 };
}

function somar(r: ResumoDeOrigem, l: LinhaMovimento, tratada: boolean) {
  r.total++;
  if (tratada) r.tratados++;
  else r.pendentes++;
  if (l.valorCentavos >= 0) r.entradasCentavos += l.valorCentavos;
  else r.saidasCentavos += -l.valorCentavos;
}

/** Monta os totais a partir das linhas (pura). */
export function montarResumoBancario(linhas: readonly LinhaMovimento[]): ResumoBancario {
  const geral = vazio();
  const porProvedor: Record<string, ResumoDeOrigem> = {};
  const porConexao: Record<string, ResumoDeOrigem> = {};
  for (const l of linhas) {
    const tratada = ehTratada(l);
    somar(geral, l, tratada);
    somar((porProvedor[l.provedor] ??= vazio()), l, tratada);
    if (l.conexaoId) somar((porConexao[l.conexaoId] ??= vazio()), l, tratada);
  }
  return { geral, porProvedor, porConexao, pendentesFechamento: geral.pendentes };
}

/** Resumo dos movimentos do escopo (PJ/PF) para o dono do Financeiro. */
export async function resumoBancarioDoEscopo(db: Db, acesso: Acesso, escopo: Escopo): Promise<ResumoBancario> {
  exigir(acesso, 'financeiro', 'ver');
  const linhas = await db
    .select({
      provedor: transacaoBancaria.provedor,
      conexaoId: transacaoBancaria.conexaoId,
      classe: transacaoBancaria.classe,
      valorCentavos: transacaoBancaria.valorCentavos,
      lancamentoId: transacaoBancaria.lancamentoId,
    })
    .from(transacaoBancaria)
    .where(eq(transacaoBancaria.escopo, escopo));
  return montarResumoBancario(linhas.map((l) => ({ ...l, temLancamento: !!l.lancamentoId })));
}

/** Nome de cada conexão para a tela (id → nome); sem dados de conta. */
export async function nomesDeConexao(db: Db, acesso: Acesso): Promise<Record<string, string>> {
  exigir(acesso, 'financeiro', 'ver');
  const r = await db.select({ id: conexaoBancaria.id, nome: conexaoBancaria.nome }).from(conexaoBancaria);
  return Object.fromEntries(r.map((x) => [x.id, x.nome]));
}
