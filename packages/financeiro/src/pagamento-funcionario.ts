/**
 * Pagamento de Funcionário: salários (recorrentes), adiantamentos e reembolsos de funcionários,
 * e empréstimo/adiantamento salarial (dinheiro entregue ao funcionário, a acertar/devolver depois).
 * Reutiliza: despesaModelo (fixa_mensal), lancamento, adiantamento, reembolsos, pessoa/funcao.
 */
import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { adiantamento, caixa, categoria, conta, despesaModelo, funcao, lancamento, pessoa, subcategoria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { caixasDoEscopo, escopoDoTipoCaixa, type Escopo } from './escopo';
import { mesDe, hojeEmSaoPaulo, somarMeses } from './regras';
import { validar } from './validar';
import { garantirSubcategoriaDaFuncao } from './categorias';
import { criarDespesaRecorrente, HORIZONTE_MESES } from './recorrentes';
import { informarValor, marcarComoPago, type FormaPagamento } from './lancamentos';
import { aReembolsar, reembolsar } from './reembolsos';
import { criarAdiantamento, acertarAdiantamento } from './adiantamentos';

export interface FuncionarioParaPagamento {
  pessoaId: string;
  nomeCompleto: string;
  nomeArtistico: string | null;
  funcaoNome: string | null;
  funcaoValorPadraoCentavos: number | null;
  pix: string | null;
  /** Modelo recorrente ativo (fixa_mensal) do salário, se houver. */
  modeloSalario: ModeloSalario | null;
  /** Lançamento do salário do mês vigente (competência do mês atual), se já gerado. */
  salarioDoMes: SalarioDoMes | null;
  /** Adiantamentos em aberto (não acertados). */
  adiantamentos: AdiantamentoResumo[];
  /** Total a reembolsar (despesas previstas pagas pelo funcionário). */
  totalReembolsarCentavos: number;
  /** Ids das despesas do reembolso (para gerar o comprovante). */
  reembolsoLancamentoIds: string[];
  /** Conta final do mês: salário + reembolso (gastou do bolso) − vale/empréstimo em aberto. */
  contaDoPagamento: ContaDoPagamento;
}

export interface ContaDoPagamento {
  salarioCentavos: number | null;
  reembolsoCentavos: number;
  valeCentavos: number;
  totalCentavos: number;
  /** Reembolso − vale: positivo soma ao salário, negativo desconta. */
  ajusteCentavos: number;
}

/**
 * Monta a conta do pagamento de um funcionário: salário do mês + reembolso a pagar − vales em
 * aberto (saldo a devolver). Vale com saldo a completar (gastou mais do que recebeu) soma.
 * Somente adiantamentos com saldo a devolver entram como desconto; os "a completar" já viraram
 * despesa paga no acerto e não podem ser descontados duas vezes.
 */
export function contaDoPagamento(d: {
  salarioCentavos: number | null;
  totalReembolsarCentavos: number;
  adiantamentos: { saldoCentavos: number; situacao: string }[];
}): ContaDoPagamento {
  const reembolsoCentavos = Math.max(0, d.totalReembolsarCentavos);
  // Só o saldo a devolver (dinheiro na mão do funcionário) desconta do salário.
  const valeCentavos = d.adiantamentos.filter((a) => a.situacao === 'a_devolver').reduce((s, a) => s + Math.max(0, a.saldoCentavos), 0);
  const ajusteCentavos = reembolsoCentavos - valeCentavos;
  const totalCentavos = (d.salarioCentavos ?? 0) + ajusteCentavos;
  return { salarioCentavos: d.salarioCentavos, reembolsoCentavos, valeCentavos, totalCentavos, ajusteCentavos };
}

export interface ModeloSalario {
  id: string;
  descricao: string;
  valorCentavos: number | null;
  diaVencimento: number;
  subcategoriaId: string | null;
  subcategoriaNome: string | null;
}

export interface SalarioDoMes {
  id: string;
  competencia: string;
  vencimento: string;
  status: 'previsto' | 'pago' | 'atrasado' | 'pendente_valor' | 'cancelado';
  valorCentavos: number | null;
  dataPagamento: string | null;
  contaId: string | null;
}

export interface AdiantamentoResumo {
  id: string;
  descricao: string;
  data: string;
  valorCentavos: number;
  gastoCentavos: number;
  saldoCentavos: number;
  situacao: 'a_devolver' | 'a_completar' | 'zerado';
  acertado: boolean;
}

export interface ReembolsoResumo {
  pessoaId: string;
  nome: string;
  totalCentavos: number;
  lancamentos: { id: string; descricao: string; valorCentavos: number; data: string }[];
}

/** Lança o salário do mês para um funcionário: garante o modelo recorrente e gera o lançamento da competência atual. */
export async function lancarSalarioDoMes(
  db: Db,
  acesso: Acesso,
  dados: { pessoaId: string; competencia?: string }
): Promise<{ modeloId: string; lancamentoId: string; jaExistia: boolean }> {
  exigir(acesso, 'financeiro', 'editar');
  const pessoaId = validar(z.uuid('Escolha o funcionário.'), dados.pessoaId);
  const competencia = dados.competencia ? validar(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), dados.competencia) : mesDe(hojeEmSaoPaulo());
  const hoje = hojeEmSaoPaulo();

  // Busca o funcionário e a função
  const [p] = await db
    .select({ id: pessoa.id, funcaoId: pessoa.funcaoId, nomeCompleto: pessoa.nomeCompleto })
    .from(pessoa)
    .where(and(eq(pessoa.id, pessoaId), vivo(pessoa)));
  if (!p) throw new Error('Funcionário não encontrado.');
  if (!p.funcaoId) throw new Error('O funcionário precisa ter uma função cadastrada.');

  // Garante a subcategoria da função em "Equipe" (PJ, despesa)
  const [fn] = await db.select({ nome: funcao.nome }).from(funcao).where(eq(funcao.id, p.funcaoId));
  if (!fn) throw new Error('Função não encontrada.');
  const subcategoriaId = await garantirSubcategoriaDaFuncao(db, acesso, fn.nome);
  if (!subcategoriaId) throw new Error('Categoria "Equipe" (PJ, despesa) não existe ou está desativada.');

  // Busca caixa PJ ativo (operacional)
  const [cx] = await db
    .select()
    .from(caixa)
    .where(and(eq(caixa.tipo, 'operacional_pj'), eq(caixa.ativo, true)));
  if (!cx) throw new Error('Caixa PJ não encontrado ou desativado.');

  // Busca categoria "Equipe" PJ
  const [cat] = await db
    .select({ id: categoria.id })
    .from(categoria)
    .where(and(eq(categoria.nome, 'Equipe'), eq(categoria.tipo, 'despesa'), eq(categoria.escopo, 'pj'), eq(categoria.ativo, true)));
  if (!cat) throw new Error('Categoria "Equipe" (PJ, despesa) não existe ou está desativada.');

  // Busca ou cria o modelo recorrente fixa_mensal do salário deste funcionário
  let modelo = await db
    .select()
    .from(despesaModelo)
    .where(and(eq(despesaModelo.caixaId, cx.id), eq(despesaModelo.categoriaId, cat.id), eq(despesaModelo.subcategoriaId, subcategoriaId), eq(despesaModelo.tipo, 'fixa_mensal'), eq(despesaModelo.ativo, true), vivo(despesaModelo)))
    .limit(1);

  let modeloId: string;
  let jaExistia = false;
  let valorModelo: number | null = null;
  let diaModelo = 5;

  if (modelo.length === 0) {
    // Cria modelo sem valor (o dono informa depois) — dia 5 por padrão.
    // criarDespesaRecorrente já gera as ocorrências (inclusive a competência atual).
    modeloId = await criarDespesaRecorrente(db, acesso, {
      tipo: 'fixa_mensal',
      descricao: `Salário — ${p.nomeCompleto}`,
      categoriaId: cat.id,
      subcategoriaId,
      caixaId: cx.id,
      contaId: null,
      formaPagamento: 'pix',
      valorCentavos: null,
      diaVencimento: 5,
      inicio: competencia,
      termino: null,
      numeroParcelas: null,
      chaveConfiguracao: null,
    });
  } else {
    const m = modelo[0]!;
    modeloId = m.id;
    valorModelo = m.valorCentavos;
    diaModelo = m.diaVencimento;
    jaExistia = true;
  }

  // Garante que o lançamento da competência exista (caso modelo já existia mas mês não foi gerado).
  const dia = String(diaModelo).padStart(2, '0');
  const vencimento = `${competencia.slice(0, 7)}-${dia}`;
  const lancamentoId = await executarComo(db, acesso.usuarioId, async (tx) => {
    await tx
      .insert(lancamento)
      .values({
        tipo: 'despesa',
        tipoDespesa: 'fixa_mensal',
        categoriaId: cat.id,
        subcategoriaId,
        descricao: `Salário — ${p.nomeCompleto}`,
        valorCentavos: valorModelo,
        competencia,
        vencimento,
        caixaId: cx.id,
        contaId: null,
        formaPagamento: 'pix',
        despesaModeloId: modeloId,
        criadoPor: acesso.usuarioId,
      })
      .onConflictDoNothing();

    const [l] = await tx
      .select({ id: lancamento.id })
      .from(lancamento)
      .where(and(eq(lancamento.despesaModeloId, modeloId), eq(lancamento.competencia, competencia), vivo(lancamento)));
    if (!l) throw new Error('Não foi possível localizar o lançamento do salário do mês.');
    return l.id;
  });

  return { modeloId, lancamentoId, jaExistia };
}

