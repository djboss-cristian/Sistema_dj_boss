import { and, asc, eq, exists, gte, ilike, inArray, isNotNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import {
  caixa,
  categoria,
  deslocamento,
  evento,
  eventoEquipe,
  eventoParcela,
  funcao,
  lancamento,
  lancamentoRateio,
  pessoa,
  subcategoria,
  usuario,
} from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigir, tem, type Acesso } from '@djboss/core';
import {
  acharCategoriaPadrao,
  CATEGORIA_AJUDA_DE_CUSTO,
  CATEGORIA_EQUIPE_DO_SHOW,
  criarLancamento,
  garantirSubcategoriaDaFuncao,
  hojeEmSaoPaulo,
  lerConfiguracao,
  mesDe,
  somarDias,
  validar,
} from '@djboss/financeiro';
import {
  alertasDoDia,
  cacheArtistico,
  COMISSAO_PADRAO_BP,
  comissaoDoShow,
  comissaoPorParcela,
  esperadoDoRepasse,
  fatiasDoShow,
  quartaDoRepasse,
  ERRO_AJUDA_NA_ULTIMA,
  rotuloEvento,
  type AlertaAgenda,
  type StatusEvento,
} from './regras';

export type Evento = typeof evento.$inferSelect;

export const TIPOS_DESLOCAMENTO = ['carro', 'van', 'aviao', 'onibus', 'outro'] as const;
export const NOMES_DESLOCAMENTO: Record<(typeof TIPOS_DESLOCAMENTO)[number], string> = {
  carro: 'Carro',
  van: 'Van',
  aviao: 'Avião',
  onibus: 'Ônibus',
  outro: 'Outro',
};

const JA_REPASSADO =
  'Este show já tem recebimento registrado. Cancele o recebimento antes de mudar cachê, ajuda de custo, comissão, data ou status.';

// ---------------------------------------------------------------------------
// Quem vê o quê
// ---------------------------------------------------------------------------

/** Administrador e quem tem Financeiro (ver) enxergam todos os shows, com cachê. */
export function veTodosOsShows(a: Acesso): boolean {
  return ehAdministrador(a) || tem(a, 'financeiro', 'ver');
}

/** Comissão, repasse e margem: só com Financeiro (ver). */
export function veFinanceiroDoShow(a: Acesso): boolean {
  return tem(a, 'financeiro', 'ver');
}

export function podeVerAgenda(a: Acesso): boolean {
  return veTodosOsShows(a) || tem(a, 'eventos', 'ver');
}

function exigirAgenda(a: Acesso) {
  if (!podeVerAgenda(a)) throw new AcessoNegado();
}

/** Demais pessoas: os shows que fecharam (vendedor) ou em que foram escaladas. */
export function filtroVisivel(a: Acesso): SQL | undefined {
  if (veTodosOsShows(a)) return undefined;
  return or(
    eq(evento.vendedorId, a.usuarioId),
    exists(
      sql`(select 1 from ${eventoEquipe} where ${eventoEquipe.eventoId} = ${evento.id} and ${eventoEquipe.usuarioId} = ${a.usuarioId})`,
    ),
  );
}

/** Cachê: quem vê todos e o vendedor do show. A produção não vê. */
const veCache = (a: Acesso, e: Pick<Evento, 'vendedorId'>) => veTodosOsShows(a) || e.vendedorId === a.usuarioId;

async function carregarVisivel(db: Db, a: Acesso, id: string): Promise<Evento> {
  const [e] = await db
    .select()
    .from(evento)
    .where(and(eq(evento.id, id), vivo(evento), filtroVisivel(a)));
  if (!e) throw new Error('Show não encontrado.');
  return e;
}

