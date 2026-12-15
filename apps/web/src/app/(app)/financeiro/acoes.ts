'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  atualizarValorRecorrente,
  cancelarLancamento,
  criarCartao,
  criarCategoria,
  criarConta,
  criarDespesaRecorrente,
  criarEstorno,
  criarLancamento,
  criarCentroCusto,
  criarTransferencia,
  definirOrcamento,
  desativarCartao,
  desativarConta,
  detectarDuplicados,
  duplicarLancamento,
  editarEmLote,
  editarCartao,
  editarDatas,
  editarLancamento,
  encerrarDespesaRecorrente,
  hojeEmSaoPaulo,
  informarValor,
  lancarDebito,
  marcarComoPago,
  pagarFatura,
  paraCentavos,
  registrarAnexo,
  sugerirCategoria,
  PedidoInvalido,
  type FormaPagamento,
  type MudancaEmLote,
} from '@djboss/financeiro';
import { AcessoNegado } from '@djboss/core';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { numero, rodar, rodarFinanceiro, texto, type Resultado } from '@/lib/acao';
import { enviarComprovante, TAMANHO_MAXIMO, TIPOS_ACEITOS } from '@/lib/armazenamento';
import { obterAcesso } from '@/lib/sessao';
import { sugerirCentroCusto, sugerirRateio } from '@djboss/eventos';
import { usaDebitoDoCartao } from './novo/debito-logica';
import { destinosDoRateio } from './novo/rateio-logica';
import type { PayloadLancamento, RespostaLancamento } from './novo/tipos';

const revalidarFinanceiro = () => revalidatePath('/', 'layout');

/** Valor digitado → centavos. Vazio vira null (pendente de valor). */
const centavosOuNulo = (v: string) => (v.trim() ? paraCentavos(v) : null);
const inteiro = (v: string) => (v.trim() ? Number(v) : undefined);

// ---------------------------------------------------------------------------
// Contas e cartões (cadastros)
// ---------------------------------------------------------------------------

export async function adicionarConta(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await criarConta(db(), acesso, {
      caixaId: texto(f, 'caixaId'),
      banco: texto(f, 'banco'),
      apelido: texto(f, 'apelido'),
      ultimosDigitos: texto(f, 'ultimosDigitos'),
    });
    revalidarFinanceiro();
    return 'Conta adicionada.';
  });
}

export async function adicionarCartao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await criarCartao(db(), acesso, {
      caixaId: texto(f, 'caixaId'),
      apelido: texto(f, 'apelido'),
      bandeira: texto(f, 'bandeira'),
      ultimosDigitos: texto(f, 'ultimosDigitos'),
      diaFechamento: numero(f, 'diaFechamento'),
      diaVencimento: numero(f, 'diaVencimento'),
      limiteCentavos: centavosOuNulo(texto(f, 'limite')),
      alertaLimitePct: inteiro(texto(f, 'alertaLimitePct')),
      contaDebitoId: texto(f, 'contaDebitoId') || null,
    });
    revalidarFinanceiro();
    return 'Cartão adicionado.';
  });
}

export async function ajustarCartao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await editarCartao(db(), await obterAcesso(), texto(f, 'id'), {
      limiteCentavos: centavosOuNulo(texto(f, 'limite')),
      alertaLimitePct: inteiro(texto(f, 'alertaLimitePct')),
      contaDebitoId: texto(f, 'contaDebitoId') || null,
    });
    revalidarFinanceiro();
    return 'Cartão atualizado.';
  });
}

export async function removerConta(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desativarConta(db(), await obterAcesso(), texto(f, 'id'));
    revalidarFinanceiro();
    return 'Conta desativada. O histórico continua guardado.';
  });
}

export async function removerCartao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desativarCartao(db(), await obterAcesso(), texto(f, 'id'));
    revalidarFinanceiro();
    return 'Cartão desativado. O histórico continua guardado.';
  });
}

// ---------------------------------------------------------------------------
// Novo lançamento (também usado pela fila offline)
// ---------------------------------------------------------------------------