/** Lista todos os funcionários (pessoas com função) com dados para a tela de pagamento. */
export async function listarFuncionariosParaPagamento(db: Db, acesso: Acesso, escopo: Escopo): Promise<FuncionarioParaPagamento[]> {
  exigir(acesso, 'financeiro', 'ver');
  const competenciaAtual = mesDe(hojeEmSaoPaulo());

  // Pessoas ativas com função
  const pessoasComFuncao = await db
    .select({
      p: pessoa,
      funcaoNome: funcao.nome,
      funcaoValorPadrao: funcao.valorPadraoCentavos,
    })
    .from(pessoa)
    .leftJoin(funcao, eq(pessoa.funcaoId, funcao.id))
    .where(and(vivo(pessoa), isNotNull(funcao.id)))
    .orderBy(asc(pessoa.nomeCompleto));

  // Caixas do escopo
  const caixas = await caixasDoEscopo(db, escopo);
  if (!caixas.length) return [];

  // Categoria "Equipe" PJ
  const [catEquipe] = await db
    .select({ id: categoria.id })
    .from(categoria)
    .where(and(eq(categoria.nome, 'Equipe'), eq(categoria.tipo, 'despesa'), eq(categoria.escopo, 'pj'), eq(categoria.ativo, true)));

  // Modelos de salário ativos (fixa_mensal, categoria Equipe) por subcategoria (função)
  const modelos = catEquipe
    ? await db
        .select({
          id: despesaModelo.id,
          descricao: despesaModelo.descricao,
          valorCentavos: despesaModelo.valorCentavos,
          diaVencimento: despesaModelo.diaVencimento,
          subcategoriaId: despesaModelo.subcategoriaId,
        })
        .from(despesaModelo)
        .where(and(eq(despesaModelo.categoriaId, catEquipe.id), eq(despesaModelo.tipo, 'fixa_mensal'), eq(despesaModelo.ativo, true), vivo(despesaModelo)))
    : [];

  // Subcategorias das funções
  const subcategoriaIds = [...new Set(modelos.map((m) => m.subcategoriaId).filter((x): x is string => Boolean(x)))];
  const subs = subcategoriaIds.length > 0
    ? await db.select({ id: subcategoria.id, nome: subcategoria.nome }).from(subcategoria).where(inArray(subcategoria.id, subcategoriaIds))
    : [];

  const subPorId = new Map(subs.map((s) => [s.id, s.nome]));

  // Lançamentos de salário do mês vigente por modelo
  const modeloIds = modelos.map((m) => m.id);
  const salariosDoMes = modeloIds.length
    ? await db
        .select({
          id: lancamento.id,
          modeloId: lancamento.despesaModeloId,
          competencia: lancamento.competencia,
          vencimento: lancamento.vencimento,
          status: lancamento.status,
          valorCentavos: lancamento.valorCentavos,
          dataPagamento: lancamento.dataPagamento,
          contaId: lancamento.contaId,
        })
        .from(lancamento)
        .where(and(inArray(lancamento.despesaModeloId, modeloIds), eq(lancamento.competencia, competenciaAtual), vivo(lancamento)))
    : [];

  const salarioPorModelo = new Map(salariosDoMes.map((s) => [s.modeloId!, s]));

  // Adiantamentos em aberto por pessoa (consulta direta para ter pessoaId)
  const adiantamentosAbertos = await db
    .select({
      id: adiantamento.id,
      pessoaId: adiantamento.pessoaId,
      descricao: adiantamento.descricao,
      data: adiantamento.data,
      valorCentavos: adiantamento.valorCentavos,
      acertadoEm: adiantamento.acertadoEm,
    })
    .from(adiantamento)
    .where(and(inArray(adiantamento.caixaId, caixas), vivo(adiantamento)));

  const adiantamentoIds = adiantamentosAbertos.map((a) => a.id);
  const gastosRows = adiantamentoIds.length > 0
    ? await db
        .select({ adiantamentoId: lancamento.adiantamentoId, total: lancamento.valorCentavos })
        .from(lancamento)
        .where(and(inArray(lancamento.adiantamentoId, adiantamentoIds), vivo(lancamento)))
    : [];
  const gastoPorAdiantamento = new Map<string, number>();
  for (const g of gastosRows) {
    if (!g.adiantamentoId || g.total == null) continue;
    gastoPorAdiantamento.set(g.adiantamentoId, (gastoPorAdiantamento.get(g.adiantamentoId) ?? 0) + g.total);
  }

  const adiantamentosPorPessoa = new Map<string, AdiantamentoResumo[]>();
  for (const a of adiantamentosAbertos) {
    if (a.acertadoEm) continue;
    const gastoCentavos = gastoPorAdiantamento.get(a.id) ?? 0;
    const saldoCentavos = a.valorCentavos - gastoCentavos;
    const resumo: AdiantamentoResumo = {
      id: a.id,
      descricao: a.descricao,
      data: a.data,
      valorCentavos: a.valorCentavos,
      gastoCentavos,
      saldoCentavos,
      situacao: saldoCentavos > 0 ? 'a_devolver' : saldoCentavos < 0 ? 'a_completar' : 'zerado',
      acertado: false,
    };
    const arr = adiantamentosPorPessoa.get(a.pessoaId) ?? [];
    arr.push(resumo);
    adiantamentosPorPessoa.set(a.pessoaId, arr);
  }

  // Reembolsos pendentes
  const reembolsos = await aReembolsar(db, acesso, escopo);
  const reembolsoPorPessoa = new Map(reembolsos.map((r) => [r.pessoaId, r.totalCentavos]));
  const reembolsoIdsPorPessoa = new Map(reembolsos.map((r) => [r.pessoaId, r.lancamentos.map((l) => l.id)]));

  // Monta resultado
  return pessoasComFuncao.map(({ p, funcaoNome, funcaoValorPadrao }) => {
    // Modelo do salário desta função (pela subcategoria)
    const modeloDaFuncao = modelos.find((m) => subPorId.get(m.subcategoriaId ?? '') === funcaoNome);
    const salario = modeloDaFuncao ? salarioPorModelo.get(modeloDaFuncao.id) ?? null : null;
    const adiantamentosDaPessoa = adiantamentosPorPessoa.get(p.id) ?? [];
    const totalReembolsarCentavos = reembolsoPorPessoa.get(p.id) ?? 0;

    return {
      pessoaId: p.id,
      nomeCompleto: p.nomeCompleto,
      nomeArtistico: p.nomeArtistico,
      funcaoNome,
      funcaoValorPadraoCentavos: funcaoValorPadrao,
      pix: p.pix,
      modeloSalario: modeloDaFuncao
        ? {
            id: modeloDaFuncao.id,
            descricao: modeloDaFuncao.descricao,
            valorCentavos: modeloDaFuncao.valorCentavos,
            diaVencimento: modeloDaFuncao.diaVencimento,
            subcategoriaId: modeloDaFuncao.subcategoriaId,
            subcategoriaNome: modeloDaFuncao.subcategoriaId ? subPorId.get(modeloDaFuncao.subcategoriaId) ?? null : null,
          }
        : null,
      salarioDoMes: salario
        ? {
            id: salario.id,
            competencia: salario.competencia,
            vencimento: salario.vencimento,
            status: salario.status,
            valorCentavos: salario.valorCentavos,
            dataPagamento: salario.dataPagamento,
            contaId: salario.contaId,
          }
        : null,
      adiantamentos: adiantamentosDaPessoa,
      totalReembolsarCentavos,
      reembolsoLancamentoIds: reembolsoIdsPorPessoa.get(p.id) ?? [],
      contaDoPagamento: contaDoPagamento({
        salarioCentavos: salario?.valorCentavos ?? modeloDaFuncao?.valorCentavos ?? funcaoValorPadrao,
        totalReembolsarCentavos,
        adiantamentos: adiantamentosDaPessoa,
      }),
    };
  });
}