/** Editar exige Eventos (editar) e que o show esteja entre os que a pessoa vê. */
async function exigirEdicao(db: Db, a: Acesso, id: string): Promise<Evento> {
  exigir(a, 'eventos', 'editar');
  return carregarVisivel(db, a, id);
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

const vazioParaNulo = <T extends z.ZodType>(t: T) => t.nullish().or(z.literal('').transform(() => null));
const data = (mensagem: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, mensagem);
const hora = vazioParaNulo(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido. Use HH:MM.'));
const texto = vazioParaNulo(z.string().trim());

const campos = {
  nome: z.string().trim().min(1, 'Informe o nome do show.'),
  data: data('Informe a data do show.'),
  inicio: hora,
  fim: hora,
  cidade: z.string().trim().min(1, 'Informe a cidade.'),
  uf: vazioParaNulo(z.string().trim().length(2, 'UF com 2 letras.').transform((s) => s.toUpperCase())),
  local: texto,
  clienteId: vazioParaNulo(z.uuid()),
  contratante: texto,
  cacheCentavos: z.number().int().positive('Informe um cachê maior que zero.').nullish(),
  /** Ajuda de custo dentro do valor total (cacheCentavos). Sem valor: 0. */
  ajudaCustoCentavos: z
    .number('Ajuda de custo inválida.')
    .int('Ajuda de custo inválida.')
    .min(0, 'A ajuda de custo não pode ser negativa.')
    .optional(),
  /** Comissão do escritório em pontos-base (20% = 2000). Sem valor, fica a padrão. */
  comissaoBp: z
    .number('Comissão inválida.')
    .int('Comissão inválida.')
    .min(0, 'A comissão vai de 0% a 100%.')
    .max(10000, 'A comissão vai de 0% a 100%.')
    .optional(),
  status: z.enum(['verde', 'amarelo', 'cinza'], 'Escolha o status do show.'),
  prazoReserva: vazioParaNulo(data('Prazo da reserva inválido.')),
  vendedorId: vazioParaNulo(z.uuid()),
  artistaId: vazioParaNulo(z.uuid()),
  observacoes: texto,
  motivoCancelamento: texto,
};
export const esquemaEvento = z.object(campos);
export type NovoEvento = z.input<typeof esquemaEvento>;
const esquemaEdicao = z.object(campos).partial();
export type EdicaoEvento = z.input<typeof esquemaEdicao>;

/** As mesmas regras que o banco garante, com mensagens claras. */
function conferir(e: {
  status: StatusEvento;
  cacheCentavos?: number | null;
  ajudaCustoCentavos?: number | null;
  prazoReserva?: string | null;
  motivoCancelamento?: string | null;
}) {
  if (e.status === 'verde' && e.cacheCentavos == null) throw new Error('Show confirmado (verde) precisa do cachê.');
  const ajuda = e.ajudaCustoCentavos ?? 0;
  if (ajuda > 0 && e.cacheCentavos == null) throw new Error('Informe o valor total antes da ajuda de custo.');
  if (ajuda > 0 && ajuda >= e.cacheCentavos!) throw new Error('A ajuda de custo precisa ser menor que o valor total.');
  if (e.status === 'amarelo' && !e.prazoReserva) throw new Error('Reserva (amarelo) precisa do prazo.');
  if (e.status === 'cinza' && !e.motivoCancelamento?.trim()) throw new Error('Informe o motivo do cancelamento.');
}

// ---------------------------------------------------------------------------
// Ligação com o financeiro
// ---------------------------------------------------------------------------

/** Caixa PJ e categorias do cachê e da comissão (as categorias são criadas se faltarem). */
async function referenciasFinanceiras(tx: Db) {
  const [pj] = await tx
    .select()
    .from(caixa)
    .where(and(eq(caixa.tipo, 'operacional_pj'), eq(caixa.ativo, true)));
  if (!pj) throw new Error('Cadastre o caixa Operacional PJ no Financeiro antes de confirmar shows.');
  // Shows são sempre do caixa da empresa (PJ).
  const garantir = async (nome: string, tipo: 'receita' | 'despesa') => {
    await tx.insert(categoria).values({ nome, tipo, escopo: 'pj' }).onConflictDoNothing();
    const [c] = await tx
      .select()
      .from(categoria)
      .where(and(eq(categoria.nome, nome), eq(categoria.tipo, tipo), eq(categoria.escopo, 'pj')));
    return c!.id;
  };
  const shows = await garantir('Shows', 'receita');
  await tx.insert(subcategoria).values({ categoriaId: shows, nome: 'Cachê' }).onConflictDoNothing();
  const [subCache] = await tx
    .select()
    .from(subcategoria)
    .where(and(eq(subcategoria.categoriaId, shows), eq(subcategoria.nome, 'Cachê')));
  const comissao = await garantir('Comissão do escritório', 'despesa');
  // Ajuda de custo: Shows > Ajuda de custo (criada se faltar). Arquivada pelo dono: fica só em Shows.
  await tx.insert(subcategoria).values({ categoriaId: shows, nome: CATEGORIA_AJUDA_DE_CUSTO.subcategoria }).onConflictDoNothing();
  const ajuda = (await acharCategoriaPadrao(tx, CATEGORIA_AJUDA_DE_CUSTO)) ?? { categoriaId: shows, subcategoriaId: null };
  return { caixaId: pj.id, shows, subCache: subCache!.id, comissao, ajuda };
}

/** Comissão padrão da Configuração (CRM e vendas) para show novo sem comissão informada. */
async function comissaoPadrao(db: Db): Promise<number> {
  const v = await lerConfiguracao(db, 'comissao_padrao_bp');
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10000 ? v : COMISSAO_PADRAO_BP;
}

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Mantém o cachê artístico (receita), a ajuda de custo (receita) e a comissão (despesa) de acordo com o show.
 * A ajuda vai inteira na última parcela (ou no único recebimento, à vista); a comissão incide só sobre o artístico.
 * Verde com cachê: cria ou atualiza. Amarelo ou cinza: cancela com motivo.
 * Com parcelas, cada parcela tem o seu cachê e a sua comissão (proporcional), no recebimento
 * da quarta seguinte ao vencimento dela. O que já foi recebido não muda.
 * Parcela recebida antes do início do controle: cachê e comissão dela ficam pagos (no vencimento),
 * marcados `antesDoControle` (fora do saldo e do fluxo). Desmarcar volta o mesmo lançamento a previsto.
 * Roda dentro da transação de quem chama; a permissão é conferida lá.
 */
export async function sincronizarFinanceiro(tx: Db, ator: Acesso, e: Evento): Promise<void> {
  // Histórico importado (antes do corte): não gera cachê nem comissão.
  if (e.semFinanceiro) return;
  const atuais = await tx
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.eventoId, e.id), isNotNull(lancamento.origemEvento), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
  // Recebido de verdade (repasse ou baixa): trava. O recebido antes do controle pode ser refeito.
  const travado = (l: (typeof atuais)[number]) => l.status === 'pago' && !l.antesDoControle;

  if (e.status !== 'verde' || e.cacheCentavos == null) {
    if (atuais.some(travado)) throw new Error(JA_REPASSADO);
    const motivo =
      e.status === 'cinza' ? `Show cancelado: ${e.motivoCancelamento}` : 'O show voltou a ser reserva (amarelo).';
    for (const l of atuais) {
      await tx
        .update(lancamento)
        .set({ status: 'cancelado', motivoCancelamento: motivo, canceladoEm: new Date(), canceladoPor: ator.usuarioId })
        .where(eq(lancamento.id, l.id));
    }
    return;
  }

  const parcelas = await parcelasAtivas(tx, e.id);
  if (parcelas.length) {
    const soma = parcelas.reduce((s, p) => s + p.valorCentavos, 0);
    if (soma !== e.cacheCentavos) {
      throw new Error(
        `A soma das parcelas (${reais(soma)}) não bate com o cachê (${reais(e.cacheCentavos)}). Mude o cachê junto com as parcelas.`,
      );
    }
  }

  const ref = await referenciasFinanceiras(tx);
  const competencia = mesDe(e.data);
  const fatias = parcelas.length
    ? parcelas.map((p) => ({
        numero: p.numero as number | null,
        total: p.total as number | null,
        valor: p.valorCentavos,
        venc: p.vencimento,
        recebida: p.recebidaAntesDoControle,
      }))
    : [{ numero: null, total: null, valor: e.cacheCentavos, venc: e.data, recebida: false }];
  const partes = fatiasDoShow(
    fatias.map((f) => f.valor),
    e.ajudaCustoCentavos,
  );
  const artisticos = partes.map((p) => p.artistico);
  const comissoes = comissaoPorParcela(cacheArtistico(e.cacheCentavos, e.ajudaCustoCentavos), e.comissaoBp, artisticos);
  const desejados = fatias
    .flatMap((f, i) => {
      const sufixo = f.numero ? ` (parcela ${f.numero}/${f.total})` : '';
      const comum = { parcelaNumero: f.numero, parcelaTotal: f.total, vencimento: quartaDoRepasse(f.venc), recebida: f.recebida };
      return [
        {
          ...comum,
          origem: 'cache' as const,
          tipo: 'receita' as const,
          valor: artisticos[i]!,
          descricao: `Cachê${sufixo}: ${rotuloEvento(e)}`,
          categoriaId: ref.shows,
          subcategoriaId: ref.subCache as string | null,
        },
        {
          ...comum,
          origem: 'ajuda' as const,
          tipo: 'receita' as const,
          valor: partes[i]!.ajuda,
          descricao: `Ajuda de custo${sufixo}: ${rotuloEvento(e)}`,
          categoriaId: ref.ajuda.categoriaId,
          subcategoriaId: ref.ajuda.subcategoriaId as string | null,
        },
        {
          ...comum,
          origem: 'comissao' as const,
          tipo: 'despesa' as const,
          valor: comissoes[i]!,
          descricao: `Comissão do escritório${sufixo}: ${rotuloEvento(e)}`,
          categoriaId: ref.comissao,
          subcategoriaId: null,
        },
      ];
    })
    .filter((d) => d.valor > 0);

  // O que não está mais previsto (parcelas refeitas, à vista ↔ parcelado) é cancelado com motivo.
  const chave = (origem: string | null, numero: number | null) => `${origem}:${numero ?? 0}`;
  const chavesDesejadas = new Set(desejados.map((d) => chave(d.origem, d.parcelaNumero)));
  for (const l of atuais) {
    if (chavesDesejadas.has(chave(l.origemEvento, l.parcelaNumero))) continue;
    if (travado(l)) throw new Error(JA_REPASSADO);
    await tx
      .update(lancamento)
      .set({
        status: 'cancelado',
        motivoCancelamento:
          l.origemEvento === 'ajuda' ? 'Ajuda de custo do show refeita.' : 'Forma de pagamento do cachê refeita (parcelas).',
        canceladoEm: new Date(),
        canceladoPor: ator.usuarioId,
      })
      .where(eq(lancamento.id, l.id));
  }

  for (const d of desejados) {
    const { vencimento } = d;
    const l = atuais.find((x) => chave(x.origemEvento, x.parcelaNumero) === chave(d.origem, d.parcelaNumero));
    if (!l) {
      await tx.insert(lancamento).values({
        tipo: d.tipo,
        tipoDespesa: d.tipo === 'despesa' ? 'por_evento' : null,
        categoriaId: d.categoriaId,
        subcategoriaId: d.subcategoriaId,
        descricao: d.descricao,
        valorCentavos: d.valor,
        competencia,
        vencimento,
        status: d.recebida ? 'pago' : 'previsto',
        dataPagamento: d.recebida ? vencimento : null,
        antesDoControle: d.recebida,
        caixaId: ref.caixaId,
        formaPagamento: 'transferencia_bancaria',
        clienteId: d.tipo === 'receita' ? e.clienteId : null,
        eventoId: e.id,
        origemEvento: d.origem,
        parcelaNumero: d.parcelaNumero,
        parcelaTotal: d.parcelaTotal,
        criadoPor: ator.usuarioId,
      });
      continue;
    }
    const mudouValorOuData = l.valorCentavos !== d.valor || l.vencimento !== vencimento || l.competencia !== competencia;
    if (travado(l) && mudouValorOuData) throw new Error(JA_REPASSADO);
    // Marcar ou desmarcar a parcela recebida antes do controle muda o mesmo lançamento.
    const mudouRecebida = !travado(l) && d.recebida !== l.antesDoControle;
    const clienteId = d.tipo === 'receita' ? e.clienteId : null;
    if (mudouValorOuData || mudouRecebida || l.descricao !== d.descricao || l.clienteId !== clienteId || l.parcelaTotal !== d.parcelaTotal) {
      await tx
        .update(lancamento)
        .set({
          descricao: d.descricao,
          clienteId,
          parcelaTotal: d.parcelaTotal,
          ...(!travado(l) && {
            valorCentavos: d.valor,
            competencia,
            vencimento,
            status: d.recebida ? ('pago' as const) : ('previsto' as const),
            dataPagamento: d.recebida ? vencimento : null,
            antesDoControle: d.recebida,
          }),
          atualizadoPor: ator.usuarioId,
          atualizadoEm: new Date(),
        })
        .where(eq(lancamento.id, l.id));
    }
  }
}

// ---------------------------------------------------------------------------
// Criar, editar, cancelar
// ---------------------------------------------------------------------------

export async function criarEvento(db: Db, a: Acesso, dados: NovoEvento): Promise<string> {
  exigir(a, 'eventos', 'editar');
  const d = validar(esquemaEvento, dados);
  conferir(d);
  if (d.comissaoBp !== undefined && !veFinanceiroDoShow(a)) throw new AcessoNegado();
  // Quem não vê todos os shows fica como vendedor do show que cria (senão ele some da agenda dele).
  const vendedorId = veTodosOsShows(a) ? (d.vendedorId ?? null) : a.usuarioId;
  const comissaoBp = d.comissaoBp ?? (await comissaoPadrao(db));
  return executarComo(db, a.usuarioId, async (tx) => {
    const [e] = await tx
      .insert(evento)
      .values({
        ...d,
        comissaoBp,
        cacheCentavos: d.cacheCentavos ?? null,
        ajudaCustoCentavos: d.ajudaCustoCentavos ?? 0,
        prazoReserva: d.status === 'amarelo' ? d.prazoReserva : null,
        vendedorId,
        artistaId: d.artistaId ?? null,
        motivoCancelamento: d.status === 'cinza' ? d.motivoCancelamento : null,
        canceladoEm: d.status === 'cinza' ? new Date() : null,
        canceladoPor: d.status === 'cinza' ? a.usuarioId : null,
        criadoPor: a.usuarioId,
      })
      .returning();
    await sincronizarFinanceiro(tx, a, e!);
    return e!.id;
  });
}

export async function editarEvento(db: Db, a: Acesso, id: string, dados: EdicaoEvento): Promise<void> {
  const atual = await exigirEdicao(db, a, id);
  const d = validar(esquemaEdicao, dados);
  // Quem não vê o cachê não pode mudá-lo; quem não vê todos não troca o vendedor.
  if (!veCache(a, atual) && (d.cacheCentavos !== undefined || d.ajudaCustoCentavos !== undefined)) throw new AcessoNegado();
  if (d.comissaoBp !== undefined && !veFinanceiroDoShow(a)) throw new AcessoNegado();
  if (!veTodosOsShows(a)) delete d.vendedorId;
  await executarComo(db, a.usuarioId, (tx) => aplicarEdicao(tx, a, atual, d));
}

/** Grava a edição (já validada e autorizada) e acerta o financeiro, dentro da transação de quem chama. */
async function aplicarEdicao(tx: Db, a: Acesso, atual: Evento, d: z.output<typeof esquemaEdicao> & { systemOneId?: string | null }): Promise<void> {
  const status = d.status ?? atual.status;
  const novo = {
    ...atual,
    ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)),
    status,
  } as Evento;
  conferir(novo);
  const virouCinza = status === 'cinza' && atual.status !== 'cinza';
  const saiuDoCinza = status !== 'cinza';
  const [e] = await tx
      .update(evento)
      .set({
        systemOneId: novo.systemOneId,
        nome: novo.nome,
        data: novo.data,
        inicio: novo.inicio,
        fim: novo.fim,
        cidade: novo.cidade,
        uf: novo.uf,
        local: novo.local,
        clienteId: novo.clienteId,
        contratante: novo.contratante,
        cacheCentavos: novo.cacheCentavos,
        ajudaCustoCentavos: novo.ajudaCustoCentavos,
        comissaoBp: novo.comissaoBp,
        status,
        prazoReserva: status === 'amarelo' ? novo.prazoReserva : null,
        vendedorId: novo.vendedorId,
        artistaId: novo.artistaId,
        observacoes: novo.observacoes,
        motivoCancelamento: saiuDoCinza ? null : novo.motivoCancelamento,
        canceladoEm: saiuDoCinza ? null : virouCinza ? new Date() : atual.canceladoEm,
        canceladoPor: saiuDoCinza ? null : virouCinza ? a.usuarioId : atual.canceladoPor,
        atualizadoPor: a.usuarioId,
        atualizadoEm: new Date(),
      })
      .where(eq(evento.id, atual.id))
      .returning();
  await sincronizarFinanceiro(tx, a, e!);
}

