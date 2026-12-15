/**
 * Funil de vendas: negociações por etapa (com histórico e data de cada mudança), anotações,
 * holds (opções de data) e os alertas do Painel do dia. Quem vê segue a carteira do cliente.
 */
import { and, asc, desc, eq, gte, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { cliente, hold, negociacao, negociacaoHistorico, usuario } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigir, tem, type Acesso } from '@djboss/core';
import { lerChancesPorEtapa, lerConfiguracao } from '@djboss/financeiro';
import { clienteDaCarteira, daCarteira } from './clientes';

export const ETAPAS = [
  { valor: 'lead', texto: 'Lead' },
  { valor: 'qualificado', texto: 'Qualificado' },
  { valor: 'proposta', texto: 'Proposta enviada' },
  { valor: 'negociacao', texto: 'Negociação' },
  { valor: 'fechado', texto: 'Fechado' },
  { valor: 'perdido', texto: 'Perdido' },
] as const;
export type Etapa = (typeof ETAPAS)[number]['valor'];
export const ETAPAS_ABERTAS: Etapa[] = ['lead', 'qualificado', 'proposta', 'negociacao'];

export const ORIGENS = [
  { valor: 'formulario', texto: 'Formulário do site' },
  { valor: 'indicacao', texto: 'Indicação' },
  { valor: 'instagram', texto: 'Instagram' },
  { valor: 'whatsapp', texto: 'WhatsApp' },
  { valor: 'prospeccao', texto: 'Prospecção' },
  { valor: 'outro', texto: 'Outra' },
] as const;
export type Origem = (typeof ORIGENS)[number]['valor'];

/** Fechados e perdidos aparecem no funil só por este tempo depois da última mudança. */
const DIAS_NO_FUNIL_DEPOIS_DE_DECIDIDO = 60;
const DIA_MS = 86_400_000;

function validar<T>(esquema: z.ZodType<T>, dados: unknown): T {
  const r = esquema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  return r.data;
}

const textoOpcional = (max: number, rotulo: string) =>
  z
    .string()
    .trim()
    .max(max, `${rotulo}: no máximo ${max} caracteres.`)
    .nullish()
    .transform((v) => v || null);

const dataOpcional = z
  .string()
  .nullish()
  .transform((v) => v || null)
  .refine((v) => v == null || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data inválida.');

const campos = {
  titulo: z.string().trim().min(1, 'Informe o título da negociação.').max(150, 'Título: no máximo 150 caracteres.'),
  origem: z.enum(ORIGENS.map((o) => o.valor) as [Origem, ...Origem[]], { message: 'Origem inválida.' }).default('outro'),
  dataDesejada: dataOpcional,
  tipoEvento: textoOpcional(80, 'Tipo de evento'),
  valorCentavos: z.number().int().positive('O valor precisa ser maior que zero.').nullish().transform((v) => v ?? null),
  observacoes: textoOpcional(2000, 'Observações'),
};
const esquemaNova = z.object({ clienteId: z.uuid('Escolha o cliente.'), ...campos });
const esquemaEdicao = z.object(campos);

export type NovaNegociacao = z.input<typeof esquemaNova>;
export type EdicaoNegociacao = z.input<typeof esquemaEdicao>;

/** Negociação + cliente, conferindo a carteira. */
export async function negociacaoDaCarteira(db: Db, a: Acesso, id: string) {
  const [r] = await db
    .select({ n: negociacao, carteira: cliente.carteiraVendedorId })
    .from(negociacao)
    .innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
    .where(eq(negociacao.id, id));
  if (!r || !daCarteira(a, { carteiraVendedorId: r.carteira })) throw new AcessoNegado('Esta negociação não está na sua carteira.');
  if (r.n.apagadoEm) throw new Error('Esta negociação está na lixeira.');
  return r.n;
}

/** Filtro de carteira para consultas com join em cliente. */
const filtroCarteira = (a: Acesso): SQL | undefined => (ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId));

// ---------------------------------------------------------------------------
// Negociação
// ---------------------------------------------------------------------------

export async function criarNegociacao(db: Db, a: Acesso, dados: NovaNegociacao): Promise<string> {
  exigir(a, 'crm', 'editar');
  const d = validar(esquemaNova, dados);
  await clienteDaCarteira(db, a, d.clienteId);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [n] = await tx.insert(negociacao).values({ ...d, criadoPor: a.usuarioId }).returning({ id: negociacao.id });
    await tx.insert(negociacaoHistorico).values({ negociacaoId: n!.id, tipo: 'etapa', de: null, para: 'lead', usuarioId: a.usuarioId });
    return n!.id;
  });
}

