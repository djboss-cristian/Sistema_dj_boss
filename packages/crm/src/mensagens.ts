/**
 * Mensagens prontas para WhatsApp (1 toque, sem disparo em massa):
 * modelos editáveis com {contratante}, {data}, {cidade} e {valor};
 * o envio abre o WhatsApp com o texto preenchido e fica registrado.
 * Campo sem dado sai vazio — nunca o nome do campo entre chaves.
 */
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { cliente, clienteContato, evento, mensagemEnviada, modeloMensagem, negociacao } from '@djboss/db/schema';
import { executarComo, exigir, linkWhatsApp, normalizarTelefone, tem, type Acesso } from '@djboss/core';
import { veFinanceiroDoShow } from '@djboss/eventos';
import { clienteDaCarteira } from './clientes';
import { ETAPAS } from './funil';

export const CAMPOS_MENSAGEM = ['contratante', 'data', 'cidade', 'valor'] as const;
export type CampoMensagem = (typeof CAMPOS_MENSAGEM)[number];

/** R$ 15.000,00 a partir de centavos. */
const reais = (c: number) => `R$ ${(c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

/**
 * Preenche os campos da mensagem. Campo sem dado vira texto vazio (nunca `{campo}`).
 * `data` chega em AAAA-MM-DD e sai dd/mm/aaaa; `valorCentavos` sai em R$.
 */
export function preencherMensagem(
  texto: string,
  d: { contratante?: string | null; data?: string | null; cidade?: string | null; valorCentavos?: number | null },
): string {
  return texto
    .replaceAll('{contratante}', d.contratante?.trim() ?? '')
    .replaceAll('{data}', dataBR(d.data))
    .replaceAll('{cidade}', d.cidade?.trim() ?? '')
    .replaceAll('{valor}', d.valorCentavos != null ? reais(d.valorCentavos) : '');
}

export function linkWhatsAppComTexto(telefone: string, texto: string): string {
  return `${linkWhatsApp(telefone)}?text=${encodeURIComponent(texto)}`;
}

const MODELO_PADRAO: (typeof modeloMensagem.$inferInsert)[] = [
  { nome: 'Proposta', texto: 'Olá, {contratante}! Segue a proposta do show em {cidade} no dia {data}, por {valor}. Qualquer dúvida, estou à disposição.', ordem: 1 },
  { nome: 'Cobrança do sinal', texto: 'Olá, {contratante}! Passando para lembrar do sinal do show em {cidade} ({data}). Assim que confirmar o pagamento, reservamos a data.', ordem: 2 },
  { nome: 'Confirmação', texto: 'Olá, {contratante}! Confirmando o show em {cidade} no dia {data}. Qualquer ajuste na programação, me avisa por aqui.', ordem: 3 },
  { nome: 'Véspera do show', texto: 'Olá, {contratante}! Amanhã é o nosso show em {cidade}. Equipe a caminho — qualquer imprevisto, me chama por aqui.', ordem: 4 },
  { nome: 'Pós-show', texto: 'Olá, {contratante}! Obrigado pela noite de ontem em {cidade}. Foi um prazer tocar para vocês — até a próxima!', ordem: 5 },
];

/** Modelos de mensagem. Na primeira vez, cria os 5 exemplos editáveis. */
export async function listarModelosMensagem(db: Db, a: Acesso): Promise<{ id: string; nome: string; texto: string }[]> {
  exigir(a, 'crm', 'ver');
  const existentes = await db
    .select({ id: modeloMensagem.id, nome: modeloMensagem.nome, texto: modeloMensagem.texto })
    .from(modeloMensagem)
    .where(isNull(modeloMensagem.apagadoEm))
    .orderBy(asc(modeloMensagem.ordem), asc(modeloMensagem.nome));
  if (existentes.length) return existentes;
  await executarComo(db, a.usuarioId, (tx) =>
    tx.insert(modeloMensagem).values(MODELO_PADRAO.map((m) => ({ ...m, criadoPor: a.usuarioId }))),
  );
  return db
    .select({ id: modeloMensagem.id, nome: modeloMensagem.nome, texto: modeloMensagem.texto })
    .from(modeloMensagem)
    .where(isNull(modeloMensagem.apagadoEm))
    .orderBy(asc(modeloMensagem.ordem), asc(modeloMensagem.nome));
}

const textoMensagem = (v: unknown) => {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t) throw new Error('Escreva o texto da mensagem.');
  if (t.length > 2000) throw new Error('Mensagem: no máximo 2.000 caracteres.');
  return t;
};

/** Cria ou edita um modelo. Só quem edita o CRM. */
export async function salvarModeloMensagem(db: Db, a: Acesso, d: { id?: string; nome: string; texto: string }): Promise<string> {
  exigir(a, 'crm', 'editar');
  const nome = d.nome?.trim();
  if (!nome) throw new Error('Informe o nome do modelo.');
  if (nome.length > 80) throw new Error('Nome do modelo: no máximo 80 caracteres.');
  const texto = textoMensagem(d.texto);
  if (d.id) {
    const [m] = await db.select().from(modeloMensagem).where(and(eq(modeloMensagem.id, d.id), isNull(modeloMensagem.apagadoEm)));
    if (!m) throw new Error('Modelo não encontrado.');
    await executarComo(db, a.usuarioId, (tx) => tx.update(modeloMensagem).set({ nome, texto }).where(eq(modeloMensagem.id, d.id!)));
    return d.id;
  }
  const [criado] = await executarComo(db, a.usuarioId, (tx) =>
    tx.insert(modeloMensagem).values({ nome, texto, ordem: 99, criadoPor: a.usuarioId }).returning({ id: modeloMensagem.id }),
  );
  return criado!.id;
}

/** Arquiva um modelo (some das listas, fica para auditoria). */
export async function removerModeloMensagem(db: Db, a: Acesso, id: string): Promise<void> {
  exigir(a, 'crm', 'editar');
  const [m] = await db.select().from(modeloMensagem).where(and(eq(modeloMensagem.id, id), isNull(modeloMensagem.apagadoEm)));
  if (!m) throw new Error('Modelo não encontrado.');
  await executarComo(db, a.usuarioId, (tx) => tx.update(modeloMensagem).set({ apagadoEm: new Date() }).where(eq(modeloMensagem.id, id)));
}

/** Telefone do contato principal do cliente (o primeiro com WhatsApp). */
export async function telefonePrincipal(db: Db, a: Acesso, clienteId: string): Promise<string | null> {
  await clienteDaCarteira(db, a, clienteId);
  const contatos = await db
    .select({ whatsapp: clienteContato.whatsapp })
    .from(clienteContato)
    .where(and(eq(clienteContato.clienteId, clienteId), eq(clienteContato.removido, false)))
    .orderBy(asc(clienteContato.criadoEm));
  return contatos.find((c) => c.whatsapp)?.whatsapp ?? null;
}

/** Dados para preencher {contratante}, {data}, {cidade} e {valor} de uma negociação ou show. */
export async function dadosMensagem(
  db: Db,
  a: Acesso,
  alvo: { clienteId: string; negociacaoId?: string | null; eventoId?: string | null },
): Promise<{ contratante: string; data: string | null; cidade: string | null; valorCentavos: number | null; telefone: string | null }> {
  const c = await clienteDaCarteira(db, a, alvo.clienteId);
  const telefone = await telefonePrincipal(db, a, alvo.clienteId);
  let data: string | null = null;
  let cidade: string | null = c.cidade;
  let valorCentavos: number | null = null;

  const contato = await db
    .select({ responsavel: clienteContato.responsavel })
    .from(clienteContato)
    .where(and(eq(clienteContato.clienteId, alvo.clienteId), eq(clienteContato.removido, false)))
    .orderBy(asc(clienteContato.criadoEm))
    .limit(20);
  const contratante = contato.find((x) => x.responsavel)?.responsavel ?? c.nome;

  if (alvo.negociacaoId) {
    const [n] = await db.select().from(negociacao).where(eq(negociacao.id, alvo.negociacaoId));
    if (n) {
      data = n.dataDesejada;
      cidade = cidade ?? c.cidade;
      valorCentavos = n.valorCentavos;
    }
  } else if (alvo.eventoId) {
    const [e] = await db.select().from(evento).where(eq(evento.id, alvo.eventoId));
    if (e) {
      data = e.data;
      cidade = e.cidade;
      // O valor só sai para quem pode ver o financeiro do show (nunca na proposta externa).
      valorCentavos = veFinanceiroDoShow(a) ? e.cacheCentavos : null;
    }
  }
  return { contratante, data, cidade, valorCentavos, telefone };
}

export interface EnvioPreparado {
  clienteId: string;
  clienteNome: string;
  telefone: string | null;
  /** Modelo com os campos já preenchidos (contratante, data, cidade, valor). */
  texto: string;
  /** [] quando não há show futuro nem negociação: os campos de data/valor ficam vazios. */
  alvos: { negociacaoId: string | null; eventoId: string | null; rotulo: string }[];
}

/**
 * Monta a mensagem de um modelo para um cliente: texto preenchido com os dados da negociação
 * ou do próximo show (o mais próximo primeiro), telefone principal e os alvos possíveis.
 * Cliente sem telefone volta com `telefone: null` (a tela pede o número).
 */
export async function prepararEnvio(
  db: Db,
  a: Acesso,
  d: { clienteId: string; modeloId: string },
): Promise<EnvioPreparado> {
  exigir(a, 'crm', 'ver');
  const c = await clienteDaCarteira(db, a, d.clienteId);
  const [m] = await db.select().from(modeloMensagem).where(and(eq(modeloMensagem.id, d.modeloId), isNull(modeloMensagem.apagadoEm)));
  if (!m) throw new Error('Modelo não encontrado.');
  const telefone = await telefonePrincipal(db, a, d.clienteId);

  const negociacoes = await db
    .select({ id: negociacao.id, etapa: negociacao.etapa, dataDesejada: negociacao.dataDesejada })
    .from(negociacao)
    .where(and(eq(negociacao.clienteId, d.clienteId), vivo(negociacao)))
    .orderBy(asc(sql`coalesce(${negociacao.dataDesejada}, '9999-12-31')`));
  const shows = await db
    .select({ id: evento.id, data: evento.data, nome: evento.nome })
    .from(evento)
    .where(and(eq(evento.clienteId, d.clienteId), vivo(evento)))
    .orderBy(asc(evento.data));

  const alvos = [
    ...shows.map((e) => ({ negociacaoId: null, eventoId: e.id, rotulo: `Show ${dataBR(e.data)} · ${e.nome}` })),
    ...negociacoes.map((n) => ({
      negociacaoId: n.id,
      eventoId: null,
      rotulo: `Negociação${n.dataDesejada ? ` · ${dataBR(n.dataDesejada)}` : ''} (${ETAPAS.find((e) => e.valor === n.etapa)?.texto ?? n.etapa})`,
    })),
  ];
  const primeiro = alvos[0] ?? { negociacaoId: null, eventoId: null };
  const dados = await dadosMensagem(db, a, { clienteId: d.clienteId, ...primeiro });
  return {
    clienteId: d.clienteId,
    clienteNome: c.nome,
    telefone: dados.telefone,
    texto: preencherMensagem(m.texto, dados),
    alvos,
  };
}

/**
 * Registra o envio e devolve o link wa.me com o texto pronto.
 * Só quem edita o CRM; o cliente precisa estar na carteira. Telefone normalizado (55 + DDD + número).
 */
export async function registrarMensagem(
  db: Db,
  a: Acesso,
  d: { clienteId: string; negociacaoId?: string | null; eventoId?: string | null; modeloId?: string | null; texto: string; telefone: string },
): Promise<string> {
  exigir(a, 'crm', 'editar');
  await clienteDaCarteira(db, a, d.clienteId);
  const texto = textoMensagem(d.texto);
  let telefone: string;
  try {
    telefone = normalizarTelefone(d.telefone) ?? '';
  } catch {
    throw new Error('Telefone inválido: informe DDD + número. Ex.: (11) 98765-4321.');
  }
  if (!telefone) throw new Error('Telefone inválido: informe DDD + número. Ex.: (11) 98765-4321.');
  if (d.negociacaoId) {
    const [n] = await db.select({ clienteId: negociacao.clienteId }).from(negociacao).where(eq(negociacao.id, d.negociacaoId));
    if (!n || n.clienteId !== d.clienteId) throw new Error('Negociação não é deste cliente.');
  }
  if (d.eventoId) {
    const [e] = await db.select({ clienteId: evento.clienteId }).from(evento).where(eq(evento.id, d.eventoId));
    if (!e || e.clienteId !== d.clienteId) throw new Error('Show não é deste cliente.');
  }
  if (d.modeloId) {
    const [m] = await db.select().from(modeloMensagem).where(eq(modeloMensagem.id, d.modeloId));
    if (!m || m.apagadoEm) throw new Error('Modelo não encontrado.');
  }
  await executarComo(db, a.usuarioId, (tx) =>
    tx.insert(mensagemEnviada).values({
      clienteId: d.clienteId,
      negociacaoId: d.negociacaoId ?? null,
      eventoId: d.eventoId ?? null,
      modeloId: d.modeloId ?? null,
      texto,
      telefone,
      enviadoPor: a.usuarioId,
    }),
  );
  return linkWhatsAppComTexto(telefone, texto);
}