/**
 * Show vindo do System One. Roda dentro da transação da importação; a permissão
 * (administrador) é conferida lá. Histórico anterior ao corte não gera financeiro.
 */
export async function inserirEventoImportado(
  tx: Db,
  ator: Acesso,
  dados: NovoEvento,
  extra: {
    systemOneId: string | null;
    semFinanceiro: boolean;
    /** Sinal já pago: vira a parcela 1, marcada como recebida antes do controle (vencimento em `hoje`). */
    sinal?: { valorCentavos: number; hoje: string };
  },
): Promise<string> {
  const d = validar(esquemaEvento, dados);
  conferir(d);
  const comissaoBp = d.comissaoBp ?? (await comissaoPadrao(tx));
  const [e] = await tx
    .insert(evento)
    .values({
      ...d,
      comissaoBp,
      cacheCentavos: d.cacheCentavos ?? null,
      ajudaCustoCentavos: d.ajudaCustoCentavos ?? 0,
      prazoReserva: d.status === 'amarelo' ? d.prazoReserva : null,
      motivoCancelamento: d.status === 'cinza' ? d.motivoCancelamento : null,
      canceladoEm: d.status === 'cinza' ? new Date() : null,
      canceladoPor: d.status === 'cinza' ? ator.usuarioId : null,
      origem: 'importacao',
      systemOneId: extra.systemOneId,
      semFinanceiro: extra.semFinanceiro,
      criadoPor: ator.usuarioId,
    })
    .returning();
  const { sinal } = extra;
  if (sinal && !extra.semFinanceiro && e!.status === 'verde' && e!.cacheCentavos != null) {
    if (sinal.valorCentavos <= 0 || sinal.valorCentavos >= e!.cacheCentavos) throw new Error('O sinal precisa ser menor que o cachê.');
    if (e!.cacheCentavos - sinal.valorCentavos <= e!.ajudaCustoCentavos) throw new Error(ERRO_AJUDA_NA_ULTIMA);
    const venc = sinal.hoje < e!.data ? sinal.hoje : e!.data;
    await gravarParcelas(tx, ator, e!, [
      { vencimento: venc, valorCentavos: sinal.valorCentavos },
      { vencimento: e!.data, valorCentavos: e!.cacheCentavos - sinal.valorCentavos },
    ]);
    await tx
      .update(eventoParcela)
      .set({ recebidaAntesDoControle: true })
      .where(and(eq(eventoParcela.eventoId, e!.id), eq(eventoParcela.ativo, true), eq(eventoParcela.numero, 1)));
  }
  await sincronizarFinanceiro(tx, ator, e!);
  return e!.id;
}