/** Informa/atualiza o valor do salário do mês (lançamento pendente de valor). */
export async function informarValorSalario(db: Db, acesso: Acesso, lancamentoId: string, valorCentavos: number): Promise<void> {
  return informarValor(db, acesso, lancamentoId, valorCentavos);
}

/** Marca o salário do mês como pago. */
export async function pagarSalario(db: Db, acesso: Acesso, lancamentoId: string, dados: { dataPagamento: string; contaId?: string | null }): Promise<void> {
  return marcarComoPago(db, acesso, lancamentoId, { dataPagamento: dados.dataPagamento, contaId: dados.contaId });
}

/**
 * Adiantamento salarial / empréstimo ao funcionário.
 * Usa o mesmo mecanismo de adiantamento (dinheiro entregue, a acertar depois).
 * A diferença é só semântica/descritiva: o dono pode registrar como "Adiantamento salarial" ou "Empréstimo".
 * O acerto (devolução ou desconto/complemento) é feito pela tela de Adiantamentos existente.
 */
export async function criarAdiantamentoFuncionario(
  db: Db,
  acesso: Acesso,
  dados: { pessoaId: string; caixaId: string; contaId: string; valorCentavos: number; data: string; descricao: string; eventoId?: string | null; centroCustoId?: string | null }
): Promise<string> {
  const [p] = await db.select({ funcaoId: pessoa.funcaoId, nome: pessoa.nomeCompleto }).from(pessoa).where(and(eq(pessoa.id, dados.pessoaId), vivo(pessoa)));
  if (!p || !p.funcaoId) throw new Error('A pessoa selecionada não é um funcionário (não tem função cadastrada).');
  return criarAdiantamento(db, acesso, dados);
}