export async function salvarLancamento(p: PayloadLancamento): Promise<RespostaLancamento> {
  const criado: { id?: string; modeloId?: string } = {};
  const r = await rodar(async () => {
    const acesso = await obterAcesso();
    const valorCentavos = centavosOuNulo(p.valor);
    const forma = p.formaPagamento as FormaPagamento;

    if (p.modo === 'transferencia') {
      if (valorCentavos == null) throw new Error('Informe o valor da transferência.');
      const { ids, jaExistia } = await criarTransferencia(db(), acesso, {
        caixaOrigemId: p.caixaId,
        caixaDestinoId: p.caixaDestinoId,
        contaOrigemId: p.contaId || null,
        valorCentavos,
        data: p.data,
        formaPagamento: forma,
        descricao: p.descricao || undefined,
        observacoes: p.observacoes,
        chaveOffline: p.chaveOffline,
      });
      criado.id = ids[0];
      return jaExistia ? 'Esta transferência já tinha sido registrada.' : 'Transferência registrada.';
    }

    const recorrente =
      p.modo === 'despesa' && forma !== 'cartao_credito' && p.repeticao !== 'unica' && p.repeticao !== 'por_evento';
    if (recorrente) {
      criado.modeloId = await criarDespesaRecorrente(db(), acesso, {
        tipo: p.repeticao as 'fixa_mensal' | 'fixa_prazo' | 'parcelada' | 'balao_anual',
        descricao: p.descricao,
        categoriaId: p.categoriaId,
        subcategoriaId: p.subcategoriaId || null,
        caixaId: p.caixaId,
        contaId: p.contaId || null,
        formaPagamento: forma,
        valorCentavos,
        diaVencimento: Number(p.data.slice(8, 10)),
        mesVencimento: p.repeticao === 'balao_anual' ? Number(p.data.slice(5, 7)) : null,
        inicio: p.data,
        termino: p.repeticao === 'fixa_prazo' && p.termino ? `${p.termino}-01` : null,
        numeroParcelas: inteiro(p.numeroParcelas) ?? null,
      });
      return p.repeticao === 'parcelada'
        ? 'Parcelas lançadas.'
        : 'Despesa recorrente criada. Os próximos 12 meses já estão lançados.';
    }

    const divisao = p.divisao
      .filter((d) => d.integrante.trim() || d.quantidade.trim())
      .map((d) =>
        d.tipo === 'percentual'
          ? { integrante: d.integrante, percentualBp: Math.round(Number(d.quantidade.replace(',', '.')) * 100) }
          : { integrante: d.integrante, valorCentavos: paraCentavos(d.quantidade) },
      );
    const cartao = forma === 'cartao_credito';
    const rateio = p.modo === 'despesa' && p.rateio?.destinos.length ? p.rateio : null;
    const lancar = usaDebitoDoCartao(p)
      ? (dados: Parameters<typeof criarLancamento>[2]) => {
          // Débito do cartão: sai pago na data, na conta do débito. Conta, "já pago" e caixa vêm do cartão.
          const { caixaId: _c, contaId: _k, pago: _p, dataPagamento: _d, parcelas: _n, formaPagamento: _f, cartaoId: _i, ...resto } = dados;
          return lancarDebito(db(), acesso, { ...resto, cartaoId: p.cartaoId });
        }
      : (dados: Parameters<typeof criarLancamento>[2]) => criarLancamento(db(), acesso, dados);
    const { ids, jaExistia } = await lancar({
      tipo: p.modo,
      descricao: p.descricao,
      categoriaId: p.categoriaId,
      subcategoriaId: p.subcategoriaId || null,
      valorCentavos,
      vencimento: p.data,
      pago: !cartao && p.jaPago,
      dataPagamento: p.dataPagamento || p.data,
      caixaId: p.caixaId,
      contaId: cartao ? null : p.contaId || null,
      cartaoId: cartao ? p.cartaoId || null : null,
      dataCompra: cartao ? p.data : undefined,
      parcelas: cartao ? inteiro(p.parcelas) : undefined,
      formaPagamento: forma,
      tipoDespesa: p.modo === 'despesa' ? (p.repeticao === 'por_evento' || p.eventoId || rateio ? 'por_evento' : 'eventual') : undefined,
      eventoId: rateio ? null : p.eventoId || null,
      centroCustoId: rateio ? null : p.centroCustoId || null,
      rateio: rateio ? { modo: rateio.modo, destinos: destinosDoRateio(rateio) } : undefined,
      observacoes: p.observacoes,
      etiquetas: p.etiquetas.split(','),
      divisao: divisao.length ? divisao : undefined,
      chaveOffline: p.chaveOffline,
      pagoPorPessoaId: p.modo === 'despesa' && !cartao && p.pagoPorPessoaId ? p.pagoPorPessoaId : null,
    });
    criado.id = ids[0];
    if (jaExistia) return 'Este lançamento já tinha sido registrado.';
    if (valorCentavos == null) return 'Lançado como pendente de valor. Ele só entra nos totais quando você informar o valor.';
    const dividido = rateio ? ` Dividido entre ${rateio.destinos.length} ${rateio.destinos.length === 1 ? 'show' : 'shows'}.` : '';
    return ids.length > 1
      ? `Compra lançada em ${ids.length} parcelas, uma em cada fatura.${dividido}`
      : `Lançamento registrado.${dividido}`;
  });
  if (r.ok) revalidarFinanceiro();
  return { ...r, ...criado };
}