/** Atualiza um show pela importação (só os campos que mudaram), dentro da transação de quem chama. */
export async function atualizarEventoImportado(
  tx: Db,
  ator: Acesso,
  id: string,
  mudancas: EdicaoEvento & { systemOneId?: string | null },
): Promise<void> {
  const [atual] = await tx.select().from(evento).where(and(eq(evento.id, id), vivo(evento)));
  if (!atual) throw new Error('Show não encontrado.');
  const { systemOneId, ...resto } = mudancas;
  const d = validar(esquemaEdicao, resto);
  await aplicarEdicao(tx, ator, atual, { ...d, ...(systemOneId !== undefined && { systemOneId }) });
}

/** Cancelar = status cinza, sempre com motivo. Nada é apagado. */
export async function cancelarEvento(db: Db, a: Acesso, id: string, motivo: string): Promise<void> {
  if (!motivo?.trim()) throw new Error('Informe o motivo do cancelamento.');
  await editarEvento(db, a, id, { status: 'cinza', motivoCancelamento: motivo.trim() });
}

// ---------------------------------------------------------------------------
// Parcelas do cachê (venda a prazo)
// ---------------------------------------------------------------------------

/** Dias de reserva que o show duplicado ganha, contados a partir de hoje (São Paulo). */
const DIAS_DE_RESERVA_NA_COPIA = 7;

/**
 * Copia um show para uma nova data, pelo mesmo caminho de criarEvento (acesso, carteira do vendedor e auditoria).
 * Vem: nome, local, cidade, contratante, valor total e ajuda de custo (para quem vê o cachê), comissão (só com
 * Financeiro) e a equipe, sem despesas: o valor da equipe só vem com Financeiro (editar) e fica pendente.
 * O show novo é reserva (amarelo) com prazo em 7 dias (ou na nova data, se vier antes); data passada é recusada. Parcelas, ficha de produção, lançamentos, rateios,
 * deslocamentos, observações e o código do System One não são copiados.
 */
export async function duplicarEvento(db: Db, a: Acesso, id: string, novaData: string): Promise<string> {
  exigir(a, 'eventos', 'editar');
  const origem = await carregarVisivel(db, a, id);
  const dataNova = validar(z.object({ novaData: data('Informe a data do novo show.') }), { novaData: novaData?.trim() }).novaData;
  const hoje = hojeEmSaoPaulo();
  if (dataNova < hoje) throw new Error('A data do novo show já passou.');
  const comCache = veCache(a, origem);
  const copiaValores = tem(a, 'financeiro', 'editar');

  // Fora da equipe copiada: pessoa na lixeira e usuário desligado.
  const equipe = (
    await db
      .select({
        usuarioId: eventoEquipe.usuarioId,
        pessoaId: eventoEquipe.pessoaId,
        nome: eventoEquipe.nome,
        funcao: eventoEquipe.funcao,
        valorCentavos: eventoEquipe.valorCentavos,
        usuarioAtivo: usuario.ativo,
        pessoaApagadaEm: pessoa.apagadoEm,
      })
      .from(eventoEquipe)
      .leftJoin(usuario, eq(usuario.id, eventoEquipe.usuarioId))
      .leftJoin(pessoa, eq(pessoa.id, eventoEquipe.pessoaId))
      .where(eq(eventoEquipe.eventoId, id))
      .orderBy(asc(eventoEquipe.criadoEm), asc(eventoEquipe.id))
  ).filter((m) => (m.usuarioId ? m.usuarioAtivo === true : m.pessoaId ? m.pessoaApagadaEm == null : true));

  return executarComo(db, a.usuarioId, async (tx) => {
    const novoId = await criarEvento(tx, a, {
      nome: origem.nome,
      data: dataNova,
      inicio: origem.inicio,
      fim: origem.fim,
      cidade: origem.cidade,
      uf: origem.uf,
      local: origem.local,
      clienteId: comCache ? origem.clienteId : null,
      contratante: origem.contratante,
      ...(comCache && origem.cacheCentavos != null && { cacheCentavos: origem.cacheCentavos, ajudaCustoCentavos: origem.ajudaCustoCentavos }),
      ...(veFinanceiroDoShow(a) && { comissaoBp: origem.comissaoBp }),
      status: 'amarelo',
      prazoReserva: [somarDias(hoje, DIAS_DE_RESERVA_NA_COPIA), dataNova].sort()[0],
      vendedorId: origem.vendedorId,
    });
    if (equipe.length) {
      await tx.insert(eventoEquipe).values(
        equipe.map((m) => ({
          eventoId: novoId,
          usuarioId: m.usuarioId,
          pessoaId: m.pessoaId,
          nome: m.nome,
          funcao: m.funcao,
          valorCentavos: copiaValores ? m.valorCentavos : null,
        })),
      );
    }
    return novoId;
  });
}

export interface ParcelaDoShow {
  vencimento: string;
  valorCentavos: number;
}

export const esquemaParcelas = z
  .array(
    z.object({
      vencimento: data('Informe o vencimento de cada parcela.'),
      valorCentavos: z.number('Valor da parcela inválido.').int('Valor da parcela inválido.').positive('Cada parcela precisa de valor maior que zero.'),
    }),
  )
  .refine((l) => l.length === 0 || (l.length >= 2 && l.length <= 24), 'Parcelado vai de 2 a 24 parcelas.');

async function parcelasAtivas(tx: Db, eventoId: string) {
  return tx
    .select()
    .from(eventoParcela)
    .where(and(eq(eventoParcela.eventoId, eventoId), eq(eventoParcela.ativo, true)))
    .orderBy(asc(eventoParcela.numero));
}

/**
 * Grava as parcelas (ou volta para à vista, com a lista vazia) e refaz o financeiro do show.
 * As mesmas parcelas de novo não mudam nada; as trocadas ficam guardadas como inativas.
 */
async function gravarParcelas(tx: Db, ator: Acesso, e: Evento, lista: ParcelaDoShow[]): Promise<void> {
  const novas = [...lista].sort((x, y) => x.vencimento.localeCompare(y.vencimento));
  if (novas.length && e.cacheCentavos == null) throw new Error('Informe o cachê antes de dividir em parcelas.');
  if (novas.length) {
    const soma = novas.reduce((s, p) => s + p.valorCentavos, 0);
    if (soma !== e.cacheCentavos) {
      throw new Error(`A soma das parcelas (${reais(soma)}) precisa ser igual ao cachê (${reais(e.cacheCentavos!)}).`);
    }
    fatiasDoShow(
      novas.map((p) => p.valorCentavos),
      e.ajudaCustoCentavos,
    );
  }
  const atuais = await parcelasAtivas(tx, e.id);
  const iguais =
    atuais.length === novas.length &&
    atuais.every((p, i) => p.vencimento === novas[i]!.vencimento && p.valorCentavos === novas[i]!.valorCentavos && p.total === novas.length);
  if (!iguais) {
    // Parcela marcada como recebida antes do controle: igual ao que foi recebido de verdade,
    // ela só continua se ficar como está (mesmo número, vencimento e valor), com a marca dela.
    for (const p of atuais.filter((x) => x.recebidaAntesDoControle)) {
      const nova = novas[p.numero - 1];
      if (!nova || nova.vencimento !== p.vencimento || nova.valorCentavos !== p.valorCentavos) {
        throw new Error('Desmarque a parcela recebida antes do controle para mudar as parcelas.');
      }
    }
    const marcadas = new Set(atuais.filter((x) => x.recebidaAntesDoControle).map((x) => x.numero));
    if (atuais.length) {
      await tx.update(eventoParcela).set({ ativo: false }).where(and(eq(eventoParcela.eventoId, e.id), eq(eventoParcela.ativo, true)));
    }
    if (novas.length) {
      await tx.insert(eventoParcela).values(
        novas.map((p, i) => ({
          eventoId: e.id,
          numero: i + 1,
          total: novas.length,
          vencimento: p.vencimento,
          valorCentavos: p.valorCentavos,
          recebidaAntesDoControle: marcadas.has(i + 1),
          criadoPor: ator.usuarioId,
        })),
      );
    }
  }
  await sincronizarFinanceiro(tx, ator, e);
}

