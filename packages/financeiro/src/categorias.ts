import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { categoria, configuracao, despesaModelo, lancamento, orcamento, subcategoria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';
import { validar } from './validar';

type Tipo = 'receita' | 'despesa';

/**
 * Categorias iniciais do financeiro.md (editáveis). Cartão não é categoria de custo.
 * Nomes parecidos com algo que já existia entram como subcategoria da categoria existente
 * (Combustível, Pedágio e Alimentação já eram de Logística; Hospedagem, Estacionamento etc. se juntam a elas).
 */
export const CATEGORIAS_PADRAO: { nome: string; tipo: Tipo; subcategorias: string[]; escopo?: Escopo }[] = [
  { nome: 'Equipe', tipo: 'despesa', subcategorias: ['Ghost producer', 'Filmmaker', 'Integrante da equipe', 'Marketing', 'Equipe do show'] },
  {
    nome: 'Logística',
    tipo: 'despesa',
    subcategorias: [
      'Combustível',
      'Pedágio',
      'Alimentação',
      'Transporte',
      'Hospedagem',
      'Manutenção do veículo',
      'Estacionamento',
      'Transporte por aplicativo',
    ],
  },
  {
    nome: 'Administrativo',
    tipo: 'despesa',
    subcategorias: ['Contador', 'Internet', 'Starlink', 'Operadora', 'Ajuda de aluguel', 'Impostos'],
  },
  { nome: 'Comissão do escritório', tipo: 'despesa', subcategorias: [] },
  { nome: 'Imóvel', tipo: 'despesa', subcategorias: ['Parcela', 'Balão anual'] },
  { nome: 'Pró-labore', tipo: 'despesa', subcategorias: [] },
  { nome: 'Shows', tipo: 'receita', subcategorias: ['Cachê', 'Ajuda de custo'] },
  { nome: 'Outras receitas', tipo: 'receita', subcategorias: [] },
  { nome: 'Equipamento', tipo: 'despesa', subcategorias: [] },
  { nome: 'Distribuição musical', tipo: 'receita', subcategorias: [] },
  { nome: 'Venda de equipamento', tipo: 'receita', subcategorias: [] },
  { nome: 'Publicidade e parcerias', tipo: 'receita', subcategorias: [] },
  { nome: 'Licenciamento', tipo: 'receita', subcategorias: [] },
  // Caixa pessoal (PF): ponto de partida, tudo editável na tela de categorias.
  { nome: 'Moradia', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Mercado e alimentação', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Saúde', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Transporte pessoal', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Lazer', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Outros gastos pessoais', tipo: 'despesa', subcategorias: [], escopo: 'pf' },
  { nome: 'Pró-labore recebido', tipo: 'receita', subcategorias: [], escopo: 'pf' },
  { nome: 'Outras entradas pessoais', tipo: 'receita', subcategorias: [], escopo: 'pf' },
];

/**
 * Sugere o caixa (PJ da agência ou PF pessoal) de uma categoria pelo nome, para a pessoa não ter
 * que pensar nisso ao criar. A sugestão é só uma escolha prévia: quem cria pode trocar.
 *
 * Critério: despesas e receitas claramente pessoais (casa, família, saúde, lazer, salário/pró-labore
 * recebido) são PF; o que é do negócio (shows, equipe, logística, escritório, impostos, equipamento)
 * fica no PJ. Nomes que não dizem nada ficam no PJ, como antes.
 */
export function sugerirEscopo(nome: string, tipo: Tipo): Escopo {
  const n = nome
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

  const palavrasPf = [
    'moradia', 'casa', 'aluguel', 'mercado', 'supermercado', 'alimentacao', 'saude', 'medic', 'farmacia',
    'transporte pessoal', 'lazer', 'luz', 'energia', 'agua', 'gas', 'telefone pessoal', 'celular pessoal',
    'escola', 'educa', 'familia', 'filho', 'vestuario', 'roupa', 'pessoal', 'aniversario', 'presente',
    'academia', 'streaming', 'assinatura pessoal', 'pedagio pessoal',
  ];
  const palavrasReceitaPf = ['salario', 'pro-labore recebido', 'prolabore recebido', 'entrada pessoal', 'entradas pessoais', 'renda pessoal', 'restituicao'];

  const ehPf = palavrasPf.some((p) => n.includes(p)) || (tipo === 'receita' && palavrasReceitaPf.some((p) => n.includes(p)));
  return ehPf ? 'pf' : 'pj';
}

/** Ajuda de custo do show (receita): usada no comparativo cachê × ajuda de custo. Caixa PJ. */
export const CATEGORIA_AJUDA_DE_CUSTO = { categoria: 'Shows', subcategoria: 'Ajuda de custo', tipo: 'receita' as Tipo, escopo: 'pj' as Escopo };
/** Equipe do show (despesa): usada no custo de equipe por show. Caixa PJ. */
export const CATEGORIA_EQUIPE_DO_SHOW = { categoria: 'Equipe', subcategoria: 'Equipe do show', tipo: 'despesa' as Tipo, escopo: 'pj' as Escopo };

/**
 * Categorias que o código procura pelo nome (eventos, ajustes, configuração, painel inicial...).
 * Não podem ser a origem de "juntar": o sistema continuaria gravando nelas. Como destino, podem.
 * Quem criar outra busca por nome deve acrescentar o nome aqui.
 */
export const CATEGORIAS_DO_SISTEMA: readonly string[] = [
  'Shows',
  'Comissão do escritório',
  'Equipe',
  'Pró-labore',
  'Ajustes e juros',
  'Anterior ao controle',
];
export const categoriaDoSistema = (nome: string) => CATEGORIAS_DO_SISTEMA.includes(nome);

/** Acha a categoria e a subcategoria de uma dessas constantes (null se alguém as removeu ou renomeou). */
export async function acharCategoriaPadrao(
  db: Db,
  ref: { categoria: string; subcategoria: string; tipo: Tipo; escopo: Escopo },
): Promise<{ categoriaId: string; subcategoriaId: string } | null> {
  const [r] = await db
    .select({ categoriaId: categoria.id, subcategoriaId: subcategoria.id })
    .from(categoria)
    .innerJoin(subcategoria, eq(subcategoria.categoriaId, categoria.id))
    .where(
      and(
        eq(categoria.nome, ref.categoria),
        eq(categoria.tipo, ref.tipo),
        eq(categoria.escopo, ref.escopo),
        eq(subcategoria.nome, ref.subcategoria),
        eq(categoria.ativo, true),
        eq(subcategoria.ativo, true),
      ),
    );
  return r ?? null;
}

export interface CategoriaComSub {
  id: string;
  nome: string;
  tipo: Tipo;
  escopo: Escopo;
  ordem: number;
  subcategorias: { id: string; nome: string }[];
}

/**
 * Cria as categorias e subcategorias iniciais que ainda não existem (nada que já existe é mexido).
 * Pode ser chamado várias vezes. Com `escopos`, só completa esses caixas.
 */
export async function garantirCategoriasPadrao(db: Db, acesso: Acesso, opcoes: { escopos?: Escopo[] } = {}): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    for (const [i, c] of CATEGORIAS_PADRAO.entries()) {
      const escopo = c.escopo ?? 'pj';
      if (opcoes.escopos && !opcoes.escopos.includes(escopo)) continue;
      await tx.insert(categoria).values({ nome: c.nome, tipo: c.tipo, escopo, ordem: i + 1 }).onConflictDoNothing();
      const [cat] = await tx
        .select()
        .from(categoria)
        .where(and(eq(categoria.nome, c.nome), eq(categoria.tipo, c.tipo), eq(categoria.escopo, escopo)));
      for (const s of c.subcategorias) {
        await tx.insert(subcategoria).values({ categoriaId: cat!.id, nome: s }).onConflictDoNothing();
      }
    }
  });
}