// ---------------------------------------------------------------------------
// Centro de custo e "Dividir entre shows" no formulário de despesa
// ---------------------------------------------------------------------------

/** Cria um centro de custo pela caixinha "+". O id volta com o prefixo da lista (centro:). */
export async function criarCentroCustoRapido(nome: string): Promise<{ id?: string; erro?: string }> {
  const r = await rodar(async () => {
    const id = await criarCentroCusto(db(), await obterAcesso(), nome);
    return id;
  });
  if (r.erro) return { erro: r.erro };
  revalidarFinanceiro();
  return { id: `centro:${r.ok}` };
}

/** Shows sugeridos para dividir um gasto da data (sexta a domingo da semana e os vizinhos). */
export async function sugerirRateioAcao(data: string): Promise<{ eventoId: string; rotulo: string; cacheCentavos: number | null }[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return [];
  return sugerirRateio(db(), await obterAcesso(), data);
}

/** Show sugerido para o gasto da data (o do dia ou o da véspera), já no formato da lista (evento:). */
export async function sugerirCentroCustoAcao(data: string): Promise<string> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return '';
  const s = await sugerirCentroCusto(db(), await obterAcesso(), data);
  if (s?.eventoId) return `evento:${s.eventoId}`;
  if (s?.centroCustoId) return `centro:${s.centroCustoId}`;
  return '';
}

// ---------------------------------------------------------------------------
// Ações sobre um lançamento
// ---------------------------------------------------------------------------

export async function informarValorAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await informarValor(db(), await obterAcesso(), texto(f, 'id'), paraCentavos(texto(f, 'valor')));
    revalidarFinanceiro();
    return 'Valor informado. O lançamento já conta nos totais.';
  });
}

export async function marcarComoPagoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const valor = texto(f, 'valor');
    await marcarComoPago(db(), await obterAcesso(), texto(f, 'id'), {
      dataPagamento: texto(f, 'dataPagamento') || hojeEmSaoPaulo(),
      valorCentavos: valor ? paraCentavos(valor) : undefined,
    });
    revalidarFinanceiro();
    return 'Marcado como pago.';
  });
}

export async function cancelarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await cancelarLancamento(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'motivo'));
    revalidarFinanceiro();
    return 'Lançamento cancelado. Ele continua no histórico, com o motivo.';
  });
}

export async function editarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const valor = f.has('valor') ? texto(f, 'valor') : undefined;
    await editarLancamento(db(), await obterAcesso(), texto(f, 'id'), {
      descricao: texto(f, 'descricao'),
      categoriaId: texto(f, 'categoriaId') || undefined,
      subcategoriaId: texto(f, 'subcategoriaId') || null,
      ...(valor !== undefined && { valorCentavos: valor ? paraCentavos(valor) : null }),
      ...(f.has('vencimento') && { vencimento: texto(f, 'vencimento') }),
      observacoes: texto(f, 'observacoes'),
    });
    revalidarFinanceiro();
    return 'Alterações salvas.';
  });
}