/** Define as parcelas do cachê de um show. Só quem edita o Financeiro. */
export async function definirParcelas(db: Db, a: Acesso, eventoId: string, parcelas: ParcelaDoShow[]): Promise<void> {
  exigir(a, 'financeiro', 'editar');
  const lista = validar(esquemaParcelas, parcelas);
  const e = await carregarVisivel(db, a, eventoId);
  await executarComo(db, a.usuarioId, (tx) => gravarParcelas(tx, a, e, lista));
}

/** Parcelas ativas do show (vazio = à vista). Quem não vê o cachê não vê as parcelas. */
export async function listarParcelas(
  db: Db,
  a: Acesso,
  eventoId: string,
): Promise<{ numero: number; total: number; vencimento: string; valorCentavos: number }[]> {
  const e = await carregarVisivel(db, a, eventoId);
  if (!veCache(a, e)) return [];
  return (await parcelasAtivas(db, eventoId)).map(({ numero, total, vencimento, valorCentavos }) => ({ numero, total, vencimento, valorCentavos }));
}

/**
 * Show nascido de uma venda do CRM (origem 'crm', confirmado), com as parcelas do cachê.
 * Roda dentro da transação de quem chama; a permissão (CRM editar e carteira) é conferida lá.
 */
export async function inserirEventoDeVenda(
  tx: Db,
  ator: Acesso,
  dados: NovoEvento & { vendedorId: string },
  parcelas: ParcelaDoShow[],
): Promise<string> {
  const d = validar(esquemaEvento, { ...dados, status: 'verde' });
  const lista = validar(esquemaParcelas, parcelas);
  conferir(d);
  const comissaoBp = d.comissaoBp ?? (await comissaoPadrao(tx));
  const [e] = await tx
    .insert(evento)
    .values({
      ...d,
      comissaoBp,
      status: 'verde',
      cacheCentavos: d.cacheCentavos ?? null,
      ajudaCustoCentavos: d.ajudaCustoCentavos ?? 0,
      prazoReserva: null,
      motivoCancelamento: null,
      origem: 'crm',
      criadoPor: ator.usuarioId,
    })
    .returning();
  await gravarParcelas(tx, ator, e!, lista);
  return e!.id;
}

// ---------------------------------------------------------------------------
// Equipe e deslocamentos
// ---------------------------------------------------------------------------

const esquemaEquipe = z.object({
  usuarioId: vazioParaNulo(z.uuid()),
  pessoaId: vazioParaNulo(z.uuid()),
  nome: texto,
  /** Vazio: a função da ficha da pessoa cadastrada. */
  funcao: texto,
  /** Valor combinado com a pessoa. Vira despesa prevista do show para quem edita o Financeiro. */
  valorCentavos: z.number('Valor inválido.').int('Valor inválido.').positive('Informe um valor maior que zero.').nullish(),
});

export const JA_NA_EQUIPE = 'Essa pessoa já está na equipe deste show.';
export const JA_PAGO_EQUIPE = 'Essa pessoa já foi paga. Cancele o pagamento antes.';
const MOTIVO_SAIU_DA_EQUIPE = 'Pessoa removida da equipe do show.';

/** Nome exibido: usuário do sistema, pessoa cadastrada (mesmo na lixeira) ou o nome livre. */
const nomeDaEquipe = (r: { nomeUsuario: string | null; nomeArtistico: string | null; nomeCompleto: string | null; nomeLivre: string | null }) =>
  r.nomeUsuario ?? r.nomeArtistico ?? r.nomeCompleto ?? r.nomeLivre ?? 'Pessoa removida';

async function linhasDaEquipe(db: Db, eventoId: string) {
  return db
    .select({
      id: eventoEquipe.id,
      usuarioId: eventoEquipe.usuarioId,
      pessoaId: eventoEquipe.pessoaId,
      nomeLivre: eventoEquipe.nome,
      nomeUsuario: usuario.nome,
      nomeArtistico: pessoa.nomeArtistico,
      nomeCompleto: pessoa.nomeCompleto,
      funcao: eventoEquipe.funcao,
      valorCentavos: eventoEquipe.valorCentavos,
      lancamentoId: eventoEquipe.lancamentoId,
      statusLancamento: lancamento.status,
      valorLancamento: lancamento.valorCentavos,
      lancamentoApagadoEm: lancamento.apagadoEm,
      valorPadraoFuncao: funcao.valorPadraoCentavos,
    })
    .from(eventoEquipe)
    .leftJoin(usuario, eq(usuario.id, eventoEquipe.usuarioId))
    .leftJoin(pessoa, eq(pessoa.id, eventoEquipe.pessoaId))
    .leftJoin(lancamento, eq(lancamento.id, eventoEquipe.lancamentoId))
    .leftJoin(funcao, sql`lower(${funcao.nome}) = lower(${eventoEquipe.funcao})`)
    .where(eq(eventoEquipe.eventoId, eventoId))
    .orderBy(asc(eventoEquipe.criadoEm), asc(eventoEquipe.id));
}

/**
 * Lança a despesa prevista da equipe pelo caminho normal do financeiro (lixeira, rateio e auditoria valem):
 * caixa PJ, show ligado, pix, vencimento na data do show. Categoria "Equipe"; a subcategoria é a função
 * cadastrada (criada se faltar) ou "Equipe do show". Roda na transação de quem chama; quem chama confere o Financeiro.
 */
async function lancarDespesaDaEquipe(
  tx: Db,
  a: Acesso,
  e: Evento,
  linha: { id: string; nome: string; funcao: string; pessoaId: string | null; usuarioId: string | null },
  valorCentavos: number,
): Promise<string> {
  const [cadastrada] = await tx
    .select({ nome: funcao.nome })
    .from(funcao)
    .where(sql`lower(${funcao.nome}) = lower(${linha.funcao})`);
  const subcategoriaId =
    (cadastrada && (await garantirSubcategoriaDaFuncao(tx, a, cadastrada.nome))) ||
    (await garantirSubcategoriaDaFuncao(tx, a, CATEGORIA_EQUIPE_DO_SHOW.subcategoria));
  if (!subcategoriaId) throw new Error('A categoria Equipe está desativada no Financeiro. Reative-a para lançar o valor.');
  const [sub] = await tx.select({ categoriaId: subcategoria.categoriaId }).from(subcategoria).where(eq(subcategoria.id, subcategoriaId));
  const [pj] = await tx
    .select({ id: caixa.id })
    .from(caixa)
    .where(and(eq(caixa.tipo, 'operacional_pj'), eq(caixa.ativo, true)));
  if (!pj) throw new Error('Cadastre o caixa Operacional PJ no Financeiro antes de lançar o valor da equipe.');
  // Pix da ficha: a pessoa cadastrada ou a ficha ligada ao usuário do sistema. A chave não é copiada
  // (costuma ser CPF, telefone ou e-mail, e as observações vão para a auditoria): só o aviso de onde ver.
  const ficha = linha.pessoaId ? eq(pessoa.id, linha.pessoaId) : linha.usuarioId ? eq(pessoa.usuarioId, linha.usuarioId) : undefined;
  const [p] = ficha ? await tx.select({ pix: pessoa.pix }).from(pessoa).where(ficha) : [];
  const { ids } = await criarLancamento(tx, a, {
    tipo: 'despesa',
    tipoDespesa: 'por_evento',
    descricao: `Equipe: ${linha.nome} (${linha.funcao})`,
    categoriaId: sub!.categoriaId,
    subcategoriaId,
    valorCentavos,
    vencimento: e.data,
    caixaId: pj.id,
    formaPagamento: 'pix',
    eventoId: e.id,
    ...(p?.pix ? { observacoes: `Pix: ver cadastro de ${linha.nome}` } : {}),
  });
  await tx.update(eventoEquipe).set({ valorCentavos, lancamentoId: ids[0]! }).where(eq(eventoEquipe.id, linha.id));
  return ids[0]!;
}