const CHAVE_PADRAO_VERSAO = 'categorias_padrao_versao';
/** Sobe quando CATEGORIAS_PADRAO ganha itens, para as instalações existentes receberem uma vez. */
export const VERSAO_CATEGORIAS_PADRAO = 2;

/**
 * Para instalações que já existiam: completa uma única vez (por versão) as categorias padrão novas,
 * só nos caixas que já têm categorias. O que a pessoa removeu continua removido. Devolve se rodou.
 */
export async function atualizarCategoriasPadrao(db: Db, acesso: Acesso): Promise<boolean> {
  exigir(acesso, 'financeiro', 'editar');
  const [marca] = await db.select().from(configuracao).where(eq(configuracao.chave, CHAVE_PADRAO_VERSAO));
  if (marca && Number(marca.valor) >= VERSAO_CATEGORIAS_PADRAO) return false;
  const existentes = await db.selectDistinct({ escopo: categoria.escopo }).from(categoria);
  await garantirCategoriasPadrao(db, acesso, { escopos: existentes.map((e) => e.escopo) });
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx
      .insert(configuracao)
      .values({ chave: CHAVE_PADRAO_VERSAO, valor: VERSAO_CATEGORIAS_PADRAO, status: 'preenchido', atualizadoPor: acesso.usuarioId })
      .onConflictDoUpdate({
        target: configuracao.chave,
        set: { valor: VERSAO_CATEGORIAS_PADRAO, status: 'preenchido', atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() },
      }),
  );
  return true;
}

