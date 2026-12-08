import { and, asc, count, eq, gte, inArray, isNull, lt, ne, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { caixa, cartao, categoria, conta, cupom, evento, juncao, lancamento, usuario } from '@djboss/db/schema';
import { AcessoNegado, executarComo, exigir, tem, type Acesso } from '@djboss/core';
import type { Aviso } from './avisos';
import { lerConfiguracao } from './configuracao';
import { caixasDoEscopo } from './escopo';
import { incluirNaJuncaoDoMovimento, type EstadoAnterior } from './juncao';
import { conferirCategoria, conferirShowOuCentro } from './conferir';
import { criarLancamento, registrarAnexo, type FormaPagamento } from './lancamentos';
import { temRateio } from './rateio';
import { formatarReais, hojeEmSaoPaulo } from './regras';
import { sugerirCategoria } from './sugestao';
import { regraQueServe } from './regras-categoria';

export interface ItemLido {
  descricao: string;
  valorCentavos: number;
}
export interface LeituraCupom {
  valorTotalCentavos: number | null;
  data: string | null;
  estabelecimento: string | null;
  formaPagamento: 'cartao_credito' | 'cartao_debito' | 'pix' | 'dinheiro' | null;
  finalCartao: string | null;
  itens: ItemLido[];
}
/** A IA respondeu, mas a saída não serve: a chamada foi cobrada, então os tokens contam para o limite. */
export class ErroLeitorCupom extends Error {
  constructor(
    mensagem: string,
    public readonly tokens: number,
  ) {
    super(mensagem);
    this.name = 'ErroLeitorCupom';
  }
}
export type LeitorCupom = (foto: { bytes: Uint8Array; tipoMime: string }, modelo: string) => Promise<{ leitura: LeituraCupom; tokens: number }>;

function dataReal(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Confere a saída da IA: final do cartão com 4 dígitos, valores inteiros maiores que zero, data válida. */
export const esquemaLeituraCupom: z.ZodType<LeituraCupom> = z.object({
  valorTotalCentavos: z.number().int().positive().nullable(),
  data: z.string().refine(dataReal).nullable(),
  estabelecimento: z.string().trim().max(200).nullable(),
  formaPagamento: z.enum(['cartao_credito', 'cartao_debito', 'pix', 'dinheiro']).nullable(),
  finalCartao: z.string().regex(/^\d{4}$/).nullable(),
  itens: z.array(z.object({ descricao: z.string().trim().min(1).max(200), valorCentavos: z.number().int().positive() })),
});

const MSG_NAO_PENDENTE = 'Só dá para descartar um cupom que está para confirmar.';
const MSG_FALHA = 'Não foi possível ler a foto: preencha à mão.';
const MSG_SEM_VALOR = 'Não consegui ler o valor. Preencha à mão.';
const MSG_DESLIGADA = 'Leitura automática desligada: preencha à mão.';
const MSG_LIMITE = 'Limite de leituras do mês atingido: preencha à mão.';

/** Quem pode enviar foto de cupom: Financeiro ou Produção com edição. */
export function podeEnviarCupom(a: Acesso): boolean {
  return tem(a, 'financeiro', 'editar') || tem(a, 'producao', 'editar');
}

/** Primeiro instante do mês de `hoje` e do mês seguinte, no fuso de São Paulo (UTC-3, sem horário de verão). */
function limitesDoMes(hoje: string): { inicio: Date; fim: Date } {
  const [a, m] = hoje.split('-').map(Number) as [number, number];
  const prox = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  return { inicio: new Date(`${a}-${String(m).padStart(2, '0')}-01T00:00:00-03:00`), fim: new Date(`${prox}-01T00:00:00-03:00`) };
}

async function modeloELimite(db: Db): Promise<{ modelo: string; limite: number }> {
  const [modelo, limite] = await Promise.all([lerConfiguracao(db, 'cupom_modelo'), lerConfiguracao(db, 'cupom_limite_mensal')]);
  return { modelo: String(modelo), limite: Number(limite) };
}

/** Leituras feitas no mês e tokens gastos, contra o limite mensal. */
export async function usoDoMes(db: Db, a: Acesso, hoje: string = hojeEmSaoPaulo()): Promise<{ leituras: number; limite: number; tokens: number }> {
  exigir(a, 'financeiro', 'ver');
  return contarUso(db, hoje);
}

async function contarUso(db: Db, hoje: string) {
  const { inicio, fim } = limitesDoMes(hoje);
  const [r] = await db
    .select({ leituras: count(), tokens: sum(cupom.tokensUsados) })
    .from(cupom)
    .where(and(gte(cupom.lidoEm, inicio), lt(cupom.lidoEm, fim)));
  const { limite } = await modeloELimite(db);
  return { leituras: Number(r?.leituras ?? 0), limite, tokens: Number(r?.tokens ?? 0) };
}

/**
 * Grava a foto do cupom e, se der, manda para a IA ler. Nada entra no Financeiro daqui:
 * o cupom fica "Para confirmar" até alguém com `financeiro: editar` dar o ok.
 * Foto repetida (mesmo hash ou mesma chave offline) devolve o cupom que já existe, sem ler de novo.
 * Se a leitura falhar, não há segunda tentativa com outro modelo.
 */
export async function registrarCupom(
  db: Db,
  a: Acesso,
  d: {
    caminho: string;
    hashOriginal: string;
    chaveOffline: string;
    foto: { bytes: Uint8Array; tipoMime: string };
    leitor: LeitorCupom | null;
    hoje?: string;
  },
): Promise<{ cupomId: string; repetido: boolean; lido: boolean; aviso: string | null }> {
  if (!podeEnviarCupom(a)) throw new AcessoNegado();
  const existente = async () => {
    const [e] = await db
      .select({ id: cupom.id, lidoEm: cupom.lidoEm })
      .from(cupom)
      .where(sql`${cupom.hashOriginal} = ${d.hashOriginal} or ${cupom.chaveOffline} = ${d.chaveOffline}`);
    return e ? { cupomId: e.id, repetido: true, lido: e.lidoEm !== null, aviso: null } : null;
  };
  const jaTem = await existente();
  if (jaTem) return jaTem;

  const hoje = d.hoje ?? hojeEmSaoPaulo();
  const { modelo, limite } = await modeloELimite(db);
  let aviso: string | null = null;
  let leitura: LeituraCupom | null = null;
  let tokens = 0;
  let respondeu = false;
  let erroLeitura: string | null = null;

  if (!d.leitor) {
    aviso = MSG_DESLIGADA;
  } else if ((await contarUso(db, hoje)).leituras >= limite) {
    aviso = MSG_LIMITE;
  } else {
    try {
      const r = await d.leitor(d.foto, modelo);
      // A chamada voltou: foi cobrada, mesmo que a saída seja inválida.
      respondeu = true;
      tokens = Number.isFinite(r.tokens) ? Math.max(0, Math.trunc(r.tokens)) : 0;
      const v = esquemaLeituraCupom.safeParse(r.leitura);
      if (!v.success) {
        erroLeitura = MSG_FALHA;
      } else {
        leitura = v.data;
        if (leitura.valorTotalCentavos === null) erroLeitura = MSG_SEM_VALOR;
      }
    } catch (e) {
      erroLeitura = MSG_FALHA;
      // Resposta fora do esquema: a chamada foi cobrada. Qualquer outro erro não conta.
      if (e instanceof ErroLeitorCupom) {
        respondeu = true;
        tokens = Number.isFinite(e.tokens) ? Math.max(0, Math.trunc(e.tokens)) : 0;
      }
    }
  }

  const lido = respondeu;
  try {
    const id = await executarComo(db, a.usuarioId, async (tx) => {
      const [novo] = await tx
        .insert(cupom)
        .values({
          caminho: d.caminho,
          hashOriginal: d.hashOriginal,
          chaveOffline: d.chaveOffline,
          leitura: leitura ?? null,
          lidoEm: lido ? (d.hoje ? new Date(`${hoje}T12:00:00-03:00`) : new Date()) : null,
          modelo: lido ? modelo : null,
          tokensUsados: tokens,
          erroLeitura,
          enviadoPor: a.usuarioId,
        })
        .returning({ id: cupom.id });
      return novo!.id;
    });
    return { cupomId: id, repetido: false, lido, aviso };
  } catch (e) {
    // Dois envios da mesma foto ao mesmo tempo: o segundo devolve o que o primeiro gravou.
    const corrida = await existente();
    if (corrida) return corrida;
    throw e;
  }
}

export interface SugestaoCupom {
  cupomId: string;
  caminho: string;
  enviadoPorNome: string;
  criadoEm: string;
  situacao: LinhaCupom['situacao'];
  erroLeitura: string | null;
  /** Marcado depois de desfazer uma junção: só dá para lançar separado. */
  naoJuntar: boolean;
  valorTotalCentavos: number | null;
  data: string | null;
  estabelecimento: string | null;
  formaPagamento: FormaPagamento | null;
  cartaoId: string | null;
  contaId: string | null;
  caixaId: string | null;
  grupos: { categoriaId: string | null; descricao: string; valorCentavos: number }[];
  eventoSugeridoId: string | null;
}

type LinhaCupom = typeof cupom.$inferSelect;

function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

async function montarSugestao(db: Db, a: Acesso, l: LinhaCupom, enviadoPorNome: string): Promise<SugestaoCupom> {
  const parse = l.leitura ? esquemaLeituraCupom.safeParse(l.leitura) : null;
  const lei = parse?.success ? parse.data : null;
  const forma = lei?.formaPagamento ?? null;

  let cartaoId: string | null = null;
  let caixaId: string | null = null;
  if (lei?.finalCartao) {
    const achados = await db
      .select({ id: cartao.id, caixaId: cartao.caixaId })
      .from(cartao)
      .where(and(eq(cartao.ultimosDigitos, lei.finalCartao), eq(cartao.ativo, true)));
    if (achados.length === 1) {
      cartaoId = achados[0]!.id;
      caixaId = achados[0]!.caixaId;
    }
  }

  let contaId: string | null = null;
  if (forma === 'pix' || forma === 'cartao_debito') {
    const caixasPj = await caixasDoEscopo(db, 'pj');
    const contas = (await db.select({ id: conta.id, caixaId: conta.caixaId }).from(conta).where(eq(conta.ativo, true))).filter((c) =>
      caixasPj.includes(c.caixaId),
    );
    if (contas.length === 1) {
      contaId = contas[0]!.id;
      caixaId ??= contas[0]!.caixaId;
    }
  }

  const total = lei?.valorTotalCentavos ?? null;
  const grupos: SugestaoCupom['grupos'] = [];
  if (lei && total !== null) {
    const somaItens = lei.itens.reduce((t, i) => t + i.valorCentavos, 0);
    if (lei.itens.length === 0 || somaItens > total) {
      grupos.push({ categoriaId: null, descricao: lei.estabelecimento ?? 'Compra', valorCentavos: total });
      if (lei.itens.length > 0) {
        const s = await sugerirCategoria(db, a, lei.estabelecimento ?? lei.itens[0]!.descricao, 'despesa', 'pj');
        grupos[0]!.categoriaId = s?.categoriaId ?? null;
      } else if (lei.estabelecimento) {
        // Sem itens, só as regras do usuário ("Sempre usar esta categoria") escolhem pelo estabelecimento.
        const r = await regraQueServe(db, 'pj', lei.estabelecimento, 'despesa');
        grupos[0]!.categoriaId = r?.categoriaId ?? null;
      }
    } else {
      const porCategoria = new Map<string, { categoriaId: string | null; descricoes: string[]; valorCentavos: number }>();
      for (const item of lei.itens) {
        const s = await sugerirCategoria(db, a, item.descricao, 'despesa', 'pj');
        const chave = s?.categoriaId ?? '';
        const g = porCategoria.get(chave) ?? { categoriaId: s?.categoriaId ?? null, descricoes: [], valorCentavos: 0 };
        g.descricoes.push(item.descricao);
        g.valorCentavos += item.valorCentavos;
        porCategoria.set(chave, g);
      }
      for (const g of porCategoria.values()) {
        grupos.push({ categoriaId: g.categoriaId, descricao: g.descricoes.join(', ').slice(0, 200), valorCentavos: g.valorCentavos });
      }
      if (somaItens < total) grupos.push({ categoriaId: null, descricao: 'Outros itens', valorCentavos: total - somaItens });
    }
  }

  // Decisão 5: o show não cancelado a no máximo 2 dias da data do cupom; mais de um (ou nenhum) não sugere.
  let eventoSugeridoId: string | null = null;
  if (lei?.data) {
    const shows = await db
      .select({ id: evento.id })
      .from(evento)
      .where(
        and(
          isNull(evento.apagadoEm),
          ne(evento.status, 'cinza'),
          gte(evento.data, somarDias(lei.data, -2)),
          sql`${evento.data} <= ${somarDias(lei.data, 2)}`,
        ),
      );
    if (shows.length === 1) eventoSugeridoId = shows[0]!.id;
  }

  return {
    cupomId: l.id,
    caminho: l.caminho,
    enviadoPorNome,
    criadoEm: l.criadoEm.toISOString(),
    situacao: l.situacao,
    erroLeitura: l.erroLeitura,
    naoJuntar: l.naoJuntar,
    valorTotalCentavos: total,
    data: lei?.data ?? null,
    estabelecimento: lei?.estabelecimento ?? null,
    formaPagamento: forma,
    cartaoId,
    contaId,
    caixaId,
    grupos,
    eventoSugeridoId,
  };
}

/** Cupons esperando o ok, do mais antigo ao mais novo, já com a sugestão de preenchimento. */
export async function listarParaConfirmar(db: Db, a: Acesso): Promise<SugestaoCupom[]> {
  exigir(a, 'financeiro', 'editar');
  const linhas = await db
    .select({ c: cupom, nome: usuario.nome })
    .from(cupom)
    .innerJoin(usuario, eq(usuario.id, cupom.enviadoPor))
    .where(eq(cupom.situacao, 'para_confirmar'))
    .orderBy(cupom.criadoEm);
  const r: SugestaoCupom[] = [];
  for (const x of linhas) r.push(await montarSugestao(db, a, x.c, x.nome));
  return r;
}

/**
 * Aviso push de cupom lido, para quem confirma: "Cupom de R$ 287,40 lido. Confirmar?".
 * Só quem enviou o cupom (ou quem vê o Financeiro) monta o aviso. Sem leitura ou sem valor: null.
 */
export async function avisoDeCupomLido(db: Db, a: Acesso, cupomId: string): Promise<Aviso | null> {
  if (!podeEnviarCupom(a) && !tem(a, 'financeiro', 'ver')) throw new AcessoNegado();
  const [l] = await db.select().from(cupom).where(eq(cupom.id, cupomId));
  if (!l) throw new Error('Cupom não encontrado.');
  if (l.enviadoPor !== a.usuarioId && !tem(a, 'financeiro', 'ver')) throw new AcessoNegado();
  if (l.situacao !== 'para_confirmar' || !l.lidoEm || !l.leitura) return null;
  const lei = esquemaLeituraCupom.safeParse(l.leitura);
  if (!lei.success || lei.data.valorTotalCentavos === null) return null;
  return {
    chave: `cupom:${l.id}`,
    titulo: `Cupom de ${formatarReais(lei.data.valorTotalCentavos)} lido. Confirmar?`,
    corpo: lei.data.estabelecimento ?? 'Estabelecimento não identificado.',
    url: `/financeiro/cupons/${l.id}`,
  };
}

/** Quantos cupons esperam o ok (para a aba "Para confirmar"). */
export async function contarParaConfirmar(db: Db, a: Acesso): Promise<number> {
  exigir(a, 'financeiro', 'editar');
  const [r] = await db.select({ n: count() }).from(cupom).where(eq(cupom.situacao, 'para_confirmar'));
  return Number(r?.n ?? 0);
}

/** Caminho da foto no armazenamento, para abrir com link temporário. Quem vê o Financeiro vê a foto. */
export async function caminhoDoCupom(db: Db, a: Acesso, cupomId: string): Promise<string> {
  exigir(a, 'financeiro', 'ver');
  const [l] = await db.select({ caminho: cupom.caminho }).from(cupom).where(eq(cupom.id, cupomId));
  if (!l) throw new Error('Cupom não encontrado.');
  return l.caminho;
}

export async function sugestaoDoCupom(db: Db, a: Acesso, cupomId: string): Promise<SugestaoCupom> {
  exigir(a, 'financeiro', 'editar');
  const [x] = await db
    .select({ c: cupom, nome: usuario.nome })
    .from(cupom)
    .innerJoin(usuario, eq(usuario.id, cupom.enviadoPor))
    .where(eq(cupom.id, cupomId));
  if (!x) throw new Error('Cupom não encontrado.');
  return montarSugestao(db, a, x.c, x.nome);
}

/**
 * Descarta um cupom ainda não confirmado e libera o hash (e a chave offline) para a foto poder ser enviada de novo.
 * Devolve o caminho: quem chama apaga o arquivo.
 */
export async function descartarCupom(db: Db, a: Acesso, cupomId: string): Promise<{ caminho: string }> {
  exigir(a, 'financeiro', 'editar');
  const [l] = await db.select().from(cupom).where(eq(cupom.id, cupomId));
  if (!l) throw new Error('Cupom não encontrado.');
  if (l.situacao !== 'para_confirmar') throw new Error(MSG_NAO_PENDENTE);
  await executarComo(db, a.usuarioId, async (tx) => {
    const r = await tx
      .update(cupom)
      .set({ situacao: 'descartado', hashOriginal: null, chaveOffline: null })
      .where(and(eq(cupom.id, cupomId), eq(cupom.situacao, 'para_confirmar')))
      .returning({ id: cupom.id });
    if (!r.length) throw new Error(MSG_NAO_PENDENTE);
  });
  return { caminho: l.caminho };
}

export interface ConfirmacaoCupom {
  data: string;
  descricao: string;
  caixaId: string;
  formaPagamento: FormaPagamento;
  contaId: string | null;
  cartaoId: string | null;
  eventoId: string | null;
  centroCustoId: string | null;
  pagoPorPessoaId: string | null;
  grupos: { categoriaId: string; valorCentavos: number }[];
  /** lancamentoIds de um candidato; null = lançar separado. */
  juntarCom: string[] | null;
}

const MSG_NAO_PARA_CONFIRMAR = 'Este cupom não está para confirmar.';
const MSG_SOMA = 'A soma das categorias tem que fechar com o valor do lançamento.';
const MSG_NAO_JUNTAR = 'Este cupom foi marcado para não juntar: lance separado.';

function tipoDaFoto(caminho: string): string {
  const ext = caminho.toLowerCase().split('.').pop();
  return ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'heic' ? 'image/heic' : 'image/jpeg';
}

async function nomesDasCategorias(tx: Db, ids: string[]): Promise<Map<string, string>> {
  const linhas = await tx.select({ id: categoria.id, nome: categoria.nome }).from(categoria).where(inArray(categoria.id, ids));
  return new Map(linhas.map((l) => [l.id, l.nome]));
}

/** Um lançamento por grupo, ligados pelo cupom; a foto fica no primeiro. */
async function lancarSeparado(tx: Db, a: Acesso, cp: LinhaCupom, c: ConfirmacaoCupom, descricao: string): Promise<string[]> {
  const nomes = await nomesDasCategorias(tx, c.grupos.map((g) => g.categoriaId));
  const ids: string[] = [];
  for (const g of c.grupos) {
    const r = await criarLancamento(
      tx,
      a,
      {
        tipo: 'despesa',
        descricao: c.grupos.length > 1 ? `${descricao} · ${nomes.get(g.categoriaId) ?? ''}`.trim() : descricao,
        categoriaId: g.categoriaId,
        valorCentavos: g.valorCentavos,
        vencimento: c.data,
        // Cartão: compra com fatura. Pago por outra pessoa: previsto (a reembolsar). O resto: pago na data.
        dataCompra: c.cartaoId ? c.data : undefined,
        pago: !c.cartaoId && !c.pagoPorPessoaId,
        dataPagamento: c.data,
        caixaId: c.caixaId,
        contaId: c.contaId,
        cartaoId: c.cartaoId,
        formaPagamento: c.formaPagamento,
        eventoId: c.eventoId,
        centroCustoId: c.centroCustoId,
        pagoPorPessoaId: c.pagoPorPessoaId,
      },
      { cupomId: cp.id },
    );
    ids.push(...r.ids);
  }
  await anexarFoto(tx, a, cp, ids[0]!);
  return ids;
}

/** Anexa a foto do cupom ao lançamento (o cupom não guarda tamanho: fica 0; o tipo vem da extensão). */
function anexarFoto(tx: Db, a: Acesso, cp: LinhaCupom, lancamentoId: string): Promise<string> {
  return registrarAnexo(tx, a, {
    lancamentoId,
    caminho: cp.caminho,
    nomeArquivo: cp.caminho.split('/').pop() || cp.caminho,
    tipoMime: tipoDaFoto(cp.caminho),
    tamanhoBytes: 0,
  });
}

/**
 * Junta o cupom com o lançamento que já existe (vindo da fatura ou do banco) e o divide nas categorias,
 * mantendo o total: o existente fica com o primeiro grupo; os demais viram lançamentos novos com a mesma
 * conta, cartão, fatura, status e datas. Grava a junção com o estado anterior para desfazer.
 */
async function juntarComExistente(
  tx: Db,
  a: Acesso,
  cp: LinhaCupom,
  c: ConfirmacaoCupom,
  descricao: string,
  juntarCom: string[],
): Promise<{ lancamentoIds: string[]; juncaoId: string }> {
  const ls = await tx
    .select()
    .from(lancamento)
    .where(and(inArray(lancamento.id, juntarCom), vivo(lancamento), ne(lancamento.status, 'cancelado')))
    .orderBy(asc(lancamento.criadoEm), asc(lancamento.id))
    .for('update');
  if (ls.length !== juntarCom.length) throw new Error('Lançamento não encontrado.');
  if (ls.length > 1) throw new Error('Escolha um lançamento só para juntar com o cupom.');
  const l = ls[0]!;
  if (l.tipo !== 'despesa') throw new Error('O cupom só junta com uma despesa.');
  if (l.cupomId) throw new Error('Este lançamento já é de outro cupom.');
  if (l.valorCentavos == null) throw new Error('Este lançamento ainda não tem valor.');
  const soma = c.grupos.reduce((t, g) => t + g.valorCentavos, 0);
  if (soma !== l.valorCentavos) throw new Error(MSG_SOMA);
  if (await temRateio(tx, l.id)) throw new Error('Este lançamento está dividido entre shows ou centros de custo: desfaça a divisão antes de juntar.');

  const [cx] = await tx.select({ tipo: caixa.tipo }).from(caixa).where(eq(caixa.id, l.caixaId));
  for (const g of c.grupos) await conferirCategoria(tx, g.categoriaId, 'despesa', cx!.tipo);
  const trocaDestino = Boolean(c.eventoId || c.centroCustoId);
  if (trocaDestino) await conferirShowOuCentro(tx, c.eventoId, c.centroCustoId);
  const destino = trocaDestino
    ? { eventoId: c.eventoId, centroCustoId: c.centroCustoId }
    : { eventoId: l.eventoId, centroCustoId: l.centroCustoId };

  // Só os campos que a junção muda: o desfazer devolve estes e deixa as outras edições.
  const [g1, ...demais] = c.grupos as [ConfirmacaoCupom['grupos'][number], ...ConfirmacaoCupom['grupos']];
  const campos: Record<string, unknown> = {
    categoriaId: l.categoriaId,
    subcategoriaId: l.subcategoriaId,
    valorCentavos: l.valorCentavos,
    cupomId: l.cupomId,
  };
  if (trocaDestino) {
    campos.eventoId = l.eventoId;
    campos.centroCustoId = l.centroCustoId;
  }
  await tx
    .update(lancamento)
    .set({
      categoriaId: g1.categoriaId,
      subcategoriaId: g1.categoriaId === l.categoriaId ? l.subcategoriaId : null,
      valorCentavos: g1.valorCentavos,
      cupomId: cp.id,
      ...(trocaDestino ? destino : {}),
      atualizadoPor: a.usuarioId,
      atualizadoEm: new Date(),
    })
    .where(eq(lancamento.id, l.id));

  const nomes = await nomesDasCategorias(tx, demais.map((g) => g.categoriaId));
  const criados: string[] = [];
  for (const g of demais) {
    const [novo] = await tx
      .insert(lancamento)
      .values({
        tipo: 'despesa',
        tipoDespesa: l.tipoDespesa ?? 'eventual',
        categoriaId: g.categoriaId,
        descricao: `${descricao} · ${nomes.get(g.categoriaId) ?? ''}`.trim(),
        valorCentavos: g.valorCentavos,
        competencia: l.competencia,
        vencimento: l.vencimento,
        status: l.status,
        dataPagamento: l.dataPagamento,
        caixaId: l.caixaId,
        contaId: l.contaId,
        cartaoId: l.cartaoId,
        dataCompra: l.dataCompra,
        faturaId: l.faturaId,
        formaPagamento: l.formaPagamento,
        antesDoControle: l.antesDoControle,
        // Gasto de adiantamento e despesa paga por outra pessoa continuam sendo: o saldo, o gasto e o "A reembolsar" não mudam.
        adiantamentoId: l.adiantamentoId,
        pagoPorPessoaId: l.pagoPorPessoaId,
        ...destino,
        cupomId: cp.id,
        criadoPor: a.usuarioId,
      })
      .returning({ id: lancamento.id });
    criados.push(novo!.id);
  }

  const juncaoDoMovimentoId = await incluirNaJuncaoDoMovimento(tx, l.id, criados);
  const estado: EstadoAnterior = { lancamentos: [{ id: l.id, campos }], transacao: null, juncaoDoMovimentoId };
  const [j] = await tx
    .insert(juncao)
    .values({
      tipo: 'cupom',
      cupomId: cp.id,
      lancamentoIds: [l.id],
      criadosIds: criados,
      estadoAnterior: estado,
      automatica: false,
      criadoPor: a.usuarioId,
    })
    .returning({ id: juncao.id });
  return { lancamentoIds: [l.id, ...criados], juncaoId: j!.id };
}

/**
 * Dá o ok no cupom: lança separado (um lançamento por categoria) ou junta com um lançamento que já existe,
 * dividindo-o nas categorias. Tudo numa transação só; o cupom fica "confirmado".
 */
export async function confirmarCupom(
  db: Db,
  a: Acesso,
  cupomId: string,
  c: ConfirmacaoCupom,
): Promise<{ lancamentoIds: string[]; juncaoId: string | null }> {
  exigir(a, 'financeiro', 'editar');
  const descricao = c.descricao.trim();
  if (!descricao) throw new Error('Descreva o lançamento.');
  if (!c.grupos.length) throw new Error('Informe ao menos uma categoria.');
  if (c.grupos.some((g) => !Number.isInteger(g.valorCentavos) || g.valorCentavos <= 0)) {
    throw new Error('Informe um valor maior que zero em cada categoria.');
  }
  const juntarCom = c.juntarCom?.length ? [...new Set(c.juntarCom)] : null;
  if (juntarCom && c.pagoPorPessoaId) throw new Error('Ao juntar com um lançamento que já existe, não dá para marcar como pago por outra pessoa.');

  return executarComo(db, a.usuarioId, async (tx) => {
    // Trava o cupom: duas confirmações ao mesmo tempo não lançam duas vezes.
    const [cp] = await tx.select().from(cupom).where(eq(cupom.id, cupomId)).for('update');
    if (!cp) throw new Error('Cupom não encontrado.');
    if (cp.situacao !== 'para_confirmar') throw new Error(MSG_NAO_PARA_CONFIRMAR);
    if (juntarCom && cp.naoJuntar) throw new Error(MSG_NAO_JUNTAR);

    const r = juntarCom
      ? await juntarComExistente(tx, a, cp, c, descricao, juntarCom)
      : { lancamentoIds: await lancarSeparado(tx, a, cp, c, descricao), juncaoId: null };

    await tx
      .update(cupom)
      .set({ situacao: 'confirmado', confirmadoPor: a.usuarioId, confirmadoEm: new Date() })
      .where(eq(cupom.id, cupomId));
    return r;
  });
}