/**
 * Escala alguém no show: usuário do sistema, pessoa cadastrada ou nome livre (um dos três).
 * Com valor e Financeiro (editar), cria a despesa prevista ligada. Sem Financeiro, grava só a equipe:
 * o valor fica pendente para o administrador lançar.
 */
export async function adicionarEquipe(db: Db, a: Acesso, eventoId: string, dados: z.input<typeof esquemaEquipe>): Promise<string> {
  const e = await exigirEdicao(db, a, eventoId);
  const d = validar(esquemaEquipe, dados);
  if ([d.usuarioId, d.pessoaId, d.nome].filter(Boolean).length !== 1) {
    throw new Error('Escolha uma pessoa do sistema, uma pessoa cadastrada ou digite um nome (um dos três).');
  }
  let nome = d.nome ?? '';
  let usuarioId = d.usuarioId ?? null;
  let pessoaId = d.pessoaId ?? null;
  let nomeFuncao = d.funcao ?? '';
  if (pessoaId) {
    const [p] = await db
      .select({ p: pessoa, funcao: funcao.nome })
      .from(pessoa)
      .leftJoin(funcao, eq(funcao.id, pessoa.funcaoId))
      .where(and(eq(pessoa.id, pessoaId), vivo(pessoa)));
    if (!p) throw new Error('Pessoa não encontrada.');
    nome = p.p.nomeArtistico ?? p.p.nomeCompleto;
    if (!nomeFuncao) nomeFuncao = p.funcao ?? '';
    // Com acesso ao sistema, entra como usuário: assim vê o show na agenda e não entra duas vezes.
    if (p.p.usuarioId) {
      usuarioId = p.p.usuarioId;
      pessoaId = null;
    }
  }
  if (!nomeFuncao) throw new Error('Informe a função.');
  if (usuarioId) {
    const [u] = await db.select().from(usuario).where(and(eq(usuario.id, usuarioId), eq(usuario.ativo, true)));
    if (!u) throw new Error('Pessoa não encontrada ou desligada.');
    if (!d.pessoaId) nome = u.nome;
  }
  const [ja] = await db
    .select({ id: eventoEquipe.id })
    .from(eventoEquipe)
    .where(
      and(
        eq(eventoEquipe.eventoId, eventoId),
        usuarioId ? eq(eventoEquipe.usuarioId, usuarioId) : pessoaId ? eq(eventoEquipe.pessoaId, pessoaId) : sql`false`,
      ),
    );
  if (ja) throw new Error(JA_NA_EQUIPE);
  const valor = d.valorCentavos ?? null;
  return executarComo(db, a.usuarioId, async (tx) => {
    const [l] = await tx
      .insert(eventoEquipe)
      .values({
        eventoId,
        usuarioId,
        pessoaId,
        nome: usuarioId || pessoaId ? null : d.nome,
        funcao: nomeFuncao,
        valorCentavos: valor,
      })
      .returning({ id: eventoEquipe.id });
    if (valor != null && tem(a, 'financeiro', 'editar')) {
      await lancarDespesaDaEquipe(tx, a, e, { id: l!.id, nome, funcao: nomeFuncao, pessoaId, usuarioId }, valor);
    }
    return l!.id;
  });
}

/** Lança a despesa de quem está na equipe sem despesa (valor pendente, cancelada ou apagada). Só quem edita o Financeiro. */
export async function lancarValorDaEquipe(db: Db, a: Acesso, equipeId: string, valorCentavos?: number | null): Promise<string> {
  exigir(a, 'financeiro', 'editar');
  const [r] = (await db.select({ eventoId: eventoEquipe.eventoId }).from(eventoEquipe).where(eq(eventoEquipe.id, equipeId)));
  if (!r) throw new Error('Pessoa da equipe não encontrada.');
  const e = await carregarVisivel(db, a, r.eventoId);
  const linha = (await linhasDaEquipe(db, r.eventoId)).find((x) => x.id === equipeId)!;
  // Restaurar a antiga depois contaria a despesa duas vezes.
  if (linha.lancamentoId && linha.lancamentoApagadoEm) throw new Error('Restaure a despesa na lixeira antes.');
  if (linha.lancamentoId && linha.statusLancamento !== 'cancelado') {
    throw new Error('Essa pessoa já tem a despesa lançada. Mude o valor no Financeiro.');
  }
  const valor = valorCentavos ?? linha.valorCentavos;
  if (valor == null || !Number.isInteger(valor) || valor <= 0) throw new Error('Informe um valor maior que zero.');
  return executarComo(db, a.usuarioId, (tx) =>
    lancarDespesaDaEquipe(tx, a, e, { id: equipeId, nome: nomeDaEquipe(linha), funcao: linha.funcao, pessoaId: linha.pessoaId, usuarioId: linha.usuarioId }, valor),
  );
}

/**
 * Tira alguém da equipe. A despesa ainda prevista é cancelada (mesmo por quem não tem Financeiro: ela só
 * existia por causa da equipe). Já paga: recusa, para o pagamento não ficar solto.
 */