/**
 * Cria as categorias iniciais de um caixa (PJ ou PF) que ainda não tem nenhuma, nem removida.
 * Assim o caixa nunca começa vazio e o que a pessoa tirou depois não volta. Devolve quantas criou.
 */
export async function garantirCategoriasDoEscopo(db: Db, acesso: Acesso, escopo: Escopo): Promise<number> {
  exigir(acesso, 'financeiro', 'editar');
  const [existe] = await db.select({ id: categoria.id }).from(categoria).where(eq(categoria.escopo, escopo)).limit(1);
  if (existe) return 0;
  const padrao = CATEGORIAS_PADRAO.filter((c) => (c.escopo ?? 'pj') === escopo);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    for (const [i, c] of padrao.entries()) {
      const [cat] = await tx
        .insert(categoria)
        .values({ nome: c.nome, tipo: c.tipo, escopo, ordem: i + 1 })
        .onConflictDoNothing()
        .returning({ id: categoria.id });
      if (!cat) continue;
      for (const s of c.subcategorias) {
        await tx.insert(subcategoria).values({ categoriaId: cat.id, nome: s }).onConflictDoNothing();
      }
    }
  });
  return padrao.length;
}

/** Categorias ativas, na ordem definida. Com escopo, só as do PJ ou só as do PF. */
export async function listarCategorias(db: Db, acesso: Acesso, escopo?: Escopo): Promise<CategoriaComSub[]> {
  exigir(acesso, 'financeiro', 'ver');
  const cats = await db
    .select()
    .from(categoria)
    .where(and(eq(categoria.ativo, true), escopo ? eq(categoria.escopo, escopo) : undefined))
    .orderBy(asc(categoria.ordem), asc(categoria.nome));
  const subs = await db.select().from(subcategoria).where(eq(subcategoria.ativo, true)).orderBy(asc(subcategoria.nome));
  return cats.map((c) => ({
    id: c.id,
    nome: c.nome,
    tipo: c.tipo,
    escopo: c.escopo,
    ordem: c.ordem,
    subcategorias: subs.filter((s) => s.categoriaId === c.id).map((s) => ({ id: s.id, nome: s.nome })),
  }));
}

const nomeCategoria = z.string().trim().min(1, 'Dê um nome para a categoria.').max(60, 'Nome: no máximo 60 caracteres.');
const esquemaCategoria = z.object({
  nome: nomeCategoria,
  tipo: z.enum(['receita', 'despesa'], 'Escolha se é receita ou despesa.'),
  escopo: z.enum(['pj', 'pf']).default('pj'),
});

async function nomeLivre(db: Db, nome: string, tipo: Tipo, escopo: Escopo, ignorar?: string) {
  const [existe] = await db
    .select({ id: categoria.id, ativo: categoria.ativo })
    .from(categoria)
    .where(and(sql`lower(${categoria.nome}) = lower(${nome})`, eq(categoria.tipo, tipo), eq(categoria.escopo, escopo)));
  if (existe && existe.id !== ignorar) {
    throw new Error(existe.ativo ? 'Já existe uma categoria com esse nome.' : 'Já existe uma categoria removida com esse nome. Use outro nome.');
  }
}

export async function criarCategoria(db: Db, acesso: Acesso, dados: z.input<typeof esquemaCategoria>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaCategoria, dados);
  await nomeLivre(db, d.nome, d.tipo, d.escopo);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx
      .select({ max: sql<number>`coalesce(max(${categoria.ordem}), 0)::int` })
      .from(categoria)
      .where(and(eq(categoria.tipo, d.tipo), eq(categoria.escopo, d.escopo)));
    const [c] = await tx
      .insert(categoria)
      .values({ ...d, ordem: (m?.max ?? 0) + 1 })
      .returning({ id: categoria.id });
    return c!.id;
  });
}

async function obter(db: Db, id: string) {
  const [c] = await db.select().from(categoria).where(eq(categoria.id, id));
  if (!c) throw new Error('Categoria não encontrada.');
  return c;
}