/** Corrige competência, vencimento (previsto) ou data de pagamento (pago). Só manda o que veio no formulário. */
export async function editarDatasAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const campo = (nome: string) => (f.has(nome) && texto(f, nome) ? texto(f, nome) : undefined);
    await editarDatas(db(), await obterAcesso(), texto(f, 'id'), {
      competencia: campo('competencia'),
      vencimento: campo('vencimento'),
      dataPagamento: campo('dataPagamento'),
    });
    revalidarFinanceiro();
    return 'Datas salvas.';
  });
}

/** Detecta lançamentos parecidos (mesmo valor, data próxima, descrição parecida) para evitar duplicidade. */
export async function detectarDuplicadosAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const escopo = await escopoAtual();
    const tipo = texto(f, 'tipo');
    const descricao = texto(f, 'descricao');
    const valor = paraCentavos(texto(f, 'valor'));
    const data = texto(f, 'data');
    const ignorarId = texto(f, 'id') || undefined;
    if (!descricao || valor == null || !data) throw new Error('Informe descrição, valor e data.');
    const dups = await detectarDuplicados(db(), acesso, {
      escopo,
      tipo: tipo === 'receita' ? 'receita' : 'despesa',
      descricao,
      valorCentavos: valor,
      data,
      ignorarId,
    });
    return JSON.stringify(dups.map((d) => ({ id: d.id, descricao: d.descricao, data: d.data, similaridade: d.similaridade })));
  });
}

/** Cria um estorno vinculado ao lançamento original (inverso do tipo). */
export async function criarEstornoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await criarEstorno(db(), await obterAcesso(), texto(f, 'id'), {
      descricao: texto(f, 'descricao') || undefined,
      data: texto(f, 'data') || undefined,
      observacoes: texto(f, 'observacoes') || undefined,
    });
    revalidarFinanceiro();
    return 'Estorno criado.';
  });
}

export async function anexarComprovante(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const lancamentoId = texto(f, 'id');
    const arquivo = f.get('arquivo');
    if (!(arquivo instanceof File) || arquivo.size === 0) throw new Error('Escolha a foto ou o PDF do comprovante.');
    if (!TIPOS_ACEITOS.includes(arquivo.type)) throw new Error('Envie uma foto (JPG, PNG, WEBP ou HEIC) ou um PDF.');
    if (arquivo.size > TAMANHO_MAXIMO) throw new Error('Arquivo maior que 5 MB. Tire a foto de novo ou reduza o PDF.');
    const extensao = arquivo.type === 'application/pdf' ? 'pdf' : (arquivo.type.split('/')[1] ?? 'jpg');
    const caminho = `lancamentos/${lancamentoId}/${randomUUID()}.${extensao}`;
    await enviarComprovante(caminho, arquivo);
    await registrarAnexo(db(), acesso, {
      lancamentoId,
      caminho,
      nomeArquivo: arquivo.name.slice(0, 200) || `comprovante.${extensao}`,
      tipoMime: arquivo.type,
      tamanhoBytes: arquivo.size,
    });
    revalidarFinanceiro();
    return 'Comprovante anexado.';
  });
}

// ---------------------------------------------------------------------------
// Fatura, despesas fixas e orçamento
// ---------------------------------------------------------------------------

export async function pagarFaturaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await pagarFatura(db(), await obterAcesso(), {
      faturaId: texto(f, 'faturaId'),
      dataPagamento: texto(f, 'dataPagamento') || hojeEmSaoPaulo(),
      formaPagamento: texto(f, 'formaPagamento') as FormaPagamento,
      contaId: texto(f, 'contaId') || null,
    });
    revalidarFinanceiro();
    return 'Fatura paga. O valor saiu do caixa; as compras já estavam nas despesas.';
  });
}

export async function alterarValorRecorrenteAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const valor = texto(f, 'valor');
    await atualizarValorRecorrente(db(), await obterAcesso(), texto(f, 'id'), valor ? paraCentavos(valor) : null, {
      dia: f.has('dia') && texto(f, 'dia') ? numero(f, 'dia') : undefined,
    });
    revalidarFinanceiro();
    return 'Valor atualizado nos lançamentos que ainda não foram pagos.';
  });
}

