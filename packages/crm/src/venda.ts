/**
 * Fase 5, bloco D: fechar a venda (show + parcelas + contrato), pós-venda, reativação e parcerias.
 * Quem vê e mexe segue a carteira do cliente, como no resto do CRM.
 */
import { and, asc, desc, eq, gt, inArray, isNotNull, lt, lte, ne, notExists, sql } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { cliente, contrato, evento, eventoParcela, hold, modeloContrato, negociacao, negociacaoHistorico, posVenda, simulacao, usuario } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigir, tem, type Acesso } from '@djboss/core';
import { esquemaParcelas, inserirEventoDeVenda, type ParcelaDoShow } from '@djboss/eventos';
import { podeUsarSimulador, validarEntrada } from '@djboss/simulador';
import { clienteDaCarteira, daCarteira } from './clientes';
import { valoresDoContrato, type ValoresContrato } from './contrato';
import { negociacaoDaCarteira } from './funil';
import { menosMeses } from './localizacao';

const DIA_MS = 86_400_000;
const somarDias = (data: string, dias: number) => new Date(Date.parse(`${data}T12:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / DIA_MS);
const dataBr = (iso: string) => iso.split('-').reverse().join('/');

function validar<T>(esquema: z.ZodType<T>, dados: unknown): T {
  const r = esquema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  return r.data;
}

/** Show visível para o CRM de quem pede: o cliente do show está na carteira (ou é administrador). */
async function showDaCarteira(db: Db, a: Acesso, eventoId: string) {
  const [r] = await db
    .select({ e: evento, carteira: cliente.carteiraVendedorId, c: cliente })
    .from(evento)
    .leftJoin(cliente, eq(cliente.id, evento.clienteId))
    .where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!r) throw new Error('Show não encontrado.');
  const permitido = ehAdministrador(a) || (r.carteira ? daCarteira(a, { carteiraVendedorId: r.carteira }) : r.e.vendedorId === a.usuarioId);
  if (!permitido) throw new AcessoNegado('Este show não está na sua carteira.');
  return { evento: r.e, cliente: r.c };
}

// ---------------------------------------------------------------------------
// Fechar venda
// ---------------------------------------------------------------------------

const textoOpcional = z
  .string()
  .trim()
  .nullish()
  .transform((v) => v || null);

const esquemaVenda = z.object({
  nome: textoOpcional,
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data do show.'),
  inicio: textoOpcional,
  fim: textoOpcional,
  cidade: z.string().trim().min(1, 'Informe a cidade do show.'),
  uf: textoOpcional,
  local: textoOpcional,
  cacheCentavos: z.number('Informe o cachê.').int('Cachê inválido.').positive('Informe o cachê.'),
  /** Ajuda de custo dentro do valor total (vem da simulação). A comissão não incide sobre ela. */
  ajudaCustoCentavos: z
    .number('Ajuda de custo inválida.')
    .int('Ajuda de custo inválida.')
    .min(0, 'A ajuda de custo não pode ser negativa.')
    .nullish()
    .transform((v) => v ?? 0),
  parcelas: esquemaParcelas.default([]),
  observacoes: textoOpcional,
});
export type DadosVenda = z.input<typeof esquemaVenda>;

/**
 * Fecha a venda: cria o show (origem CRM, confirmado) com as parcelas do cachê, liga à negociação,
 * move para "Fechado" e converte o hold. Pode ser chamado de novo (dois cliques, reenvio): devolve
 * o mesmo show e não cria nada.
 */
export async function fecharVenda(db: Db, a: Acesso, negociacaoId: string, dados: DadosVenda): Promise<{ eventoId: string; criado: boolean }> {
  exigir(a, 'crm', 'editar');
  await negociacaoDaCarteira(db, a, negociacaoId);
  return executarComo(db, a.usuarioId, async (tx) => {
    // Trava a negociação: o segundo clique espera o primeiro terminar e encontra o show pronto.
    const [n] = await tx.select().from(negociacao).where(eq(negociacao.id, negociacaoId)).for('update');
    if (!n) throw new Error('Negociação não encontrada.');
    if (n.eventoId) {
      const [show] = await tx.select({ apagadoEm: evento.apagadoEm }).from(evento).where(eq(evento.id, n.eventoId));
      if (show?.apagadoEm) throw new Error('O show desta venda está na lixeira. Restaure o show antes.');
      return { eventoId: n.eventoId, criado: false };
    }
    if (n.etapa === 'perdido') throw new Error('Esta negociação está perdida. Volte para uma etapa aberta antes de fechar a venda.');
    const d = validar(esquemaVenda, dados);
    const [c] = await tx.select().from(cliente).where(eq(cliente.id, n.clienteId));

    const eventoId = await inserirEventoDeVenda(
      tx,
      a,
      {
        nome: d.nome ?? n.titulo,
        data: d.data,
        inicio: d.inicio,
        fim: d.fim,
        cidade: d.cidade,
        uf: d.uf,
        local: d.local,
        clienteId: n.clienteId,
        cacheCentavos: d.cacheCentavos,
        ajudaCustoCentavos: d.ajudaCustoCentavos,
        status: 'verde',
        vendedorId: c!.carteiraVendedorId,
        observacoes: d.observacoes,
      },
      d.parcelas as ParcelaDoShow[],
    );

    const agora = new Date();
    await tx
      .update(negociacao)
      .set({
        etapa: 'fechado',
        etapaDesde: n.etapa === 'fechado' ? n.etapaDesde : agora,
        eventoId,
        valorCentavos: d.cacheCentavos,
        motivoPerda: null,
        ultimaAtividadeEm: agora,
        primeiraRespostaEm: n.primeiraRespostaEm ?? agora,
        atualizadoPor: a.usuarioId,
        atualizadoEm: agora,
      })
      .where(eq(negociacao.id, negociacaoId));
    if (n.etapa !== 'fechado') {
      await tx.insert(negociacaoHistorico).values({
        negociacaoId,
        tipo: 'etapa',
        de: n.etapa,
        para: 'fechado',
        texto: 'Venda fechada: show criado.',
        usuarioId: a.usuarioId,
      });
    }
    await tx
      .update(hold)
      .set({ situacao: 'convertido', atualizadoPor: a.usuarioId, atualizadoEm: agora })
      .where(and(eq(hold.negociacaoId, negociacaoId), eq(hold.situacao, 'ativo')));
    return { eventoId, criado: true };
  });
}

export interface SimulacaoDaVenda {
  id: string;
  titulo: string;
  data: string;
  cacheCentavos: number;
  ajudaCustoCentavos: number;
}

/**
 * Simulação mais recente do cliente da negociação, para o formulário de fechar venda trazer a ajuda
 * de custo simulada (o show nasce com a mesma conta do simulador). Sem simulação, ou sem acesso ao
 * simulador: null.
 */
export async function simulacaoDaNegociacao(db: Db, a: Acesso, negociacaoId: string): Promise<SimulacaoDaVenda | null> {
  const n = await negociacaoDaCarteira(db, a, negociacaoId);
  if (!podeUsarSimulador(a)) return null;
  const [s] = await db
    .select()
    .from(simulacao)
    .where(eq(simulacao.clienteId, n.clienteId))
    .orderBy(desc(sql`coalesce(${simulacao.atualizadoEm}, ${simulacao.criadoEm})`))
    .limit(1);
  if (!s) return null;
  let ajudaCustoCentavos = 0;
  try {
    ajudaCustoCentavos = validarEntrada(s.entrada).ajudaCustoCentavos;
  } catch {
    // Entrada antiga que não valida mais: sem ajuda sugerida (o campo continua editável).
  }
  return { id: s.id, titulo: s.titulo, data: s.data, cacheCentavos: s.cacheCentavos, ajudaCustoCentavos };
}

// ---------------------------------------------------------------------------
// Contrato
// ---------------------------------------------------------------------------

export const SEM_MODELO =
  'Não há modelo de contrato. O dono precisa enviar o modelo (.docx) em Configuração › Modelo de contrato.';

export interface ModeloDeContrato {
  id: string;
  nomeArquivo: string;
  caminho: string;
  tamanhoBytes: number;
  enviadoEm: Date;
}

/** Modelo em uso (ou null, se o dono ainda não enviou). */
export async function modeloDeContratoAtivo(db: Db): Promise<ModeloDeContrato | null> {
  const [m] = await db.select().from(modeloContrato).where(eq(modeloContrato.ativo, true));
  return m ? { id: m.id, nomeArquivo: m.nomeArquivo, caminho: m.caminho, tamanhoBytes: m.tamanhoBytes, enviadoEm: m.enviadoEm } : null;
}

/** Guarda o modelo enviado pelo dono. O anterior fica guardado, fora de uso. */
export async function registrarModeloContrato(
  db: Db,
  a: Acesso,
  d: { nomeArquivo: string; caminho: string; tamanhoBytes: number },
): Promise<string> {
  if (!ehAdministrador(a)) throw new AcessoNegado('Só o dono troca o modelo de contrato.');
  return executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(modeloContrato).set({ ativo: false }).where(eq(modeloContrato.ativo, true));
    const [m] = await tx
      .insert(modeloContrato)
      .values({ ...d, enviadoPor: a.usuarioId })
      .returning({ id: modeloContrato.id });
    return m!.id;
  });
}

/**
 * Tudo o que é preciso para gerar o contrato do show: o modelo em uso e os valores dos campos.
 * Sem modelo, para aqui: nenhum contrato é gerado.
 */
export async function prepararContrato(
  db: Db,
  a: Acesso,
  eventoId: string,
): Promise<{ modelo: ModeloDeContrato; valores: ValoresContrato }> {
  exigir(a, 'crm', 'editar');
  const { evento: e, cliente: c } = await showDaCarteira(db, a, eventoId);
  const modelo = await modeloDeContratoAtivo(db);
  if (!modelo) throw new Error(SEM_MODELO);
  if (e.cacheCentavos == null) throw new Error('Informe o cachê do show antes de gerar o contrato.');
  const parcelas = await db
    .select()
    .from(eventoParcela)
    .where(and(eq(eventoParcela.eventoId, eventoId), eq(eventoParcela.ativo, true)))
    .orderBy(asc(eventoParcela.numero));
  return {
    modelo,
    valores: valoresDoContrato({
      contratante: c?.razaoSocial || c?.nome || e.contratante || '',
      data: e.data,
      cidade: e.cidade,
      uf: e.uf,
      cacheCentavos: e.cacheCentavos,
      parcelas,
    }),
  };
}

/** Registra o contrato gerado (o arquivo já guardado). Cada geração é uma nova versão. */
export async function registrarContrato(
  db: Db,
  a: Acesso,
  d: { eventoId: string; modeloId: string; caminho: string },
): Promise<{ id: string; versao: number; nomeArquivo: string }> {
  exigir(a, 'crm', 'editar');
  const { evento: e } = await showDaCarteira(db, a, d.eventoId);
  return executarComo(db, a.usuarioId, async (tx) => {
    await tx.select({ id: evento.id }).from(evento).where(eq(evento.id, e.id)).for('update');
    const [m] = await tx
      .select({ max: sql<number>`coalesce(max(${contrato.versao}), 0)::int` })
      .from(contrato)
      .where(eq(contrato.eventoId, e.id));
    const versao = (m?.max ?? 0) + 1;
    const [n] = await tx.select({ id: negociacao.id }).from(negociacao).where(and(eq(negociacao.eventoId, e.id), vivo(negociacao)));
    const nomeArquivo = `Contrato - ${e.nome.replace(/[\\/:*?"<>|]/g, '-')} - ${dataBr(e.data).replace(/\//g, '-')} - v${versao}.docx`;
    const [r] = await tx
      .insert(contrato)
      .values({
        eventoId: e.id,
        negociacaoId: n?.id ?? null,
        clienteId: e.clienteId,
        modeloId: d.modeloId,
        versao,
        caminho: d.caminho,
        nomeArquivo,
        geradoPor: a.usuarioId,
      })
      .returning({ id: contrato.id });
    return { id: r!.id, versao, nomeArquivo };
  });
}

export interface ContratoGerado {
  id: string;
  eventoId: string;
  showNome: string;
  showData: string;
  versao: number;
  nomeArquivo: string;
  geradoPor: string;
  geradoEm: Date;
}

async function listarContratos(db: Db, filtro: ReturnType<typeof eq>): Promise<ContratoGerado[]> {
  const linhas = await db
    .select({ k: contrato, showNome: evento.nome, showData: evento.data, geradoPor: usuario.nome })
    .from(contrato)
    .innerJoin(evento, eq(evento.id, contrato.eventoId))
    .innerJoin(usuario, eq(usuario.id, contrato.geradoPor))
    .where(and(filtro, vivo(evento)))
    .orderBy(desc(evento.data), desc(contrato.versao));
  return linhas.map(({ k, showNome, showData, geradoPor }) => ({
    id: k.id,
    eventoId: k.eventoId,
    showNome,
    showData,
    versao: k.versao,
    nomeArquivo: k.nomeArquivo,
    geradoPor,
    geradoEm: k.geradoEm,
  }));
}

export async function contratosDoShow(db: Db, a: Acesso, eventoId: string): Promise<ContratoGerado[]> {
  exigir(a, 'crm', 'ver');
  await showDaCarteira(db, a, eventoId);
  return listarContratos(db, eq(contrato.eventoId, eventoId));
}

export async function contratosDoCliente(db: Db, a: Acesso, clienteId: string): Promise<ContratoGerado[]> {
  exigir(a, 'crm', 'ver');
  await clienteDaCarteira(db, a, clienteId);
  return listarContratos(db, eq(contrato.clienteId, clienteId));
}

/** Arquivo de um contrato, para baixar, conferindo a carteira. */
export async function arquivoDoContrato(db: Db, a: Acesso, contratoId: string): Promise<{ caminho: string; nomeArquivo: string }> {
  exigir(a, 'crm', 'ver');
  const [k] = await db.select().from(contrato).where(eq(contrato.id, contratoId));
  if (!k) throw new Error('Contrato não encontrado.');
  await showDaCarteira(db, a, k.eventoId);
  return { caminho: k.caminho, nomeArquivo: k.nomeArquivo };
}

// ---------------------------------------------------------------------------
// Pós-venda
// ---------------------------------------------------------------------------

/** Sem histórico suficiente, a próxima data sugerida fica 90 dias depois. */
export const INTERVALO_PADRAO_DIAS = 90;
/** Por quantos dias depois do show o pós-venda fica pendente no painel. */
export const DIAS_LEMBRETE_POS_VENDA = 60;

/**
 * Próxima data a oferecer para a casa: último show + o intervalo de costume (mediana entre os shows).
 * Com menos de dois shows, 90 dias. Se a data já passou, anda mais um intervalo.
 */
export function sugerirProximaData(datas: string[], hoje: string): string {
  const ordenadas = [...new Set(datas)].sort();
  let intervalo = INTERVALO_PADRAO_DIAS;
  if (ordenadas.length >= 2) {
    const difs = ordenadas.slice(1).map((d, i) => diasEntre(ordenadas[i]!, d)).sort((x, y) => x - y);
    const meio = Math.floor(difs.length / 2);
    intervalo = Math.max(1, difs.length % 2 ? difs[meio]! : Math.round((difs[meio - 1]! + difs[meio]!) / 2));
  }
  let proxima = somarDias(ordenadas.at(-1) ?? hoje, intervalo);
  while (proxima <= hoje) proxima = somarDias(proxima, intervalo);
  return proxima;
}

const esquemaPosVenda = z.object({
  nota: z
    .number('A nota vai de 1 a 5.')
    .int('A nota vai de 1 a 5.')
    .min(1, 'A nota vai de 1 a 5.')
    .max(5, 'A nota vai de 1 a 5.')
    .nullish()
    .transform((v) => v ?? null),
  feedback: z.string('Escreva o retorno do contratante.').trim().min(1, 'Escreva o retorno do contratante.').max(2000, 'Retorno: no máximo 2000 caracteres.'),
});

/** Registra o retorno do contratante depois do show e sugere a próxima data pelo intervalo de costume da casa. */
export async function registrarPosVenda(
  db: Db,
  a: Acesso,
  eventoId: string,
  dados: z.input<typeof esquemaPosVenda>,
  hoje: string,
): Promise<{ id: string; proximaDataSugerida: string | null }> {
  exigir(a, 'crm', 'editar');
  const { evento: e } = await showDaCarteira(db, a, eventoId);
  const d = validar(esquemaPosVenda, dados);
  const [existe] = await db.select({ id: posVenda.id }).from(posVenda).where(eq(posVenda.eventoId, eventoId));
  if (existe) throw new Error('Este show já tem pós-venda registrado.');
  let proxima: string | null = null;
  if (e.clienteId) {
    const shows = await db
      .select({ data: evento.data })
      .from(evento)
      .where(and(eq(evento.clienteId, e.clienteId), eq(evento.status, 'verde'), vivo(evento), lte(evento.data, e.data)));
    proxima = sugerirProximaData(
      shows.map((s) => s.data),
      hoje,
    );
  }
  return executarComo(db, a.usuarioId, async (tx) => {
    const [r] = await tx
      .insert(posVenda)
      .values({ eventoId, clienteId: e.clienteId, nota: d.nota, feedback: d.feedback, proximaDataSugerida: proxima, registradoPor: a.usuarioId })
      .onConflictDoNothing()
      .returning({ id: posVenda.id });
    if (!r) throw new Error('Este show já tem pós-venda registrado.');
    return { id: r.id, proximaDataSugerida: proxima };
  });
}

export interface PosVendaPendente {
  eventoId: string;
  nome: string;
  data: string;
  clienteId: string;
  clienteNome: string;
}

/** Shows confirmados que já passaram (até 60 dias) e ainda não têm pós-venda, da carteira de quem vê. */
export async function posVendaPendentes(db: Db, a: Acesso, hoje: string): Promise<PosVendaPendente[]> {
  if (!tem(a, 'crm', 'ver')) return [];
  const linhas = await db
    .select({ e: evento, clienteNome: cliente.nome })
    .from(evento)
    .innerJoin(cliente, eq(cliente.id, evento.clienteId))
    .where(
      and(
        ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId),
        eq(evento.status, 'verde'),
        vivo(evento),
        lt(evento.data, hoje),
        gt(evento.data, somarDias(hoje, -DIAS_LEMBRETE_POS_VENDA - 1)),
        notExists(db.select({ x: sql`1` }).from(posVenda).where(eq(posVenda.eventoId, evento.id))),
      ),
    )
    .orderBy(asc(evento.data));
  return linhas.map(({ e, clienteNome }) => ({ eventoId: e.id, nome: e.nome, data: e.data, clienteId: e.clienteId!, clienteNome }));
}

export async function posVendaDoShow(db: Db, a: Acesso, eventoId: string) {
  exigir(a, 'crm', 'ver');
  await showDaCarteira(db, a, eventoId);
  const [p] = await db
    .select({ p: posVenda, registradoPor: usuario.nome })
    .from(posVenda)
    .innerJoin(usuario, eq(usuario.id, posVenda.registradoPor))
    .where(eq(posVenda.eventoId, eventoId));
  return p ? { ...p.p, registradoPorNome: p.registradoPor } : null;
}

/** Tudo do CRM de um show, de uma vez: data, contratos gerados e pós-venda. */
export async function vendaDoShow(db: Db, a: Acesso, eventoId: string) {
  exigir(a, 'crm', 'ver');
  const { evento: e } = await showDaCarteira(db, a, eventoId);
  const [contratos, pos] = await Promise.all([listarContratos(db, eq(contrato.eventoId, eventoId)), posVendaDoShow(db, a, eventoId)]);
  return { data: e.data, status: e.status, contratos, posVenda: pos };
}

export async function posVendasDoCliente(db: Db, a: Acesso, clienteId: string) {
  exigir(a, 'crm', 'ver');
  await clienteDaCarteira(db, a, clienteId);
  return db
    .select({ id: posVenda.id, eventoId: posVenda.eventoId, showNome: evento.nome, showData: evento.data, nota: posVenda.nota, feedback: posVenda.feedback, proximaDataSugerida: posVenda.proximaDataSugerida })
    .from(posVenda)
    .innerJoin(evento, eq(evento.id, posVenda.eventoId))
    .where(and(eq(posVenda.clienteId, clienteId), vivo(evento)))
    .orderBy(desc(evento.data));
}

// ---------------------------------------------------------------------------
// Reativação
// ---------------------------------------------------------------------------

export interface ClienteParaReativar {
  id: string;
  nome: string;
  cidade: string | null;
  uf: string | null;
  parceria: boolean;
  /** Último show ou movimento de negociação (data). Null = nunca. */
  ultimoContato: string | null;
  diasSemContato: number | null;
}

const dataEmSaoPaulo = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);