/** Renomear não mexe nos lançamentos: eles passam a mostrar o nome novo. */
export async function renomearCategoria(db: Db, acesso: Acesso, id: string, nome: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const n = validar(nomeCategoria, nome);
  const c = await obter(db, id);
  await nomeLivre(db, n, c.tipo, c.escopo, id);
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(categoria).set({ nome: n }).where(eq(categoria.id, id)));
}

/**
 * Remover tira a categoria das listas e dos formulários. Os lançamentos antigos continuam
 * com ela (nada é apagado), e ela pode voltar com "Restaurar".
 */
export async function removerCategoria(db: Db, acesso: Acesso, id: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const c = await obter(db, id);
  const [restantes] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(categoria)
    .where(and(eq(categoria.tipo, c.tipo), eq(categoria.escopo, c.escopo), eq(categoria.ativo, true)));
  if (c.ativo && (restantes?.n ?? 0) <= 1) throw new Error('Deixe pelo menos uma categoria deste tipo.');
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(categoria).set({ ativo: false }).where(eq(categoria.id, id)));
}

export async function restaurarCategoria(db: Db, acesso: Acesso, id: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await obter(db, id);
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(categoria).set({ ativo: true }).where(eq(categoria.id, id)));
}

export async function listarCategoriasRemovidas(db: Db, acesso: Acesso, escopo: Escopo) {
  exigir(acesso, 'financeiro', 'ver');
  return db
    .select({ id: categoria.id, nome: categoria.nome, tipo: categoria.tipo })
    .from(categoria)
    .where(and(eq(categoria.ativo, false), eq(categoria.escopo, escopo)))
    .orderBy(asc(categoria.nome));
}

/** Sobe ou desce uma posição entre as categorias do mesmo tipo e caixa. */
export async function moverCategoria(db: Db, acesso: Acesso, id: string, direcao: 'subir' | 'descer'): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const c = await obter(db, id);
  const irmas = await db
    .select({ id: categoria.id })
    .from(categoria)
    .where(and(eq(categoria.tipo, c.tipo), eq(categoria.escopo, c.escopo), eq(categoria.ativo, true)))
    .orderBy(asc(categoria.ordem), asc(categoria.nome));
  const ids = irmas.map((x) => x.id);
  const i = ids.indexOf(id);
  const j = direcao === 'subir' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  await executarComo(db, acesso.usuarioId, async (tx) => {
    for (const [n, cid] of ids.entries()) await tx.update(categoria).set({ ordem: n + 1 }).where(eq(categoria.id, cid));
  });
}

/**
 * Função da equipe (Iluminador, Roadie...) vira subcategoria de "Equipe", ao lado de "Equipe do show".
 * Cria se faltar (sem diferença de maiúsculas e acentos) e reativa se estiver arquivada. Renomear a função
 * cria a nova e mantém a antiga (os lançamentos antigos continuam nela). Devolve o id, ou null se a
 * categoria "Equipe" (PJ, despesa) não existe ou foi desativada.
 */
export async function garantirSubcategoriaDaFuncao(db: Db, acesso: Acesso, nome: string): Promise<string | null> {
  exigir(acesso, 'financeiro', 'editar');
  const n = validar(z.string().trim().min(1, 'Informe o nome da função.'), nome);
  const ref = CATEGORIA_EQUIPE_DO_SHOW;
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [cat] = await tx
      .select({ id: categoria.id })
      .from(categoria)
      .where(and(eq(categoria.nome, ref.categoria), eq(categoria.tipo, ref.tipo), eq(categoria.escopo, ref.escopo), eq(categoria.ativo, true)));
    if (!cat) return null;
    const subs = await tx.select().from(subcategoria).where(eq(subcategoria.categoriaId, cat.id));
    const igual = subs.find((s) => s.nome === n) ?? subs.find((s) => chaveNome(s.nome) === chaveNome(n));
    if (igual) {
      if (!igual.ativo) await tx.update(subcategoria).set({ ativo: true }).where(eq(subcategoria.id, igual.id));
      return igual.id;
    }
    const [s] = await tx.insert(subcategoria).values({ categoriaId: cat.id, nome: n }).returning({ id: subcategoria.id });
    return s!.id;
  });
}

export async function criarSubcategoria(db: Db, acesso: Acesso, categoriaId: string, nome: string): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const n = validar(z.string().trim().min(1, 'Dê um nome para a subcategoria.'), nome);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [s] = await tx.insert(subcategoria).values({ categoriaId, nome: n }).returning({ id: subcategoria.id });
    return s!.id;
  });
}

const chaveNome = (n: string) =>
  n
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();