export async function editarNegociacao(db: Db, a: Acesso, id: string, dados: EdicaoNegociacao): Promise<void> {
  exigir(a, 'crm', 'editar');
  await negociacaoDaCarteira(db, a, id);
  const d = validar(esquemaEdicao, dados);
  const agora = new Date();
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .update(negociacao)
      .set({ ...d, ultimaAtividadeEm: agora, atualizadoPor: a.usuarioId, atualizadoEm: agora })
      .where(eq(negociacao.id, id)),
  );
}

/** Muda a etapa e guarda no histórico (de, para, quando, quem). "Perdido" exige o motivo. */
export async function moverEtapa(db: Db, a: Acesso, id: string, etapa: Etapa, motivo?: string): Promise<void> {
  exigir(a, 'crm', 'editar');
  if (!ETAPAS.some((e) => e.valor === etapa)) throw new Error('Etapa inválida.');
  const n = await negociacaoDaCarteira(db, a, id);
  if (n.etapa === etapa) return;
  const m = motivo?.trim() || null;
  if (etapa === 'perdido' && !m) throw new Error('Informe o motivo da perda.');
  const agora = new Date();
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .update(negociacao)
      .set({
        etapa,
        etapaDesde: agora,
        motivoPerda: etapa === 'perdido' ? m : null,
        ultimaAtividadeEm: agora,
        primeiraRespostaEm: n.primeiraRespostaEm ?? (n.etapa === 'lead' ? agora : null),
        atualizadoPor: a.usuarioId,
        atualizadoEm: agora,
      })
      .where(eq(negociacao.id, id));
    await tx.insert(negociacaoHistorico).values({ negociacaoId: id, tipo: 'etapa', de: n.etapa, para: etapa, texto: m, usuarioId: a.usuarioId });
  });
}

/**
 * Próxima atividade combinada (o que fazer e quando). Grava também uma nota no histórico.
 * Texto vazio limpa o próximo passo. Exige crm:editar e negociação da própria carteira.
 */
export async function definirProximaAtividade(db: Db, a: Acesso, id: string, d: { texto: string | null; data: string | null }): Promise<void> {
  exigir(a, 'crm', 'editar');
  await negociacaoDaCarteira(db, a, id);
  const texto = d.texto?.trim() || null;
  if (texto && texto.length > 200) throw new Error('Próxima atividade: no máximo 200 caracteres.');
  const data = d.data?.trim() || null;
  if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data da próxima atividade inválida.');
  const agora = new Date();
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .update(negociacao)
      .set({ proximaAtividade: texto, proximaAtividadeEm: data, ultimaAtividadeEm: agora, atualizadoPor: a.usuarioId, atualizadoEm: agora })
      .where(eq(negociacao.id, id));
    await tx.insert(negociacaoHistorico).values({
      negociacaoId: id,
      tipo: 'nota',
      texto: texto ? `Próxima atividade${data ? ` em ${data}` : ''}: ${texto}` : 'Próximo passo removido.',
      usuarioId: a.usuarioId,
    });
  });
}

/** Anotação (ligação, mensagem, retorno combinado). Conta como movimento para o alerta de lead parado. */
export async function anotar(db: Db, a: Acesso, id: string, texto: string): Promise<void> {
  exigir(a, 'crm', 'editar');
  await negociacaoDaCarteira(db, a, id);
  const t = texto?.trim();
  if (!t) throw new Error('Escreva a anotação.');
  if (t.length > 2000) throw new Error('Anotação: no máximo 2.000 caracteres.');
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.insert(negociacaoHistorico).values({ negociacaoId: id, tipo: 'nota', texto: t, usuarioId: a.usuarioId });
    await tx.update(negociacao).set({ ultimaAtividadeEm: new Date() }).where(eq(negociacao.id, id));
  });
}

// ---------------------------------------------------------------------------
// Consulta
// ---------------------------------------------------------------------------

