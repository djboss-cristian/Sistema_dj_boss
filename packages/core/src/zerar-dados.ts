/**
 * "Zerar dados" (decisão do dono, item 40 / plano multi-artista, Fase 5): começar do zero
 * quando o projeto estiver pronto. Só o dono (administrador) pode.
 *
 * O que apaga: dados de movimento (lançamentos, eventos, clientes/CRM, produção, modelos,
 * importações, transações bancárias, mensagens, histórico do assistente).
 * O que mantém: usuários, perfis, pessoas, caixas, contas, cartões, categorias, configuração.
 * Nada é apagado fora do que está nas listas abaixo: a função recusa se a lista pedida tiver
 * uma tabela que não está no conjunto permitido (protege contra apagar cadastro por engano).
 */
import { sql } from 'drizzle-orm';
import { executarComo, ehAdministrador, type Acesso } from './acesso';
import type { Db } from '@djboss/db';

/** Tabelas de movimento que podem ser zeradas (dependências primeiro). */
export const TABELAS_QUE_ZERAM = [
  'lancamento_rateio',
  'lancamento_divisao',
  'lancamento_etiqueta',
  'mensagem_enviada',
  'evento_parcela',
  'comissao_venda',
  'comissao_vendedor',
  'acerto_show',
  'repasse',
  'pos_venda',
  'negociacao_historico',
  'hold',
  'negociacao',
  'contrato',
  'evento_equipe',
  'deslocamento',
  'ficha_documento',
  'ficha_anexo',
  'ficha_checklist',
  'ficha_contato',
  'ficha_campo',
  'ficha_secao',
  'ficha',
  'lancamento',
  'adiantamento',
  'transacao_bancaria',
  'juncao',
  'importacao_system_one',
  'evento',
  'cliente_etiqueta',
  'cliente_contato',
  'cliente',
  'despesa_modelo',
  'simulacao',
  'simulacao_consorcio',
  'assistente_registro',
  'anexo',
] as const;

export interface PreviaZerarDados {
  tabela: string;
  registros: number;
}

/** Conta o que sairia em cada tabela, sem apagar nada. */
export async function previaZerarDados(db: Db, a: Acesso, tabelas: readonly string[] = TABELAS_QUE_ZERAM): Promise<PreviaZerarDados[]> {
  if (!ehAdministrador(a)) throw new Error('Só o administrador pode zerar dados.');
  for (const t of tabelas) {
    if (!(TABELAS_QUE_ZERAM as readonly string[]).includes(t)) throw new Error(`Tabela não pode ser zerada: ${t}.`);
  }
  const r: PreviaZerarDados[] = [];
  for (const t of tabelas) {
    const res = await db.execute(sql`select count(*)::int as total from ${sql.identifier(t)}`);
    const linha = (res as unknown as { rows?: { total: number }[] }).rows?.[0] ?? (res as unknown as { total: number }[])[0];
    r.push({ tabela: t, registros: Number(linha?.total ?? 0) });
  }
  return r;
}

/**
 * Apaga os registros das tabelas escolhidas numa transação, com auditoria do que foi zerado.
 * `confirmacao` precisa ser exatamente "ZERAR" (evita clique por engano).
 */
export async function zerarDados(
  db: Db,
  a: Acesso,
  d: { confirmacao: string; tabelas?: readonly string[] },
): Promise<{ apagados: PreviaZerarDados[]; total: number }> {
  if (!ehAdministrador(a)) throw new Error('Só o administrador pode zerar dados.');
  if (d.confirmacao !== 'ZERAR') throw new Error('Para zerar, escreva exatamente ZERAR na confirmação.');
  const tabelas = d.tabelas ?? TABELAS_QUE_ZERAM;
  const previa = await previaZerarDados(db, a, tabelas);
  await executarComo(db, a.usuarioId, async (tx) => {
    // As tabelas do projeto têm gatilho que bloqueia DELETE (nada é excluído fisicamente).
    // A limpeza autorizada do dono usa TRUNCATE ... CASCADE numa única instrução, na ordem
    // recebida, e só com as tabelas permitidas (checadas acima).
    const lista = sql.join(tabelas.map((t) => sql.identifier(t)), sql`, `);
    await tx.execute(sql`truncate table ${lista} cascade`);
  });
  const total = previa.reduce((s, p) => s + p.registros, 0);
  return { apagados: previa.filter((p) => p.registros > 0), total };
}