/**
 * Clientes da carteira sem contato há `meses` meses ou mais (último show ou movimento de negociação),
 * e os que nunca tiveram contato. Quem já tem show marcado à frente fica fora.
 */
export async function clientesParaReativar(db: Db, a: Acesso, hoje: string, meses = 6): Promise<ClienteParaReativar[]> {
  exigir(a, 'crm', 'ver');
  if (!Number.isInteger(meses) || meses < 1 || meses > 120) throw new Error('Sem contato há: de 1 a 120 meses.');
  const clientes = await db
    .select()
    .from(cliente)
    .where(and(vivo(cliente), ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId)));
  if (!clientes.length) return [];
  const ids = clientes.map((c) => c.id);
  const shows = await db
    .select({ clienteId: evento.clienteId, data: evento.data })
    .from(evento)
    .where(and(inArray(evento.clienteId, ids), ne(evento.status, 'cinza'), vivo(evento)));
  const negs = await db
    .select({ clienteId: negociacao.clienteId, em: negociacao.ultimaAtividadeEm })
    .from(negociacao)
    .where(and(inArray(negociacao.clienteId, ids), vivo(negociacao)));

  const corte = menosMeses(hoje, meses);
  const lista: ClienteParaReativar[] = [];
  for (const c of clientes) {
    const doCliente = shows.filter((s) => s.clienteId === c.id);
    if (doCliente.some((s) => s.data > hoje)) continue; // já tem show marcado
    const datas = [
      ...doCliente.map((s) => s.data),
      ...negs.filter((n) => n.clienteId === c.id).map((n) => dataEmSaoPaulo(n.em)),
    ].filter((d) => d <= hoje);
    const ultimo = datas.sort().at(-1) ?? null;
    if (ultimo && ultimo >= corte) continue;
    lista.push({
      id: c.id,
      nome: c.nome,
      cidade: c.cidade,
      uf: c.uf,
      parceria: c.parceria,
      ultimoContato: ultimo,
      diasSemContato: ultimo ? diasEntre(ultimo, hoje) : null,
    });
  }
  return lista.sort((x, y) => (x.ultimoContato ?? '').localeCompare(y.ultimoContato ?? '') || x.nome.localeCompare(y.nome));
}