/** Quantos lançamentos (da lixeira também) cada categoria tem: para avisar antes de juntar. */
export async function contarLancamentosPorCategoria(db: Db, acesso: Acesso): Promise<Record<string, number>> {
  exigir(acesso, 'financeiro', 'ver');
  const linhas = await db
    .select({ id: lancamento.categoriaId, n: sql<number>`count(*)::int` })
    .from(lancamento)
    .where(sql`${lancamento.categoriaId} is not null`)
    .groupBy(lancamento.categoriaId);
  return Object.fromEntries(linhas.map((l) => [l.id!, l.n]));
}

/**
 * Junta a categoria de origem na de destino e arquiva a origem. Só categorias ativas do mesmo tipo
 * e do mesmo caixa (PJ e PF nunca se misturam). Move, numa transação só: lançamentos (os da lixeira
 * também, para o restaurar continuar certo), despesas recorrentes, orçamento (se as duas têm limite,
 * soma) e subcategorias (as de mesmo nome, sem ligar para maiúscula ou acento, viram uma só).
 */
export async function juntarCategorias(db: Db, acesso: Acesso, origemId: string, destinoId: string): Promise<{ lancamentos: number }> {
  exigir(acesso, 'financeiro', 'editar');
  if (origemId === destinoId) throw new Error('Escolha duas categorias diferentes.');
  const origem = await obter(db, origemId);
  const destino = await obter(db, destinoId);
  if (categoriaDoSistema(origem.nome)) {
    throw new Error('Esta categoria é usada pelos shows e pelo sistema e não pode ser juntada a outra. Junte as outras nela.');
  }
  if (origem.tipo !== destino.tipo) {
    throw new Error('Só dá para juntar categorias do mesmo tipo (receita com receita, despesa com despesa).');
  }
  if (origem.escopo !== destino.escopo) throw new Error('Só dá para juntar categorias do mesmo caixa (PJ com PJ, PF com PF).');
  if (!origem.ativo || !destino.ativo) throw new Error('As duas categorias precisam estar ativas.');

  return executarComo(db, acesso.usuarioId, async (tx) => {
    // Subcategorias: mesmo nome vira uma só (a do destino fica); as outras mudam para o destino.
    const subsDestino = await tx.select().from(subcategoria).where(eq(subcategoria.categoriaId, destinoId));
    const porNome = new Map(subsDestino.map((s) => [chaveNome(s.nome), s]));
    const subsOrigem = await tx.select().from(subcategoria).where(eq(subcategoria.categoriaId, origemId));
    for (const s of subsOrigem) {
      const igual = porNome.get(chaveNome(s.nome));
      if (igual) {
        await tx.update(lancamento).set({ subcategoriaId: igual.id }).where(eq(lancamento.subcategoriaId, s.id));
        await tx.update(despesaModelo).set({ subcategoriaId: igual.id }).where(eq(despesaModelo.subcategoriaId, s.id));
        if (s.ativo && !igual.ativo) await tx.update(subcategoria).set({ ativo: true }).where(eq(subcategoria.id, igual.id));
        // Nada se apaga: a repetida fica desativada na categoria arquivada.
        await tx.update(subcategoria).set({ ativo: false }).where(eq(subcategoria.id, s.id));
      } else {
        await tx.update(subcategoria).set({ categoriaId: destinoId }).where(eq(subcategoria.id, s.id));
        porNome.set(chaveNome(s.nome), s);
      }
    }

    const movidos = await tx
      .update(lancamento)
      .set({ categoriaId: destinoId })
      .where(eq(lancamento.categoriaId, origemId))
      .returning({ id: lancamento.id });
    await tx.update(despesaModelo).set({ categoriaId: destinoId }).where(eq(despesaModelo.categoriaId, origemId));

    const [orcOrigem] = await tx.select().from(orcamento).where(eq(orcamento.categoriaId, origemId));
    if (orcOrigem) {
      const [orcDestino] = await tx.select().from(orcamento).where(eq(orcamento.categoriaId, destinoId));
      if (orcDestino) {
        await tx
          .update(orcamento)
          .set({ limiteMensalCentavos: orcDestino.limiteMensalCentavos + orcOrigem.limiteMensalCentavos, atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() })
          .where(eq(orcamento.categoriaId, destinoId));
        await tx.delete(orcamento).where(eq(orcamento.categoriaId, origemId));
      } else {
        await tx.update(orcamento).set({ categoriaId: destinoId }).where(eq(orcamento.categoriaId, origemId));
      }
    }

    await tx.update(categoria).set({ ativo: false }).where(eq(categoria.id, origemId));
    return { lancamentos: movidos.length };
  });
}