export async function encerrarRecorrenteAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const ultimo = texto(f, 'ultimoMes');
    if (!/^\d{4}-\d{2}$/.test(ultimo)) throw new Error('Escolha o último mês.');
    await encerrarDespesaRecorrente(db(), await obterAcesso(), texto(f, 'id'), `${ultimo}-01`);
    revalidarFinanceiro();
    return 'Despesa encerrada. Os meses seguintes foram cancelados com o motivo.';
  });
}

export async function salvarOrcamentoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const limite = texto(f, 'limite');
    await definirOrcamento(db(), await obterAcesso(), texto(f, 'categoriaId'), limite ? paraCentavos(limite) : null);
    revalidarFinanceiro();
    return limite ? 'Limite salvo.' : 'Limite removido.';
  });
}

/**
 * Cria uma categoria direto do campo do lançamento ("caixinha com +").
 * Herda o caixa em uso (PJ/PF) e o tipo do lançamento (receita ou despesa).
 */
export async function criarCategoriaRapida(nome: string, modo: 'receita' | 'despesa'): Promise<{ id?: string; erro?: string }> {
  const r = await rodar(async () => {
    const id = await criarCategoria(db(), await obterAcesso(), { nome, tipo: modo, escopo: await escopoAtual() });
    revalidatePath('/financeiro/categorias');
    return id;
  });
  return r.erro ? { erro: r.erro } : { id: r.ok };
}

/** Categoria sugerida pela descrição (regra, histórico ou palavra-chave) no caixa em uso. Sem sugestão, devolve vazio. */
export async function sugerirCategoriaAcao(
  descricao: string,
  modo: 'receita' | 'despesa',
): Promise<{ categoriaId: string; subcategoriaId: string | null; motivo: 'regra' | 'historico' | 'palavra' } | null> {
  try {
    return await sugerirCategoria(db(), await obterAcesso(), descricao, modo, await escopoAtual());
  } catch {
    return null;
  }
}

/** Cria uma cópia prevista (vencimento hoje) e abre a edição dela. */
export async function duplicarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  const r = await rodar(async () => {
    const novo = await duplicarLancamento(db(), await obterAcesso(), texto(f, 'id'));
    revalidarFinanceiro();
    return novo;
  });
  if (r.erro || !r.ok) return r;
  redirect(`/financeiro/lancamentos/${r.ok}?editar=1`);
}

export type ResultadoLote = { erro?: string; ok?: string; pulados?: { id: string; descricao: string; motivo: string }[] };

/** Muda categoria, centro de custo ou situação dos lançamentos marcados na lista. */
export async function editarSelecionadosAcao(_: ResultadoLote, f: FormData): Promise<ResultadoLote> {
  try {
    const acesso = await obterAcesso();
    const ids = f.getAll('ids').map(String);
    const campo = texto(f, 'campo');
    let m: MudancaEmLote;
    if (campo === 'categoria') {
      if (!texto(f, 'categoriaId')) return { erro: 'Escolha a categoria.' };
      m = { campo: 'categoria', categoriaId: texto(f, 'categoriaId'), subcategoriaId: texto(f, 'subcategoriaId') || null };
    } else if (campo === 'centroCusto') {
      m = { campo: 'centroCusto', centroCustoId: texto(f, 'centroCustoId') || null };
    } else if (campo === 'status' && texto(f, 'status') === 'pago') {
      m = { campo: 'status', status: 'pago', dataPagamento: texto(f, 'dataPagamento') || hojeEmSaoPaulo() };
    } else if (campo === 'status') {
      m = { campo: 'status', status: 'previsto' };
    } else {
      return { erro: 'Escolha o que mudar.' };
    }
    const r = await editarEmLote(db(), acesso, ids, m);
    revalidarFinanceiro();
    const conta = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
    return {
      ok: `${conta(r.alterados, 'alterado', 'alterados')}, ${conta(r.pulados.length, 'pulado', 'pulados')}.`,
      pulados: r.pulados,
    };
  } catch (e) {
    if (e instanceof AcessoNegado || e instanceof PedidoInvalido) return { erro: e.message };
    console.error(e);
    return { erro: 'Não foi possível concluir. Tente de novo.' };
  }
}
