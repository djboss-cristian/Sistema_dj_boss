/**
 * Avisos de vencimento (notificação push no celular e no computador, e aviso no navegador).
 * O envio em si fica no app web (precisa das chaves VAPID); aqui ficam o que avisar e o controle
 * para não repetir o mesmo aviso no mesmo dia.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { avisoEnviado, inscricaoPush } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { lerConfiguracao } from './configuracao';
import { avisosDeConsentimento } from './conexoes';
import { nomeDoEscopo, type Escopo } from './escopo';
import { listarCartoes } from './cadastros';
import { resumoFaturaAberta } from './lancamentos';
import { mesDe, somarDias } from './regras';
import { alertasDeOrcamento, resumoDoPainel, type ItemAPagar } from './visoes';

export interface Aviso {
  /** Única por item e dia: evita avisar duas vezes. */
  chave: string;
  titulo: string;
  corpo: string;
  url: string;
}

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Monta os avisos do dia (puro): atrasadas, vencendo hoje e vencendo amanhã. */
export function montarAvisos(escopo: Escopo, hoje: string, atrasadas: ItemAPagar[], proximas: ItemAPagar[]): Aviso[] {
  const amanha = somarDias(hoje, 1);
  const caixa = nomeDoEscopo(escopo);
  const avisos: Aviso[] = [];
  for (const i of proximas.filter((x) => x.vencimento === hoje || x.vencimento === amanha)) {
    const quando = i.vencimento === hoje ? 'vence hoje' : 'vence amanhã';
    avisos.push({
      chave: `${hoje}:${i.tipo}:${i.id}`,
      titulo: `${caixa}: conta ${quando}`,
      corpo: `${i.descricao} · ${reais(i.valorCentavos)} · ${dm(i.vencimento)}`,
      url: i.tipo === 'fatura' ? '/financeiro/cartoes' : `/financeiro/lancamentos/${i.id}`,
    });
  }
  if (atrasadas.length) {
    const total = atrasadas.reduce((s, i) => s + i.valorCentavos, 0);
    avisos.push({
      chave: `${hoje}:atrasadas:${escopo}`,
      titulo: `${caixa}: ${atrasadas.length} conta${atrasadas.length > 1 ? 's' : ''} atrasada${atrasadas.length > 1 ? 's' : ''}`,
      corpo: `${reais(total)} vencidos. A mais antiga: ${atrasadas[0]!.descricao} (${dm(atrasadas[0]!.vencimento)}).`,
      url: '/financeiro/lancamentos?periodo=tudo&status=atrasado',
    });
  }
  return avisos;
}

export async function avisosDoDia(db: Db, acesso: Acesso, hoje: string): Promise<Aviso[]> {
  exigir(acesso, 'financeiro', 'ver');
  const r: Aviso[] = [];
  for (const escopo of ['pj', 'pf'] as const) {
    const p = await resumoDoPainel(db, acesso, hoje, escopo, 1);
    r.push(...montarAvisos(escopo, hoje, p.pagarAtrasadas, p.pagarProximas));
  }
  for (const c of await avisosDeConsentimento(db, acesso, hoje)) {
    r.push({
      chave: `${hoje}:consentimento:${c.conexaoId}`,
      titulo:
        c.situacao === 'vencido'
          ? 'Banco: autorização vencida'
          : c.dias === 0
            ? 'Banco: autorização vence hoje'
            : `Banco: autorização vence em ${c.dias} dia${c.dias === 1 ? '' : 's'}`,
      corpo:
        c.situacao === 'vencido'
          ? `${c.nome}: a busca de movimentos está pausada. Renove em Bancos.`
          : `${c.nome}: renove em Bancos para a busca não parar (${dm(c.expiraEm)}).`,
      url: '/financeiro/bancos',
    });
  }
  // Limite do cartão: um aviso por cartão e dia, quando o usado chega ao percentual combinado.
  for (const k of await listarCartoes(db, acesso)) {
    const res = await resumoFaturaAberta(db, acesso, k.id, hoje);
    if (!res.alerta || res.limiteCentavos == null) continue;
    r.push({
      chave: `${hoje}:limite_cartao:${k.id}`,
      titulo: `${k.apelido}: ${res.usadoPct}% do limite`,
      corpo: `${reais(res.usadoCentavos)} de ${reais(res.limiteCentavos)} usados (${res.usadoPct}%).`,
      url: '/financeiro/cartoes',
    });
  }
  // Orçamento: um aviso por categoria e mês, quando passa do percentual de alerta (sem ter estourado).
  const alertaBp = Number((await lerConfiguracao(db, 'orcamento_alerta_bp')) ?? 8000);
  const alertaPct = Math.floor(alertaBp / 100);
  const mes = mesDe(hoje);
  for (const o of await alertasDeOrcamento(db, acesso, mes, undefined, alertaBp)) {
    if (!o.alerta) continue;
    r.push({
      chave: `orcamento:${o.categoriaId}:${mes}`,
      titulo: `Orçamento: ${o.nome} passou de ${alertaPct}%`,
      corpo: `${o.nome} passou de ${alertaPct}% do mês (${o.percentual}% usado).`,
      url: '/financeiro/orcamento',
    });
  }
  return r;
}

/** Marca o aviso como enviado. Devolve false se ele já tinha sido enviado. */
export async function registrarAviso(db: Db, chave: string): Promise<boolean> {
  const r = await db.insert(avisoEnviado).values({ chave }).onConflictDoNothing().returning({ chave: avisoEnviado.chave });
  return r.length > 0;
}

export interface InscricaoPush {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function salvarInscricao(db: Db, acesso: Acesso, i: InscricaoPush): Promise<void> {
  exigir(acesso, 'financeiro', 'ver');
  if (!/^https:\/\//.test(i.endpoint) || !i.keys?.p256dh || !i.keys?.auth) throw new Error('Inscrição de notificação inválida.');
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx
      .insert(inscricaoPush)
      .values({ usuarioId: acesso.usuarioId, endpoint: i.endpoint, p256dh: i.keys.p256dh, auth: i.keys.auth })
      .onConflictDoUpdate({
        target: inscricaoPush.endpoint,
        set: { usuarioId: acesso.usuarioId, p256dh: i.keys.p256dh, auth: i.keys.auth, ativo: true },
      }),
  );
}

export async function removerInscricao(db: Db, acesso: Acesso, endpoint: string): Promise<void> {
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx
      .update(inscricaoPush)
      .set({ ativo: false })
      .where(and(eq(inscricaoPush.endpoint, endpoint), eq(inscricaoPush.usuarioId, acesso.usuarioId))),
  );
}

/** Aparelhos ativos (usado pelo envio agendado, que roda sem usuário logado). */
export async function inscricoesAtivas(db: Db) {
  return db.select().from(inscricaoPush).where(eq(inscricaoPush.ativo, true));
}

/** Aparelho que o serviço de push disse que não existe mais. */
export async function desativarEndpoint(db: Db, endpoint: string): Promise<void> {
  await db.update(inscricaoPush).set({ ativo: false }).where(eq(inscricaoPush.endpoint, endpoint));
}
