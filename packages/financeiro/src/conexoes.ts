/** Conexões com bancos. Guardam só identificadores; chaves e segredos ficam nas variáveis de ambiente. */
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { conexaoBancaria } from '@djboss/db/schema';
import { executarComo, exigir, tem, type Acesso } from '@djboss/core';
import { lerConfiguracao } from './configuracao';
import { podeAbrirConexao, resumoDaPolitica, usoDoTitular } from './politica-conexoes';
import { limitesLiberados } from './solicitacoes-conexao';
import type { Escopo } from './escopo';
import { validar } from './validar';

export type Conexao = typeof conexaoBancaria.$inferSelect;

/** Bancos combinados com o dono e por onde cada um entra. */
export const BANCOS_PLANEJADOS = [
  { banco: 'Sicredi', escopo: 'pf', provedor: 'pluggy', como: 'Open Finance pela Pluggy' },
  { banco: 'Nubank', escopo: 'pf', provedor: 'pluggy', como: 'Open Finance pela Pluggy' },
  { banco: 'Inter', escopo: 'pf', provedor: 'pluggy', como: 'Open Finance pela Pluggy' },
  { banco: 'Sicredi Empresas', escopo: 'pj', provedor: 'sicredi_pj', como: 'API direta do Sicredi (PJ)' },
  { banco: 'Inter Empresas', escopo: 'pj', provedor: 'inter_pj', como: 'API direta do Inter Empresas' },
  { banco: 'Viacredi', escopo: 'pj', provedor: 'ofx', como: 'Arquivo OFX exportado do internet banking' },
] as const;

const esquema = z.object({
  provedor: z.enum(['pluggy', 'sicredi_pj', 'inter_pj', 'ofx'], 'Escolha o tipo de conexão.'),
  escopo: z.enum(['pj', 'pf'], 'Escolha PJ ou PF.'),
  nome: z.string().trim().min(1, 'Dê um nome para a conexão.').max(80),
  idExterno: z.string().trim().max(200).nullish(),
  contaId: z.uuid().nullish(),
  /** Titular da conta conectada. Sem ele, conta como do usuário que está criando. */
  titularId: z.uuid().nullish(),
});

/**
 * Aplica a política por titular (1 conexão PF + 1 PJ por padrão) antes de gravar.
 * Conexão do mesmo item já autorizada é renovada, não duplicada.
 */
export async function criarConexao(db: Db, acesso: Acesso, dados: z.input<typeof esquema>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquema, dados);
  const titularId = d.titularId ?? acesso.usuarioId;
  // Só as conexões do titular interessam à política (e só as do mesmo idExterno para duplicidade):
  // não se lê a tabela inteira a cada criação.
  const doTitular = (await db.select().from(conexaoBancaria).where(eq(conexaoBancaria.titularId, titularId))) as Conexao[];
  // A política vale só para conexões com titular declarado: as antigas (sem titular) continuam abrindo
  // até serem associadas a alguém pelo administrador.
  const jaExiste = d.idExterno
    ? (await db
        .select({ id: conexaoBancaria.id })
        .from(conexaoBancaria)
        .where(and(eq(conexaoBancaria.provedor, d.provedor), eq(conexaoBancaria.idExterno, d.idExterno)))
        .limit(1)).length > 0
    : false;
  if (d.titularId) {
    // Liberações aprovadas pelo administrador (solicitacao_conexao) ampliam o limite padrão.
    const { extrasPf, extrasPj } = await limitesLiberados(db, titularId);
    const decisao = podeAbrirConexao(usoDoTitular(doTitular, titularId), d.escopo, { extrasPf, extrasPj }, jaExiste);
    if (!decisao.ok) throw new Error(decisao.erro ?? 'Limite de conexões atingido.');
  } else if (jaExiste) {
    throw new Error('Esta conexão já está autorizada.');
  }
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [c] = await tx
      .insert(conexaoBancaria)
      .values({ ...d, titularId, idExterno: d.idExterno ?? null, contaId: d.contaId ?? null, criadoPor: acesso.usuarioId })
      .returning({ id: conexaoBancaria.id });
    return c!.id;
  });
}

/** Quanto o titular já usa (PF e PJ) e os limites padrão, para mostrar na tela. */
export async function situacaoConexoesDoTitular(db: Db, acesso: Acesso, titularId = acesso.usuarioId) {
  exigir(acesso, 'financeiro', 'ver');
  const doTitular = (await db.select().from(conexaoBancaria).where(eq(conexaoBancaria.titularId, titularId))) as Conexao[];
  const uso = usoDoTitular(doTitular, titularId);
  return { uso, resumo: resumoDaPolitica(uso) };
}

export async function listarConexoes(db: Db, acesso: Acesso, escopo?: Escopo): Promise<Conexao[]> {
  exigir(acesso, 'financeiro', 'ver');
  return db
    .select()
    .from(conexaoBancaria)
    .where(and(eq(conexaoBancaria.ativo, true), escopo ? eq(conexaoBancaria.escopo, escopo) : undefined))
    .orderBy(asc(conexaoBancaria.criadoEm));
}

export async function obterConexao(db: Db, acesso: Acesso, id: string): Promise<Conexao> {
  exigir(acesso, 'financeiro', 'ver');
  const [c] = await db.select().from(conexaoBancaria).where(eq(conexaoBancaria.id, id));
  if (!c) throw new Error('Conexão não encontrada.');
  return c;
}