export interface CartaoFunil {
  id: string;
  titulo: string;
  clienteId: string;
  clienteNome: string;
  cidade: string | null;
  uf: string | null;
  carteiraNome: string;
  origem: Origem;
  dataDesejada: string | null;
  valorCentavos: number | null;
  etapaDesde: Date;
  parado: boolean;
  diasParado: number;
  holdsAtivos: number;
  /** Etapa aberta sem texto de próximo passo. */
  semProximoPasso: boolean;
  /** Próxima atividade com data anterior a hoje. */
  atividadeAtrasada: boolean;
}

async function diasParaParado(db: Db): Promise<number> {
  const v = await lerConfiguracao(db, 'crm_lead_parado_dias');
  return typeof v === 'number' ? v : 7;
}

/** Funil em colunas, na ordem das etapas. Fechados e perdidos só dos últimos 60 dias. */
export async function listarFunil(db: Db, a: Acesso, opcoes: { agora?: Date; hoje?: string } = {}): Promise<{ etapa: Etapa; texto: string; negociacoes: CartaoFunil[] }[]> {
  exigir(a, 'crm', 'ver');
  const agora = opcoes.agora ?? new Date();
  const hoje = opcoes.hoje ?? agora.toISOString().slice(0, 10);
  const limiteParado = await diasParaParado(db);
  const corte = new Date(agora.getTime() - DIAS_NO_FUNIL_DEPOIS_DE_DECIDIDO * DIA_MS);
  const linhas = await db
    .select({ n: negociacao, clienteNome: cliente.nome, cidade: cliente.cidade, uf: cliente.uf, carteiraNome: usuario.nome })
    .from(negociacao)
    .innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
    .innerJoin(usuario, eq(usuario.id, cliente.carteiraVendedorId))
    .where(and(vivo(negociacao), filtroCarteira(a), or(inArray(negociacao.etapa, ETAPAS_ABERTAS), gte(negociacao.etapaDesde, corte))))
    .orderBy(asc(negociacao.etapaDesde))
    .limit(1000);
  const ids = linhas.map((l) => l.n.id);
  const holds = ids.length
    ? await db
        .select({ negociacaoId: hold.negociacaoId, total: sql<number>`count(*)::int` })
        .from(hold)
        .where(and(inArray(hold.negociacaoId, ids), eq(hold.situacao, 'ativo')))
        .groupBy(hold.negociacaoId)
    : [];
  const cartoes = linhas.map(({ n, clienteNome, cidade, uf, carteiraNome }): CartaoFunil & { etapa: Etapa } => {
    const diasParado = Math.floor((agora.getTime() - n.ultimaAtividadeEm.getTime()) / DIA_MS);
    return {
      id: n.id,
      etapa: n.etapa,
      titulo: n.titulo,
      clienteId: n.clienteId,
      clienteNome,
      cidade,
      uf,
      carteiraNome,
      origem: n.origem,
      dataDesejada: n.dataDesejada,
      valorCentavos: n.valorCentavos,
      etapaDesde: n.etapaDesde,
      diasParado,
      parado: ETAPAS_ABERTAS.includes(n.etapa) && diasParado >= limiteParado,
      holdsAtivos: holds.find((h) => h.negociacaoId === n.id)?.total ?? 0,
      semProximoPasso: ETAPAS_ABERTAS.includes(n.etapa) && !n.proximaAtividade?.trim(),
      atividadeAtrasada: ETAPAS_ABERTAS.includes(n.etapa) && !!n.proximaAtividadeEm && n.proximaAtividadeEm < hoje,
    };
  });
  return ETAPAS.map((e) => ({ etapa: e.valor, texto: e.texto, negociacoes: cartoes.filter((c) => c.etapa === e.valor) }));
}

export interface DetalheNegociacao {
  negociacao: typeof negociacao.$inferSelect;
  cliente: { id: string; nome: string; cidade: string | null; uf: string | null };
  carteiraNome: string;
  podeEditar: boolean;
  historico: { tipo: 'etapa' | 'nota'; de: Etapa | null; para: Etapa | null; texto: string | null; usuario: string; em: Date }[];
  holds: (typeof hold.$inferSelect)[];
}