// ---------------------------------------------------------------------------
// Parcerias
// ---------------------------------------------------------------------------

export const META_PARCERIA = 3;
export const JANELA_PARCERIA = { minDias: 60, maxDias: 90 };
/** O lembrete começa este tanto antes de a janela abrir. */
const ANTECEDENCIA_LEMBRETE_DIAS = 15;

export interface SituacaoParceria {
  ano: number;
  datasNoAno: number;
  faltam: number;
  /** Próxima data marcada à frente, se houver. */
  proximaMarcada: string | null;
  /** Quando marcar a próxima: 2 a 3 meses depois da última. Null = sem show ainda. */
  janela: { de: string; ate: string } | null;
  lembrar: boolean;
}

/** Parceria: três datas por ano, com 2 a 3 meses entre elas. */
export function situacaoParceria(datas: string[], hoje: string): SituacaoParceria {
  const ano = Number(hoje.slice(0, 4));
  const ordenadas = [...new Set(datas)].sort();
  const datasNoAno = ordenadas.filter((d) => d.startsWith(`${ano}-`)).length;
  const faltam = Math.max(0, META_PARCERIA - datasNoAno);
  const proximaMarcada = ordenadas.find((d) => d > hoje) ?? null;
  const ultima = ordenadas.filter((d) => d <= hoje).at(-1) ?? null;
  const janela = ultima ? { de: somarDias(ultima, JANELA_PARCERIA.minDias), ate: somarDias(ultima, JANELA_PARCERIA.maxDias) } : null;
  const lembrar = faltam > 0 && !proximaMarcada && (!janela || hoje >= somarDias(janela.de, -ANTECEDENCIA_LEMBRETE_DIAS));
  return { ano, datasNoAno, faltam, proximaMarcada, janela, lembrar };
}