/**
 * Pagamento consolidado de um funcionário: marca o salário do mês como pago, quita os
 * reembolsos (despesas pagas do bolso) e acerta os vales em aberto na mesma conta/data.
 * É o botão único: salário + reembolso − vale = valor pago.
 * Sem regras trabalhistas: a equipe é PJ e o uso é interno.
 * Tudo ou nada: roda numa transação própria? Não — cada passo é auditável e o resumo diz o que
 * foi feito; se um passo falhar, a mensagem indica qual e os anteriores ficam registrados.
 */
export async function pagarFuncionarioConsolidado(
  db: Db,
  acesso: Acesso,
  d: { pessoaId: string; contaId: string; dataPagamento: string; lancamentoSalarioId?: string | null; formaPagamento?: FormaPagamento },
): Promise<{ salarioPago: boolean; reembolsadoCentavos: number; valesAcertados: number }> {
  exigir(acesso, 'financeiro', 'editar');
  const pessoaId = validar(z.uuid('Escolha o funcionário.'), d.pessoaId);
  const contaId = validar(z.uuid('Escolha a conta do pagamento.'), d.contaId);
  const dataPagamento = validar(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data do pagamento.'), d.dataPagamento);

  let salarioPago = false;
  if (d.lancamentoSalarioId) {
    await pagarSalario(db, acesso, d.lancamentoSalarioId, { dataPagamento, contaId });
    salarioPago = true;
  }

  // Reembolsos desta pessoa neste caixa: quita as despesas previstas.
  const [ct] = await db.select().from(conta).where(eq(conta.id, contaId));
  if (!ct) throw new Error('Conta não encontrada.');
  const caixaId = ct.caixaId;
  const [cx] = await db.select({ tipo: caixa.tipo }).from(caixa).where(eq(caixa.id, caixaId));
  if (!cx) throw new Error('Caixa da conta não encontrado.');
  const escopo: Escopo = escopoDoTipoCaixa(cx.tipo);
  const reembolsos = await aReembolsar(db, acesso, escopo);
  const doFuncionario = reembolsos.find((r) => r.pessoaId === pessoaId);
  const reembolsadoCentavos = doFuncionario?.totalCentavos ?? 0;
  if (doFuncionario) {
    await reembolsar(db, acesso, {
      lancamentoIds: doFuncionario.lancamentos.map((l) => l.id),
      data: dataPagamento,
      contaId,
      formaPagamento: d.formaPagamento ?? 'pix',
    });
  }

  // Vales em aberto desta pessoa: acerta (devolução/complemento) na mesma conta.
  const abertos = await db
    .select({ id: adiantamento.id, acertadoEm: adiantamento.acertadoEm })
    .from(adiantamento)
    .where(and(eq(adiantamento.pessoaId, pessoaId), eq(adiantamento.caixaId, caixaId), vivo(adiantamento)));
  let valesAcertados = 0;
  for (const a of abertos) {
    if (a.acertadoEm) continue;
    await acertarAdiantamento(db, acesso, a.id, { data: dataPagamento, contaId });
    valesAcertados++;
  }

  return { salarioPago, reembolsadoCentavos, valesAcertados };
}

export interface ValeDaPessoa {
  id: string;
  descricao: string;
  data: string;
  valorCentavos: number;
  gastoCentavos: number;
  saldoCentavos: number;
  situacao: 'a_devolver' | 'a_completar' | 'zerado';
  acertado: boolean;
}

export interface HistoricoDoFuncionario {
  pessoaId: string;
  nome: string;
  vales: ValeDaPessoa[];
  /** Saldo acumulado dos vales em aberto (positivo = a devolver; negativo = a completar). */
  saldoAcumuladoCentavos: number;
  totalRecebidoCentavos: number;
  totalGastoCentavos: number;
}

/**
 * Histórico de vales de uma pessoa, do mais recente ao mais antigo, com o saldo acumulado.
 * Inclui os já acertados (para consulta) e separa o que ainda está em aberto.
 */
export async function historicoValesDaPessoa(db: Db, acesso: Acesso, pessoaId: string): Promise<HistoricoDoFuncionario> {
  exigir(acesso, 'financeiro', 'ver');
  const [p] = await db.select({ id: pessoa.id, nome: pessoa.nomeCompleto }).from(pessoa).where(and(eq(pessoa.id, pessoaId), vivo(pessoa)));
  if (!p) throw new Error('Pessoa não encontrada.');
  const vales = await db
    .select({
      id: adiantamento.id,
      descricao: adiantamento.descricao,
      data: adiantamento.data,
      valorCentavos: adiantamento.valorCentavos,
      acertadoEm: adiantamento.acertadoEm,
    })
    .from(adiantamento)
    .where(and(eq(adiantamento.pessoaId, pessoaId), vivo(adiantamento)))
    .orderBy(desc(adiantamento.data));
  const ids = vales.map((v) => v.id);
  const gastos = ids.length
    ? await db
        .select({ adiantamentoId: lancamento.adiantamentoId, valorCentavos: lancamento.valorCentavos })
        .from(lancamento)
        .where(and(inArray(lancamento.adiantamentoId, ids), vivo(lancamento)))
    : [];
  const gastoPorId = new Map<string, number>();
  for (const g of gastos) {
    if (!g.adiantamentoId) continue;
    gastoPorId.set(g.adiantamentoId, (gastoPorId.get(g.adiantamentoId) ?? 0) + (g.valorCentavos ?? 0));
  }
  const linhas: ValeDaPessoa[] = vales.map((v) => {
    const gasto = gastoPorId.get(v.id) ?? 0;
    const saldo = v.valorCentavos - gasto;
    return {
      id: v.id,
      descricao: v.descricao,
      data: v.data,
      valorCentavos: v.valorCentavos,
      gastoCentavos: gasto,
      saldoCentavos: saldo,
      situacao: saldo > 0 ? 'a_devolver' : saldo < 0 ? 'a_completar' : 'zerado',
      acertado: Boolean(v.acertadoEm),
    };
  });
  const abertos = linhas.filter((l) => !l.acertado);
  return {
    pessoaId: p.id,
    nome: p.nome,
    vales: linhas,
    saldoAcumuladoCentavos: abertos.reduce((s, l) => s + l.saldoCentavos, 0),
    totalRecebidoCentavos: linhas.reduce((s, l) => s + l.valorCentavos, 0),
    totalGastoCentavos: linhas.reduce((s, l) => s + l.gastoCentavos, 0),
  };
}

/** Lista reembolsos pendentes dos funcionários (pessoas com função). */
export async function listarReembolsosFuncionarios(db: Db, acesso: Acesso, escopo: Escopo): Promise<ReembolsoResumo[]> {
  exigir(acesso, 'financeiro', 'ver');
  const todos = await aReembolsar(db, acesso, escopo);
  // Filtra só os que são funcionários (têm função)
  const ids = todos.map((r) => r.pessoaId);
  if (!ids.length) return [];
  const pessoasComFuncao = await db
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(and(inArray(pessoa.id, ids), isNotNull(pessoa.funcaoId), vivo(pessoa)));
  const setFuncionarios = new Set(pessoasComFuncao.map((p) => p.id));
  return todos.filter((r) => setFuncionarios.has(r.pessoaId));
}

/**
 * Empréstimo/adiantamento em dinheiro ao funcionário (fora de viagem/show).
 * Registra como adiantamento para ficar rastreável e poder ser acertado depois
 * (devolução pelo funcionário ou desconto/baixa manual).
 * "Empréstimo da agência" e "Adiantamento salarial" usam este mesmo fluxo.
 */
export async function registrarEmprestimoFuncionario(
  db: Db,
  acesso: Acesso,
  dados: { pessoaId: string; caixaId: string; contaId: string; valorCentavos: number; data: string; descricao: string }
): Promise<string> {
  return criarAdiantamentoFuncionario(db, acesso, {
    ...dados,
    descricao: dados.descricao || 'Empréstimo da agência',
    eventoId: null,
    centroCustoId: null,
  });
}

