/**
 * Linha do tempo do cliente: shows, negociações (etapas e anotações),
 * mensagens de WhatsApp e pagamentos em um lugar só, mais recente primeiro.
 * Pagamentos só aparecem para quem vê o Financeiro — o vendedor nunca vê.
 */
import { and, desc, eq, inArray } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { evento, lancamento, mensagemEnviada, negociacao, negociacaoHistorico } from '@djboss/db/schema';
import { exigir, tem, type Acesso } from '@djboss/core';
import { clienteDaCarteira } from './clientes';
import { ETAPAS } from './funil';

export type ItemLinhaDoTempo = {
  quando: string;
  tipo: 'show' | 'negociacao' | 'mensagem' | 'pagamento';
  titulo: string;
  detalhe: string | null;
  href: string | null;
};

const textoEtapa = (e: string | null) => ETAPAS.find((x) => x.valor === e)?.texto ?? e ?? '';

export async function linhaDoTempo(db: Db, a: Acesso, clienteId: string): Promise<ItemLinhaDoTempo[]> {
  exigir(a, 'crm', 'ver');
  await clienteDaCarteira(db, a, clienteId);
  const vePagamento = tem(a, 'financeiro', 'ver');

  const itens: ItemLinhaDoTempo[] = [];

  const negociacoes = await db
    .select({ n: negociacao, h: negociacaoHistorico })
    .from(negociacaoHistorico)
    .innerJoin(negociacao, eq(negociacao.id, negociacaoHistorico.negociacaoId))
    .where(and(eq(negociacao.clienteId, clienteId), vivo(negociacao)))
    .orderBy(desc(negociacaoHistorico.criadoEm));
  for (const { n, h } of negociacoes) {
    itens.push({
      quando: h.criadoEm.toISOString(),
      tipo: 'negociacao',
      titulo: h.tipo === 'etapa' ? `${n.titulo}: ${h.de ? `${textoEtapa(h.de)} → ${textoEtapa(h.para)}` : `aberta como ${textoEtapa(h.para)}`}` : n.titulo,
      detalhe: h.texto,
      href: `/crm/negociacao/${n.id}`,
    });
  }

  const shows = await db
    .select({ id: evento.id, nome: evento.nome, data: evento.data, cidade: evento.cidade, status: evento.status, criadoEm: evento.criadoEm })
    .from(evento)
    .where(and(eq(evento.clienteId, clienteId), vivo(evento)))
    .orderBy(desc(evento.data));
  for (const e of shows) {
    const statusTxt = e.status === 'verde' ? 'Confirmado' : e.status === 'amarelo' ? 'Reserva' : 'Cancelado';
    itens.push({
      quando: `${e.data}T12:00:00.000Z`,
      tipo: 'show',
      titulo: e.nome,
      detalhe: `${statusTxt} · ${e.data.slice(8, 10)}/${e.data.slice(5, 7)}/${e.data.slice(0, 4)} · ${e.cidade}`,
      href: `/eventos/${e.id}`,
    });
  }

  const mensagens = await db
    .select()
    .from(mensagemEnviada)
    .where(eq(mensagemEnviada.clienteId, clienteId))
    .orderBy(desc(mensagemEnviada.enviadoEm));
  for (const m of mensagens) {
    itens.push({
      quando: m.enviadoEm.toISOString(),
      tipo: 'mensagem',
      titulo: 'Mensagem de WhatsApp',
      detalhe: m.texto,
      href: null,
    });
  }

  if (vePagamento && shows.length) {
    const ids = shows.map((s) => s.id);
    const pagamentos = await db
      .select({ id: lancamento.id, descricao: lancamento.descricao, valorCentavos: lancamento.valorCentavos, dataPagamento: lancamento.dataPagamento, vencimento: lancamento.vencimento })
      .from(lancamento)
      .where(and(inArray(lancamento.eventoId, ids), eq(lancamento.status, 'pago'), eq(lancamento.tipo, 'receita'), vivo(lancamento)))
      .orderBy(desc(lancamento.dataPagamento));
    for (const p of pagamentos) {
      const quando = p.dataPagamento ?? p.vencimento;
      const valor = p.valorCentavos != null ? `R$ ${(p.valorCentavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : null;
      const dia = quando ? `${quando.slice(8, 10)}/${quando.slice(5, 7)}/${quando.slice(0, 4)}` : null;
      itens.push({
        quando: `${quando}T12:00:00.000Z`,
        tipo: 'pagamento',
        titulo: p.descricao,
        detalhe: [valor, dia].filter(Boolean).join(' · ') || null,
        href: `/financeiro/lancamentos/${p.id}`,
      });
    }
  }

  itens.sort((x, y) => y.quando.localeCompare(x.quando));
  return itens.slice(0, 100);
}