export async function marcarParceria(db: Db, a: Acesso, clienteId: string, parceria: boolean): Promise<void> {
  exigir(a, 'crm', 'editar');
  await clienteDaCarteira(db, a, clienteId);
  await executarComo(db, a.usuarioId, (tx) =>
    tx.update(cliente).set({ parceria, atualizadoPor: a.usuarioId, atualizadoEm: new Date() }).where(eq(cliente.id, clienteId)),
  );
}

export interface ParceriaNaCarteira {
  clienteId: string;
  nome: string;
  cidade: string | null;
  situacao: SituacaoParceria;
}

export async function parceriasDaCarteira(db: Db, a: Acesso, hoje: string): Promise<ParceriaNaCarteira[]> {
  if (!tem(a, 'crm', 'ver')) return [];
  const casas = await db
    .select()
    .from(cliente)
    .where(and(eq(cliente.parceria, true), vivo(cliente), ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId)))
    .orderBy(asc(cliente.nome));
  if (!casas.length) return [];
  const shows = await db
    .select({ clienteId: evento.clienteId, data: evento.data })
    .from(evento)
    .where(and(inArray(evento.clienteId, casas.map((c) => c.id)), ne(evento.status, 'cinza'), vivo(evento), isNotNull(evento.clienteId)));
  return casas.map((c) => ({
    clienteId: c.id,
    nome: c.nome,
    cidade: c.cidade,
    situacao: situacaoParceria(
      shows.filter((s) => s.clienteId === c.id).map((s) => s.data),
      hoje,
    ),
  }));
}

/** Lembretes do Painel do dia: pós-venda pendente e parcerias que pedem a próxima data. Sem CRM, nada. */
export async function lembretesDoCrm(db: Db, a: Acesso, hoje: string): Promise<{ posVenda: PosVendaPendente[]; parcerias: ParceriaNaCarteira[] }> {
  if (!tem(a, 'crm', 'ver')) return { posVenda: [], parcerias: [] };
  const [pv, pa] = await Promise.all([posVendaPendentes(db, a, hoje), parceriasDaCarteira(db, a, hoje)]);
  return { posVenda: pv, parcerias: pa.filter((p) => p.situacao.lembrar) };
}