export async function removerEquipe(db: Db, a: Acesso, equipeId: string): Promise<void> {
  const [l] = await db.select().from(eventoEquipe).where(eq(eventoEquipe.id, equipeId));
  if (!l) throw new Error('Pessoa da equipe não encontrada.');
  await exigirEdicao(db, a, l.eventoId);
  await executarComo(db, a.usuarioId, async (tx) => {
    if (l.lancamentoId) {
      const [d] = await tx
        .select()
        .from(lancamento)
        .where(and(eq(lancamento.id, l.lancamentoId), vivo(lancamento)));
      if (d?.status === 'pago') throw new Error(JA_PAGO_EQUIPE);
      if (d?.status === 'previsto') {
        const cancelar = { status: 'cancelado' as const, motivoCancelamento: MOTIVO_SAIU_DA_EQUIPE, canceladoEm: new Date(), canceladoPor: a.usuarioId };
        await tx.update(lancamento).set(cancelar).where(eq(lancamento.id, d.id));
        // Os ajustes (juros, multa...) da despesa cancelada também saem, como no Financeiro.
        await tx
          .update(lancamento)
          .set(cancelar)
          .where(and(eq(lancamento.ajusteDeId, d.id), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
      }
    }
    await tx.delete(eventoEquipe).where(eq(eventoEquipe.id, equipeId));
  });
}

export interface MembroDaEquipe {
  /** Linha da equipe; null nas despesas lançadas direto no financeiro. */
  id: string | null;
  /** equipe: escalada no show; financeiro: despesa de Equipe do show sem ninguém da equipe ligado. */
  origem: 'equipe' | 'financeiro';
  usuarioId: string | null;
  pessoaId: string | null;
  nome: string;
  funcao: string;
  /** Só para quem vê o Financeiro do show. No rateio, a parte deste show. */
  valorCentavos: number | null;
  /** Previsto, pago, cancelado (da despesa) ou pendente (valor sem despesa). Só para quem vê o Financeiro. */
  status: 'previsto' | 'pago' | 'cancelado' | 'pendente' | null;
  lancamentoId: string | null;
  /** Para lançar o pendente: o valor guardado ou o padrão da função. Só para quem lança no Financeiro. */
  valorSugeridoCentavos: number | null;
}

/**
 * Equipe do show: quem está escalado e, para quem vê o Financeiro, as despesas da categoria Equipe
 * (Equipe do show e as subcategorias das funções) deste show sem equipe ligada, com a parte dele nas divididas.
 * Fora: lixeira e canceladas.
 */
export async function equipeDoShow(db: Db, a: Acesso, eventoId: string): Promise<MembroDaEquipe[]> {
  exigirAgenda(a);
  await carregarVisivel(db, a, eventoId);
  const verValores = veFinanceiroDoShow(a);
  const lanca = tem(a, 'financeiro', 'editar');
  const linhas = (await linhasDaEquipe(db, eventoId)).map((r): MembroDaEquipe => {
    const despesaViva = r.lancamentoId != null && r.lancamentoApagadoEm == null && r.statusLancamento != null;
    return {
      id: r.id,
      origem: 'equipe',
      usuarioId: r.usuarioId,
      pessoaId: r.pessoaId,
      nome: nomeDaEquipe(r),
      funcao: r.funcao,
      valorCentavos: verValores ? ((despesaViva ? r.valorLancamento : null) ?? r.valorCentavos) : null,
      // Sem despesa viva: pendente (com valor guardado, ou para quem lança no Financeiro mesmo sem valor).
      status: !verValores ? null : despesaViva ? r.statusLancamento : r.valorCentavos != null || lanca ? 'pendente' : null,
      lancamentoId: verValores ? r.lancamentoId : null,
      valorSugeridoCentavos: lanca ? (r.valorCentavos ?? r.valorPadraoFuncao) : null,
    };
  });
  if (!verValores) return linhas;

  const ref = CATEGORIA_EQUIPE_DO_SHOW;
  const daEquipe = and(
    eq(categoria.nome, ref.categoria),
    eq(categoria.tipo, ref.tipo),
    eq(categoria.escopo, ref.escopo),
    eq(lancamento.tipo, 'despesa'),
    sql`${lancamento.origemEvento} is null`,
    ne(lancamento.status, 'cancelado'),
    vivo(lancamento),
    sql`not exists (select 1 from ${eventoEquipe} where ${eventoEquipe.lancamentoId} = ${lancamento.id})`,
  );
  const campos = {
    lancamentoId: lancamento.id,
    descricao: lancamento.descricao,
    subcategoria: subcategoria.nome,
    status: lancamento.status,
  };
  const diretos = await db
    .select({ ...campos, valorCentavos: lancamento.valorCentavos })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .leftJoin(subcategoria, eq(subcategoria.id, lancamento.subcategoriaId))
    .where(
      and(
        eq(lancamento.eventoId, eventoId),
        daEquipe,
        sql`not exists (select 1 from ${lancamentoRateio} where ${lancamentoRateio.lancamentoId} = ${lancamento.id})`,
      ),
    )
    .orderBy(asc(lancamento.vencimento), asc(lancamento.criadoEm));
  // Despesa dividida entre shows (Task 17): entra a parte deste show, como em gastosDoShow.
  const partes = await db
    .select({ ...campos, valorCentavos: lancamentoRateio.valorCentavos })
    .from(lancamentoRateio)
    .innerJoin(lancamento, eq(lancamento.id, lancamentoRateio.lancamentoId))
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .leftJoin(subcategoria, eq(subcategoria.id, lancamento.subcategoriaId))
    .where(and(eq(lancamentoRateio.eventoId, eventoId), daEquipe))
    .orderBy(asc(lancamento.vencimento), asc(lancamento.criadoEm));
  const doFinanceiro = [...diretos, ...partes].map(
    (l): MembroDaEquipe => ({
      id: null,
      origem: 'financeiro',
      usuarioId: null,
      pessoaId: null,
      nome: l.descricao,
      funcao: l.subcategoria ?? ref.categoria,
      valorCentavos: l.valorCentavos,
      status: l.status,
      lancamentoId: l.lancamentoId,
      valorSugeridoCentavos: null,
    }),
  );
  return [...linhas, ...doFinanceiro];
}

/** Opções do formulário da equipe: pessoas cadastradas (vivas) e funções, com o valor padrão para quem lança no Financeiro. */
export async function opcoesDaEquipe(
  db: Db,
  a: Acesso,
): Promise<{
  pessoas: { id: string; nome: string; funcao: string | null }[];
  funcoes: { nome: string; valorPadraoCentavos: number | null }[];
}> {
  exigir(a, 'eventos', 'editar');
  const verValor = tem(a, 'financeiro', 'editar');
  const pessoas = await db
    .select({ id: pessoa.id, nomeCompleto: pessoa.nomeCompleto, nomeArtistico: pessoa.nomeArtistico, funcao: funcao.nome })
    .from(pessoa)
    .leftJoin(funcao, eq(funcao.id, pessoa.funcaoId))
    // Quem tem login aparece como usuário do sistema (uma vez só).
    .where(and(vivo(pessoa), sql`${pessoa.usuarioId} is null`))
    .orderBy(asc(pessoa.nomeCompleto));
  const funcoes = await db
    .select({ nome: funcao.nome, valorPadraoCentavos: funcao.valorPadraoCentavos })
    .from(funcao)
    .where(eq(funcao.arquivado, false))
    .orderBy(asc(funcao.nome));
  return {
    pessoas: pessoas.map((p) => ({ id: p.id, nome: p.nomeArtistico ?? p.nomeCompleto, funcao: p.funcao })),
    funcoes: funcoes.map((f) => ({ nome: f.nome, valorPadraoCentavos: verValor ? f.valorPadraoCentavos : null })),
  };
}

const horarioCompleto = (mensagem: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/, mensagem)
    .transform((s) => `${s.slice(0, 10)} ${s.slice(11, 16)}:00`);

const esquemaDeslocamento = z.object({
  tipo: z.enum(TIPOS_DESLOCAMENTO, 'Escolha o tipo de deslocamento.'),
  origem: z.string().trim().min(1, 'Informe a origem.'),
  destino: z.string().trim().min(1, 'Informe o destino.'),
  saida: horarioCompleto('Informe dia e hora da saída.'),
  chegada: horarioCompleto('Informe dia e hora da chegada.'),
});

export async function adicionarDeslocamento(
  db: Db,
  a: Acesso,
  eventoId: string,
  dados: z.input<typeof esquemaDeslocamento>,
): Promise<string> {
  await exigirEdicao(db, a, eventoId);
  const d = validar(esquemaDeslocamento, dados);
  if (d.chegada <= d.saida) throw new Error('A chegada precisa ser depois da saída.');
  return executarComo(db, a.usuarioId, async (tx) => {
    const [l] = await tx.insert(deslocamento).values({ eventoId, ...d }).returning({ id: deslocamento.id });
    return l!.id;
  });
}

export async function removerDeslocamento(db: Db, a: Acesso, deslocamentoId: string): Promise<void> {
  const [l] = await db.select().from(deslocamento).where(eq(deslocamento.id, deslocamentoId));
  if (!l) throw new Error('Deslocamento não encontrado.');
  await exigirEdicao(db, a, l.eventoId);
  await executarComo(db, a.usuarioId, (tx) => tx.delete(deslocamento).where(eq(deslocamento.id, deslocamentoId)));
}

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

export interface FiltrosAgenda {
  de: string;
  ate: string;
  status?: StatusEvento;
  /** Parte do nome da cidade. */
  cidade?: string;
  /** Pessoa da equipe (usuário do sistema). */
  pessoaId?: string;
}

export interface EventoNaAgenda {
  id: string;
  nome: string;
  rotulo: string;
  data: string;
  inicio: string | null;
  fim: string | null;
  cidade: string;
  uf: string | null;
  local: string | null;
  contratante: string | null;
  status: StatusEvento;
  prazoReserva: string | null;
  vendedorId: string | null;
  /** Nulo para quem não pode ver o cachê. */
  cacheCentavos: number | null;
  /** Dois ou mais shows (não cancelados) no mesmo dia. Não é alerta. */
  dobra: boolean;
  alertas: AlertaAgenda[];
}

export async function listarEventos(db: Db, a: Acesso, f: FiltrosAgenda): Promise<EventoNaAgenda[]> {
  exigirAgenda(a);
  const condicoes: (SQL | undefined)[] = [gte(evento.data, f.de), lte(evento.data, f.ate), vivo(evento), filtroVisivel(a)];
  if (f.status) condicoes.push(eq(evento.status, f.status));
  if (f.cidade?.trim()) condicoes.push(ilike(evento.cidade, `%${f.cidade.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`));
  if (f.pessoaId) {
    condicoes.push(
      exists(
        sql`(select 1 from ${eventoEquipe} where ${eventoEquipe.eventoId} = ${evento.id} and ${eventoEquipe.usuarioId} = ${f.pessoaId})`,
      ),
    );
  }
  const linhas = await db
    .select()
    .from(evento)
    .where(and(...condicoes))
    .orderBy(asc(evento.data), sql`${evento.inicio} asc`.append(sql.raw(' nulls last')), asc(evento.nome));

  const ativos = linhas.filter((e) => e.status !== 'cinza');
  const desl = ativos.length
    ? await db
        .select()
        .from(deslocamento)
        .where(inArray(deslocamento.eventoId, ativos.map((e) => e.id)))
    : [];
  const porDia = new Map<string, Evento[]>();
  for (const e of ativos) porDia.set(e.data, [...(porDia.get(e.data) ?? []), e]);
  const alertasPorEvento = new Map<string, AlertaAgenda[]>();
  for (const doDia of porDia.values()) {
    if (doDia.length === 0) continue;
    const alertas = alertasDoDia(
      doDia.map((e) => ({
        id: e.id,
        data: e.data,
        inicio: e.inicio,
        fim: e.fim,
        deslocamentos: desl.filter((d) => d.eventoId === e.id),
      })),
    );
    for (const al of alertas) for (const id of al.eventoIds) alertasPorEvento.set(id, [...(alertasPorEvento.get(id) ?? []), al]);
  }

  return linhas.map((e) => ({
    id: e.id,
    nome: e.nome,
    rotulo: rotuloEvento(e),
    data: e.data,
    inicio: e.inicio,
    fim: e.fim,
    cidade: e.cidade,
    uf: e.uf,
    local: e.local,
    contratante: e.contratante,
    status: e.status,
    prazoReserva: e.prazoReserva,
    vendedorId: e.vendedorId,
    cacheCentavos: veCache(a, e) ? e.cacheCentavos : null,
    dobra: e.status !== 'cinza' && (porDia.get(e.data)?.length ?? 0) > 1,
    alertas: alertasPorEvento.get(e.id) ?? [],
  }));
}

export interface EventoDetalhado extends EventoNaAgenda {
  clienteId: string | null;
  /** Ajuda de custo dentro do valor total (cacheCentavos). Nulo para quem não pode ver o cachê. */
  ajudaCustoCentavos: number | null;
  comissaoBp: number;
  observacoes: string | null;
  motivoCancelamento: string | null;
  /** 'manual', 'crm' (venda fechada no CRM) ou 'importacao'. */
  origem: string;
  /** Histórico importado do System One: não gera cachê nem comissão. */
  semFinanceiro: boolean;
  podeEditar: boolean;
  equipe: { id: string; usuarioId: string | null; pessoaId: string | null; nome: string; funcao: string }[];
  deslocamentos: { id: string; tipo: string; origem: string; destino: string; saida: string; chegada: string }[];
  /** Só para quem tem Financeiro (ver). */
  financeiro: {
    /** Valor total − ajuda de custo. */
    cacheArtisticoCentavos: number | null;
    comissaoCentavos: number | null;
    esperadoCentavos: number | null;
    quartaRepasse: string;
    lancamentos: {
      id: string;
      tipo: string;
      descricao: string;
      valorCentavos: number | null;
      status: 'previsto' | 'pago' | 'cancelado';
      origemEvento: 'cache' | 'comissao' | 'ajuda' | null;
      repasseId: string | null;
      vencimento: string;
    }[];
  } | null;
}

export async function obterEvento(db: Db, a: Acesso, id: string): Promise<EventoDetalhado> {
  exigirAgenda(a);
  const e = await carregarVisivel(db, a, id);
  const [naAgenda] = (await listarEventos(db, a, { de: e.data, ate: e.data })).filter((x) => x.id === id);
  const equipe = await linhasDaEquipe(db, id);
  const desl = await db.select().from(deslocamento).where(eq(deslocamento.eventoId, id)).orderBy(asc(deslocamento.saida));

  let financeiro: EventoDetalhado['financeiro'] = null;
  if (veFinanceiroDoShow(a)) {
    const ls = await db
      .select()
      .from(lancamento)
      .where(and(eq(lancamento.eventoId, id), vivo(lancamento)))
      .orderBy(asc(lancamento.criadoEm));
    financeiro = {
      cacheArtisticoCentavos: e.cacheCentavos == null ? null : cacheArtistico(e.cacheCentavos, e.ajudaCustoCentavos),
      comissaoCentavos: e.cacheCentavos == null ? null : comissaoDoShow(e.cacheCentavos, e.ajudaCustoCentavos, e.comissaoBp),
      esperadoCentavos: e.cacheCentavos == null ? null : esperadoDoRepasse(e.cacheCentavos, e.ajudaCustoCentavos, e.comissaoBp),
      quartaRepasse: quartaDoRepasse(e.data),
      lancamentos: ls.map((l) => ({
        id: l.id,
        tipo: l.tipo,
        descricao: l.descricao,
        valorCentavos: l.valorCentavos,
        status: l.status,
        origemEvento: l.origemEvento,
        repasseId: l.repasseId,
        vencimento: l.vencimento,
      })),
    };
  }

  return {
    ...naAgenda!,
    clienteId: e.clienteId,
    ajudaCustoCentavos: veCache(a, e) ? e.ajudaCustoCentavos : null,
    comissaoBp: e.comissaoBp,
    observacoes: e.observacoes,
    motivoCancelamento: e.motivoCancelamento,
    origem: e.origem,
    semFinanceiro: e.semFinanceiro,
    podeEditar: tem(a, 'eventos', 'editar'),
    equipe: equipe.map((p) => ({ id: p.id, usuarioId: p.usuarioId, pessoaId: p.pessoaId, nome: nomeDaEquipe(p), funcao: p.funcao })),
    deslocamentos: desl.map((d) => ({ id: d.id, tipo: d.tipo, origem: d.origem, destino: d.destino, saida: d.saida, chegada: d.chegada })),
    financeiro,
  };
}

/** Pessoas ativas que podem ser escaladas (e usadas no filtro da agenda). */
export async function pessoasDoSistema(db: Db, a: Acesso): Promise<{ id: string; nome: string }[]> {
  exigirAgenda(a);
  return db
    .select({ id: usuario.id, nome: usuario.nome })
    .from(usuario)
    .where(eq(usuario.ativo, true))
    .orderBy(asc(usuario.nome));
}

/** Shows que podem receber custos no Novo lançamento: os não cancelados, do mais recente ao mais antigo. */
export async function showsParaLancamento(
  db: Db,
  a: Acesso,
  hoje: string,
): Promise<{ id: string; rotulo: string; cacheCentavos: number | null }[]> {
  exigir(a, 'financeiro', 'editar');
  const linhas = await db
    .select()
    .from(evento)
    .where(and(ne(evento.status, 'cinza'), vivo(evento), gte(evento.data, somarDias(hoje, -120)), lte(evento.data, somarDias(hoje, 180))))
    .orderBy(asc(evento.data));
  return linhas.map((e) => ({ id: e.id, rotulo: rotuloEvento(e), cacheCentavos: e.cacheCentavos }));
}

// ---------------------------------------------------------------------------
// Painel do dia
// ---------------------------------------------------------------------------

export interface ResumoEventos {
  proximos: EventoNaAgenda[];
  /** Reservas com prazo vencido ou vencendo em até 3 dias. */
  reservasVencendo: EventoNaAgenda[];
}

export async function resumoDeEventos(db: Db, a: Acesso, hoje: string): Promise<ResumoEventos> {
  if (!podeVerAgenda(a)) return { proximos: [], reservasVencendo: [] };
  const proximos = (await listarEventos(db, a, { de: hoje, ate: somarDias(hoje, 7) })).filter((e) => e.status !== 'cinza');
  const futuras = await listarEventos(db, a, { de: hoje, ate: somarDias(hoje, 730), status: 'amarelo' });
  const limite = somarDias(hoje, 3);
  return { proximos, reservasVencendo: futuras.filter((e) => e.prazoReserva != null && e.prazoReserva <= limite) };
}