export async function obterNegociacao(db: Db, a: Acesso, id: string): Promise<DetalheNegociacao> {
  exigir(a, 'crm', 'ver');
  const n = await negociacaoDaCarteira(db, a, id);
  const [c] = await db
    .select({ id: cliente.id, nome: cliente.nome, cidade: cliente.cidade, uf: cliente.uf, carteiraNome: usuario.nome })
    .from(cliente)
    .innerJoin(usuario, eq(usuario.id, cliente.carteiraVendedorId))
    .where(eq(cliente.id, n.clienteId));
  const historico = await db
    .select({ h: negociacaoHistorico, usuario: usuario.nome })
    .from(negociacaoHistorico)
    .innerJoin(usuario, eq(usuario.id, negociacaoHistorico.usuarioId))
    .where(eq(negociacaoHistorico.negociacaoId, id))
    .orderBy(asc(negociacaoHistorico.criadoEm), asc(negociacaoHistorico.id));
  const holds = await db.select().from(hold).where(eq(hold.negociacaoId, id)).orderBy(asc(hold.data));
  return {
    negociacao: n,
    cliente: { id: c!.id, nome: c!.nome, cidade: c!.cidade, uf: c!.uf },
    carteiraNome: c!.carteiraNome,
    podeEditar: tem(a, 'crm', 'editar'),
    historico: historico.map(({ h, usuario: u }) => ({ tipo: h.tipo as 'etapa' | 'nota', de: h.de, para: h.para, texto: h.texto, usuario: u, em: h.criadoEm })),
    holds,
  };
}

/** Negociações de um cliente (para a ficha). */
export async function negociacoesDoCliente(db: Db, a: Acesso, clienteId: string) {
  exigir(a, 'crm', 'ver');
  await clienteDaCarteira(db, a, clienteId);
  return db
    .select({ id: negociacao.id, titulo: negociacao.titulo, etapa: negociacao.etapa, etapaDesde: negociacao.etapaDesde, dataDesejada: negociacao.dataDesejada })
    .from(negociacao)
    .where(and(eq(negociacao.clienteId, clienteId), vivo(negociacao)))
    .orderBy(desc(negociacao.criadoEm));
}

// ---------------------------------------------------------------------------
// Holds
// ---------------------------------------------------------------------------

const esquemaHold = z
  .object({
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data do show.'),
    validade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a validade do hold.'),
  })
  .refine((h) => h.validade <= h.data, { message: 'A validade do hold precisa ser antes da data do show (ou no mesmo dia).' });

/** Segura uma data para a negociação até a validade. Não cria show nem aparece como confirmado. */
export async function criarHold(db: Db, a: Acesso, negociacaoId: string, dados: { data: string; validade: string }, hoje: string): Promise<string> {
  exigir(a, 'crm', 'editar');
  const n = await negociacaoDaCarteira(db, a, negociacaoId);
  if (!ETAPAS_ABERTAS.includes(n.etapa)) throw new Error('Só negociação em aberto pode segurar data.');
  const d = validar(esquemaHold, dados);
  if (d.validade < hoje) throw new Error('A validade do hold já passou.');
  return executarComo(db, a.usuarioId, async (tx) => {
    const [h] = await tx.insert(hold).values({ negociacaoId, ...d, criadoPor: a.usuarioId }).returning({ id: hold.id });
    await tx.update(negociacao).set({ ultimaAtividadeEm: new Date() }).where(eq(negociacao.id, negociacaoId));
    return h!.id;
  });
}

/** Libera a data (com motivo). O hold fica guardado. */
export async function liberarHold(db: Db, a: Acesso, holdId: string, motivo: string): Promise<void> {
  exigir(a, 'crm', 'editar');
  const [h] = await db.select().from(hold).where(eq(hold.id, holdId));
  if (!h) throw new Error('Hold não encontrado.');
  await negociacaoDaCarteira(db, a, h.negociacaoId);
  const m = motivo?.trim();
  if (!m) throw new Error('Informe o motivo para liberar a data.');
  if (h.situacao !== 'ativo') throw new Error('Este hold já não está ativo.');
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .update(hold)
      .set({ situacao: 'liberado', motivoLiberacao: m, atualizadoPor: a.usuarioId, atualizadoEm: new Date() })
      .where(eq(hold.id, holdId)),
  );
}

// ---------------------------------------------------------------------------
// Previsão ponderada (valor × chance da etapa)
// ---------------------------------------------------------------------------

export interface PrevisaoPonderada {
  totalCentavos: number;
  porEtapa: { etapa: Etapa; texto: string; valorCentavos: number; chanceBp: number; ponderadoCentavos: number }[];
}