export async function registrarSincronizacao(db: Db, acesso: Acesso, id: string, erro: string | null): Promise<void> {
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx
      .update(conexaoBancaria)
      .set(erro ? { ultimoErro: erro.slice(0, 500) } : { ultimaSincronizacao: new Date(), ultimoErro: null })
      .where(eq(conexaoBancaria.id, id)),
  );
}

/**
 * Desliga a conexão. Na Pluggy, a autorização é revogada antes (o app pede para apagar o item);
 * se a Pluggy recusar, nada muda aqui e o erro aparece para tentar de novo.
 * Os movimentos já importados continuam guardados.
 */
export async function desligarConexao(
  db: Db,
  acesso: Acesso,
  id: string,
  revogar?: (c: Conexao) => Promise<void>,
): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const c = await obterConexao(db, acesso, id);
  if (revogar && c.provedor === 'pluggy' && c.idExterno && c.ativo) await revogar(c);
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(conexaoBancaria).set({ ativo: false }).where(eq(conexaoBancaria.id, id)));
}

// ---------------------------------------------------------------------------
// Consentimento do Open Finance (Pluggy)
// ---------------------------------------------------------------------------

export const DIAS_AVISO_CONSENTIMENTO_PADRAO = 15;

export interface SituacaoConsentimento {
  situacao: 'sem_validade' | 'ok' | 'vencendo' | 'vencido';
  /** Dias até vencer (negativo: vencido há tantos dias). Sem validade: null. */
  dias: number | null;
}

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/** Situação do consentimento (pura): vence no próprio dia ainda vale; vencido é do dia seguinte em diante. */
export function situacaoConsentimento(expiraEm: string | null, hoje: string, diasAviso: number): SituacaoConsentimento {
  if (!expiraEm) return { situacao: 'sem_validade', dias: null };
  const dias = diasEntre(hoje, expiraEm);
  if (dias < 0) return { situacao: 'vencido', dias };
  return { situacao: dias <= diasAviso ? 'vencendo' : 'ok', dias };
}

/** Prazo de aviso da Configuração (padrão: 15 dias). */
export async function diasAvisoConsentimento(db: Db): Promise<number> {
  const v = await lerConfiguracao(db, 'bancos_aviso_consentimento_dias');
  return typeof v === 'number' ? v : DIAS_AVISO_CONSENTIMENTO_PADRAO;
}

/**
 * Guarda a autorização feita no widget da Pluggy (só o id do item e a validade; nunca senha).
 * Autorizar de novo o mesmo item (renovação) atualiza a validade e religa a conexão, sem duplicar.
 */
export async function registrarConexaoPluggy(
  db: Db,
  acesso: Acesso,
  d: { escopo: Escopo; nome: string; itemId: string; consentimentoExpiraEm: string | null; contaId?: string | null; titularId?: string | null },
): Promise<{ id: string; renovada: boolean }> {
  exigir(acesso, 'financeiro', 'editar');
  const itemId = d.itemId.trim();
  if (!itemId || itemId.length > 200) throw new Error('Autorização da Pluggy sem identificador.');
  if (d.consentimentoExpiraEm && !/^\d{4}-\d{2}-\d{2}$/.test(d.consentimentoExpiraEm)) throw new Error('Validade do consentimento inválida.');
  const [existente] = await db
    .select()
    .from(conexaoBancaria)
    .where(and(eq(conexaoBancaria.provedor, 'pluggy'), eq(conexaoBancaria.idExterno, itemId)));
  if (existente) {
    await executarComo(db, acesso.usuarioId, (tx) =>
      tx
        .update(conexaoBancaria)
        .set({ consentimentoExpiraEm: d.consentimentoExpiraEm, ativo: true, ultimoErro: null })
        .where(eq(conexaoBancaria.id, existente.id)),
    );
    return { id: existente.id, renovada: true };
  }
  const id = await criarConexao(db, acesso, {
    provedor: 'pluggy',
    escopo: d.escopo,
    nome: d.nome,
    idExterno: itemId,
    contaId: d.contaId ?? null,
    titularId: d.titularId ?? null,
  });
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx.update(conexaoBancaria).set({ consentimentoExpiraEm: d.consentimentoExpiraEm }).where(eq(conexaoBancaria.id, id)),
  );
  return { id, renovada: false };
}

export interface AvisoConsentimento {
  conexaoId: string;
  nome: string;
  escopo: Escopo;
  situacao: 'vencendo' | 'vencido';
  expiraEm: string;
  dias: number;
}

/** Conexões ativas com o consentimento vencendo (dentro do prazo de aviso) ou vencido. Sem Financeiro, nada. */
export async function avisosDeConsentimento(db: Db, acesso: Acesso, hoje: string): Promise<AvisoConsentimento[]> {
  if (!tem(acesso, 'financeiro', 'ver')) return [];
  const prazo = await diasAvisoConsentimento(db);
  const r: AvisoConsentimento[] = [];
  for (const c of await listarConexoes(db, acesso)) {
    const s = situacaoConsentimento(c.consentimentoExpiraEm, hoje, prazo);
    if (s.situacao === 'vencendo' || s.situacao === 'vencido') {
      r.push({ conexaoId: c.id, nome: c.nome, escopo: c.escopo, situacao: s.situacao, expiraEm: c.consentimentoExpiraEm!, dias: s.dias! });
    }
  }
  return r.sort((x, y) => x.dias - y.dias);
}