/**
 * Soma esperada das negociações abertas com valor: valor × chance da etapa.
 * Chances em pontos-base da configuração `crm_chance_etapa` (padrão lead 10%,
 * qualificado 25%, proposta 50%, negociação 75%). Vendedor vê só a carteira.
 * `hoje` é aceito por consistência com as demais consultas (a previsão não
 * depende da data; negociações vencidas contam pelo valor, não pelo prazo).
 */
export async function previsaoPonderada(db: Db, a: Acesso, _hoje?: string): Promise<PrevisaoPonderada> {
  exigir(a, 'crm', 'ver');
  void _hoje;
  const chances = await lerChancesPorEtapa(db);
  const chanceDe = (etapa: Etapa): number => chances[etapa as keyof typeof chances] ?? 0;
  const linhas = await db
    .select({ etapa: negociacao.etapa, valorCentavos: negociacao.valorCentavos })
    .from(negociacao)
    .innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
    .where(and(vivo(negociacao), filtroCarteira(a), inArray(negociacao.etapa, ETAPAS_ABERTAS)));
  const porEtapa = ETAPAS_ABERTAS.map((etapa) => {
    const ls = linhas.filter((l) => l.etapa === etapa && l.valorCentavos != null);
    const valorCentavos = ls.reduce((s, l) => s + (l.valorCentavos ?? 0), 0);
    const chanceBp = chanceDe(etapa);
    return {
      etapa,
      texto: ETAPAS.find((e) => e.valor === etapa)?.texto ?? etapa,
      valorCentavos,
      chanceBp,
      ponderadoCentavos: Math.round((valorCentavos * chanceBp) / 10000),
    };
  });
  return { totalCentavos: porEtapa.reduce((s, e) => s + e.ponderadoCentavos, 0), porEtapa };
}

// ---------------------------------------------------------------------------
// Alertas do Painel do dia
// ---------------------------------------------------------------------------

const somarDias = (data: string, dias: number) => new Date(Date.parse(`${data}T12:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);

export interface AlertasCrm {
  holds: { id: string; negociacaoId: string; titulo: string; clienteNome: string; data: string; validade: string; vencido: boolean }[];
  parados: { id: string; titulo: string; clienteNome: string; etapa: Etapa; dias: number }[];
}

/** Holds vencendo (ou vencidos, com a data ainda por vir) e negociações paradas, da carteira de quem vê. */
export async function alertasDoCrm(db: Db, a: Acesso, opcoes: { hoje: string; agora?: Date }): Promise<AlertasCrm> {
  if (!tem(a, 'crm', 'ver')) return { holds: [], parados: [] };
  const agora = opcoes.agora ?? new Date();
  const aviso = await lerConfiguracao(db, 'crm_aviso_hold_dias');
  const limite = somarDias(opcoes.hoje, typeof aviso === 'number' ? aviso : 2);
  const holds = await db
    .select({ h: hold, titulo: negociacao.titulo, clienteNome: cliente.nome })
    .from(hold)
    .innerJoin(negociacao, eq(negociacao.id, hold.negociacaoId))
    .innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
    .where(and(vivo(negociacao), filtroCarteira(a), eq(hold.situacao, 'ativo'), lte(hold.validade, limite), gte(hold.data, opcoes.hoje)))
    .orderBy(asc(hold.validade));

  const diasParado = await diasParaParado(db);
  const corte = new Date(agora.getTime() - diasParado * DIA_MS);
  const parados = await db
    .select({ n: negociacao, clienteNome: cliente.nome })
    .from(negociacao)
    .innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
    .where(and(vivo(negociacao), filtroCarteira(a), inArray(negociacao.etapa, ETAPAS_ABERTAS), lte(negociacao.ultimaAtividadeEm, corte)))
    .orderBy(asc(negociacao.ultimaAtividadeEm))
    .limit(50);

  return {
    holds: holds.map(({ h, titulo, clienteNome }) => ({
      id: h.id,
      negociacaoId: h.negociacaoId,
      titulo,
      clienteNome,
      data: h.data,
      validade: h.validade,
      vencido: h.validade < opcoes.hoje,
    })),
    parados: parados.map(({ n, clienteNome }) => ({
      id: n.id,
      titulo: n.titulo,
      clienteNome,
      etapa: n.etapa,
      dias: Math.floor((agora.getTime() - n.ultimaAtividadeEm.getTime()) / DIA_MS),
    })),
  };
}
