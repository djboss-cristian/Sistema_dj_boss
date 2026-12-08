/**
 * Gerador de relatórios: escolhe o tipo, o período e o caixa e devolve tabelas (prévia na tela, PDF e planilha
 * a partir das mesmas tabelas). Reaproveita as contas que já existem (DRE, explorar gastos, relatório de shows,
 * saldos e movimentos do Financeiro, comissão do vendedor) e só reorganiza o resultado em `Tabela[]`.
 *
 * Valores em centavos e percentuais em pontos-base; cada formato mostra do jeito certo (ver arquivos.ts).
 * O limite da prévia (200 linhas) é da tela: os arquivos levam tudo.
 */
import { inArray, sql, type SQL } from 'drizzle-orm';
import { PDFDocument } from 'pdf-lib';
import type { Db } from '@djboss/db';
import { auditoria, centroCusto, comissaoVenda, comissaoVendedor, evento, lancamentoRateio, usuario } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, podeVerRelatorioFinanceiro, tem, type Acesso } from '@djboss/core';
import { baseDaComissao, calcularComissao, type BaseComissao, type RegraComissao } from '@djboss/crm';
import { podeVerAgenda } from '@djboss/eventos';
import {
  aberturasSql,
  dre,
  explorarGastos,
  faturasAbertasSql,
  hojeEmSaoPaulo,
  mesDe,
  movimentosSql,
  somarDias,
  tiposDoEscopo,
  type Escopo,
} from '@djboss/financeiro';
import { paraPdf, paraXlsx, type Celula, type Tabela } from './arquivos';
import { linhas } from './financeiro';
import { relatorioDeShows } from './shows';

export const RELATORIOS_GERADOR = [
  'extrato',
  'balanco',
  'gastos_categoria',
  'gastos_centro',
  'dre',
  'vendas',
  'funil',
  'shows_cidade_contratante',
  'comissoes',
] as const;
export type RelatorioGerador = (typeof RELATORIOS_GERADOR)[number];

export const NOMES_GERADOR: Record<RelatorioGerador, string> = {
  extrato: 'Extrato real',
  balanco: 'Balanço do período',
  gastos_categoria: 'Gastos por categoria',
  gastos_centro: 'Gastos por centro de custo',
  dre: 'DRE',
  vendas: 'Vendas',
  funil: 'Funil e conversão',
  shows_cidade_contratante: 'Shows por cidade e por contratante',
  comissoes: 'Comissões',
};

const FINANCEIROS: readonly RelatorioGerador[] = ['extrato', 'balanco', 'gastos_categoria', 'gastos_centro', 'dre'];
const DO_CRM: readonly RelatorioGerador[] = ['vendas', 'funil', 'comissoes'];

/** Os cinco financeiros pedem Relatórios financeiros + Financeiro; os outros, Relatórios (e CRM, ou a agenda, conforme o caso). */
export function podeGerar(a: Acesso, r: RelatorioGerador): boolean {
  if (FINANCEIROS.includes(r)) return podeVerRelatorioFinanceiro(a);
  if (!tem(a, 'relatorios', 'ver')) return false;
  if (DO_CRM.includes(r)) return tem(a, 'crm', 'ver');
  return podeVerAgenda(a);
}

/** Pedido com dado inválido (relatório, caixa, período ou formato): a mensagem pode ser mostrada à pessoa. */
export class PedidoInvalido extends Error {}

export interface PedidoGerador {
  relatorio: RelatorioGerador;
  escopo: Escopo;
  /** aaaa-mm-dd */
  de: string;
  ate: string;
}

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const dataValida = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const bp = (parte: number, total: number) => (total > 0 ? Math.round((parte * 10_000) / total) : 0);
const ordemPt = (x: string, y: string) => x.localeCompare(y, 'pt-BR');

/** Só os caixas ativos do escopo (PJ ou PF): a mesma conta do saldo do Financeiro. */
const caixasDoEscopo = (escopo: Escopo, coluna: SQL) =>
  sql` and ${coluna} in (select id from caixa where ativo and tipo::text in (${sql.join(tiposDoEscopo(escopo).map((t) => sql`${t}`), sql`, `)}))`;

// ---------------------------------------------------------------------------
// Extrato real e balanço (dinheiro que de fato entrou e saiu, pela mesma fonte do Financeiro)
// ---------------------------------------------------------------------------

/**
 * Movimentos pagos com descrição. Mesmas regras do movimentosSql do Financeiro: compra no cartão não mexe no caixa
 * (quem tira o dinheiro é o pagamento da fatura); gasto de adiantamento também não (o dinheiro saiu na entrega);
 * a entrega e o acerto do adiantamento mexem na conta; pago antes do controle, cancelado e lixeira ficam de fora.
 */
function movimentosPagos(escopo: Escopo): SQL {
  return sql`
    select l.data_pagamento::text as data, l.criado_em as ordem, l.descricao, coalesce(cat.nome, '') as categoria,
      coalesce(ct.apelido, k.apelido, 'Dinheiro') as conta,
      case when l.tipo = 'receita' then l.valor_centavos else -l.valor_centavos end as valor
    from lancamento l
      left join categoria cat on cat.id = l.categoria_id
      left join conta ct on ct.id = l.conta_id
      left join cartao k on k.id = l.cartao_id
    where l.status = 'pago' and l.valor_centavos is not null and l.data_pagamento is not null
      and not l.antes_do_controle and l.apagado_em is null and l.adiantamento_id is null
      and l.tipo in ('receita', 'despesa', 'pagamento_fatura', 'transferencia')
      and not (l.tipo = 'despesa' and l.cartao_id is not null)
      ${caixasDoEscopo(escopo, sql`l.caixa_id`)}
    union all
    select l.data_pagamento::text, l.criado_em, l.descricao, '', coalesce(cd.apelido, 'Dinheiro'), l.valor_centavos
    from lancamento l left join conta cd on cd.id = l.conta_destino_id
    where l.tipo = 'transferencia' and l.status = 'pago' and l.valor_centavos is not null and l.data_pagamento is not null
      and not l.antes_do_controle and l.apagado_em is null
      ${caixasDoEscopo(escopo, sql`l.caixa_destino_id`)}
    union all
    select a.data::text, a.criado_em, 'Adiantamento: ' || a.descricao, 'Adiantamento', ct.apelido, -a.valor_centavos
    from adiantamento a join conta ct on ct.id = a.conta_id
    where a.apagado_em is null ${caixasDoEscopo(escopo, sql`a.caixa_id`)}
    union all
    select a.acerto_data::text, a.acertado_em, 'Acerto do adiantamento: ' || a.descricao, 'Adiantamento', coalesce(ct.apelido, 'Dinheiro'),
      case a.acerto_tipo when 'devolucao' then a.acerto_valor_centavos else -a.acerto_valor_centavos end
    from adiantamento a left join conta ct on ct.id = a.acerto_conta_id
    where a.apagado_em is null and a.acertado_em is not null and a.acerto_tipo is not null
      ${caixasDoEscopo(escopo, sql`a.caixa_id`)}`;
}

const reais = (centavos: number) =>
  `${centavos < 0 ? '-' : ''}R$ ${(Math.abs(centavos) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type LinhaExtrato = { data: string; descricao: string; categoria: string; conta: string; valor: string | number };

async function extrato(db: Db, p: PedidoGerador): Promise<Tabela[]> {
  const mov = movimentosPagos(p.escopo);
  const [ini] = await linhas<{ saldo: string | number }>(
    db,
    sql`select (select coalesce(sum(m.valor), 0) from (${mov}) m where m.data < ${p.de})
          + (select coalesce(sum(a.valor), 0) from (${aberturasSql()}) a where a.data <= ${p.ate}::date ${caixasDoEscopo(p.escopo, sql`a.caixa_id`)}) as saldo`,
  );
  const dados = await linhas<LinhaExtrato>(
    db,
    sql`select m.data, m.descricao, m.categoria, m.conta, m.valor from (${mov}) m
        where m.data between ${p.de} and ${p.ate} and m.valor <> 0
        order by m.data, m.ordem, m.descricao`,
  );
  const inicial = Number(ini?.saldo ?? 0);
  let saldo = inicial;
  const ls: Celula[][] = dados.map((l) => {
    const v = Number(l.valor);
    saldo += v;
    return [l.data, l.descricao, l.categoria, l.conta, v > 0 ? v : null, v < 0 ? -v : null, saldo];
  });
  return [
    {
      titulo: 'Extrato real',
      subtitulo: `${p.escopo.toUpperCase()} · ${dataBR(p.de)} a ${dataBR(p.ate)} · só pagos e recebidos · saldo inicial ${reais(inicial)} · saldo final ${reais(saldo)}`,
      colunas: [
        { titulo: 'Data', tipo: 'data' },
        { titulo: 'Descrição', tipo: 'texto' },
        { titulo: 'Categoria', tipo: 'texto' },
        { titulo: 'Conta ou cartão', tipo: 'texto' },
        { titulo: 'Entrada', tipo: 'reais' },
        { titulo: 'Saída', tipo: 'reais' },
        { titulo: 'Saldo', tipo: 'reais' },
      ],
      linhas: ls,
    },
  ];
}


async function balanco(db: Db, p: PedidoGerador): Promise<Tabela[]> {
  type L = { nome: string; inicial: string | number; entradas: string | number; saidas: string | number; prev_entradas: string | number; prev_saidas: string | number };
  const r = await linhas<L>(
    db,
    sql`select c.nome,
          coalesce((select sum(a.valor) from (${aberturasSql()}) a where a.caixa_id = c.id and a.data <= ${p.ate}::date), 0)
            + coalesce(sum(m.valor) filter (where m.status = 'pago' and m.data_pagamento < ${p.de}::date), 0) as inicial,
          coalesce(sum(m.valor) filter (where m.status = 'pago' and m.data_pagamento between ${p.de}::date and ${p.ate}::date and m.valor > 0), 0) as entradas,
          coalesce(-sum(m.valor) filter (where m.status = 'pago' and m.data_pagamento between ${p.de}::date and ${p.ate}::date and m.valor < 0), 0) as saidas,
          coalesce(sum(m.valor) filter (where m.status = 'previsto' and m.vencimento <= ${p.ate}::date and m.valor > 0), 0) as prev_entradas,
          coalesce(-sum(m.valor) filter (where m.status = 'previsto' and m.vencimento <= ${p.ate}::date and m.valor < 0), 0)
            + coalesce((select sum(f.total) from (${faturasAbertasSql()}) f where f.caixa_id = c.id and f.vencimento <= ${p.ate}::date), 0) as prev_saidas
        from caixa c left join (${movimentosSql()}) m on m.caixa_id = c.id
        where c.ativo ${caixasDoEscopo(p.escopo, sql`c.id`)}
        group by c.id, c.nome, c.criado_em
        order by c.criado_em`,
  );
  const ls = r
    .map((x) => {
      const [inicial, entradas, saidas, pe, ps] = [x.inicial, x.entradas, x.saidas, x.prev_entradas, x.prev_saidas].map(Number) as [number, number, number, number, number];
      return { nome: x.nome, inicial, entradas, saidas, final: inicial + entradas - saidas, pe, ps };
    })
    .filter((x) => x.inicial || x.entradas || x.saidas || x.pe || x.ps);
  const linhasTabela: Celula[][] = ls.map((x) => [x.nome, x.inicial, x.entradas, x.saidas, x.final, x.pe, x.ps]);
  if (ls.length > 1) {
    const s = (f: (x: (typeof ls)[number]) => number) => ls.reduce((t, x) => t + f(x), 0);
    linhasTabela.push(['Total', s((x) => x.inicial), s((x) => x.entradas), s((x) => x.saidas), s((x) => x.final), s((x) => x.pe), s((x) => x.ps)]);
  }
  return [
    {
      titulo: 'Balanço do período',
      subtitulo: `${p.escopo.toUpperCase()} · ${dataBR(p.de)} a ${dataBR(p.ate)} · previsto em aberto: o que vence até ${dataBR(p.ate)} e ainda não foi pago (inclui faturas de cartão)`,
      colunas: [
        { titulo: 'Caixa', tipo: 'texto' },
        { titulo: 'Saldo inicial', tipo: 'reais' },
        { titulo: 'Entradas', tipo: 'reais' },
        { titulo: 'Saídas', tipo: 'reais' },
        { titulo: 'Saldo final', tipo: 'reais' },
        { titulo: 'Entradas previstas', tipo: 'reais' },
        { titulo: 'Saídas previstas', tipo: 'reais' },
      ],
      linhas: linhasTabela,
    },
  ];
}

// ---------------------------------------------------------------------------
// Gastos
// ---------------------------------------------------------------------------

const COLUNAS_GASTOS = (primeira: string): Tabela['colunas'] => [
  { titulo: primeira, tipo: 'texto' },
  { titulo: 'Total', tipo: 'reais' },
  { titulo: '% do total', tipo: 'percentual' },
  { titulo: 'Quantidade', tipo: 'numero' },
];

function tabelaDeGastos(titulo: string, primeira: string, p: PedidoGerador, grupos: Map<string, { total: number; qtd: number }>): Tabela {
  const total = [...grupos.values()].reduce((s, g) => s + g.total, 0);
  const ordenados = [...grupos.entries()].sort(([nx, x], [ny, y]) => y.total - x.total || ordemPt(nx, ny));
  return {
    titulo,
    subtitulo: `${p.escopo.toUpperCase()} · ${dataBR(p.de)} a ${dataBR(p.ate)} · pagos e previstos, pela data do movimento`,
    colunas: COLUNAS_GASTOS(primeira),
    linhas: ordenados.map(([nome, g]) => [nome, g.total, bp(g.total, total), g.qtd]),
  };
}

async function gastosPorCategoria(db: Db, a: Acesso, p: PedidoGerador): Promise<Tabela[]> {
  const r = await explorarGastos(db, a, { de: p.de, ate: p.ate, escopo: p.escopo });
  const grupos = new Map<string, { total: number; qtd: number }>();
  for (const i of r.itens) {
    const g = grupos.get(i.categoria) ?? { total: 0, qtd: 0 };
    g.total += i.valorCentavos;
    g.qtd += 1;
    grupos.set(i.categoria, g);
  }
  return [tabelaDeGastos('Gastos por categoria', 'Categoria', p, grupos)];
}

async function gastosPorCentro(db: Db, a: Acesso, p: PedidoGerador): Promise<Tabela[]> {
  const r = await explorarGastos(db, a, { de: p.de, ate: p.ate, escopo: p.escopo });
  const ids = r.itens.map((i) => i.id);
  const partes: { lancamentoId: string; eventoId: string | null; centroCustoId: string | null; valorCentavos: number }[] = [];
  for (let i = 0; i < ids.length; i += 2000) {
    partes.push(
      ...(await db
        .select({ lancamentoId: lancamentoRateio.lancamentoId, eventoId: lancamentoRateio.eventoId, centroCustoId: lancamentoRateio.centroCustoId, valorCentavos: lancamentoRateio.valorCentavos })
        .from(lancamentoRateio)
        .where(inArray(lancamentoRateio.lancamentoId, ids.slice(i, i + 2000)))),
    );
  }
  const nomesCentros = new Map((await db.select({ id: centroCusto.id, nome: centroCusto.nome }).from(centroCusto)).map((c) => [c.id, c.nome]));
  const nomesShows = new Map((await db.select({ id: evento.id, nome: evento.nome }).from(evento)).map((e) => [e.id, e.nome]));
  const nomeDe = (eventoId: string | null, centroId: string | null) =>
    eventoId ? `Show: ${nomesShows.get(eventoId) ?? 'sem nome'}` : centroId ? (nomesCentros.get(centroId) ?? 'Centro de custo') : 'Sem centro de custo';

  const porLancamento = new Map<string, typeof partes>();
  for (const x of partes) porLancamento.set(x.lancamentoId, [...(porLancamento.get(x.lancamentoId) ?? []), x]);
  const grupos = new Map<string, { total: number; qtd: number }>();
  const somar = (nome: string, valor: number) => {
    const g = grupos.get(nome) ?? { total: 0, qtd: 0 };
    g.total += valor;
    g.qtd += 1;
    grupos.set(nome, g);
  };
  for (const i of r.itens) {
    const doRateio = porLancamento.get(i.id);
    if (doRateio?.length) for (const x of doRateio) somar(nomeDe(x.eventoId, x.centroCustoId), x.valorCentavos);
    else somar(nomeDe(i.eventoId, i.centroCustoId), i.valorCentavos);
  }
  return [tabelaDeGastos('Gastos por centro de custo', 'Centro de custo', p, grupos)];
}

// ---------------------------------------------------------------------------
// DRE
// ---------------------------------------------------------------------------

async function demonstracao(db: Db, a: Acesso, p: PedidoGerador): Promise<Tabela[]> {
  const d = await dre(db, a, { escopo: p.escopo, de: mesDe(p.de), ate: mesDe(p.ate) });
  const grupo = (nome: string, ls: { nome: string; totalCentavos: number }[], sinal: 1 | -1): Celula[][] => ls.map((l) => [nome, l.nome, sinal * l.totalCentavos]);
  const mesAno = (x: string) => `${x.slice(5, 7)}/${x.slice(0, 4)}`;
  // Período sem receita, custo nem despesa: sem linhas (os totais seriam todos zero).
  const vazio = !d.receitas.length && !d.custos.length && !d.despesas.length;
  return [
    {
      titulo: `DRE ${p.escopo.toUpperCase()}`,
      subtitulo: `Competência de ${mesAno(p.de)} a ${mesAno(p.ate)}${d.margemBp != null ? ` · margem ${(d.margemBp / 100).toFixed(1).replace('.', ',')}%` : ''}${d.semValor ? ` · ${d.semValor} despesa(s) sem valor fora dos totais` : ''}`,
      colunas: [
        { titulo: 'Grupo', tipo: 'texto' },
        { titulo: 'Categoria', tipo: 'texto' },
        { titulo: 'Valor', tipo: 'reais' },
      ],
      linhas: vazio ? [] : [
        ...grupo('Receitas', d.receitas, 1),
        ['Receitas', 'Total de receitas', d.receitasCentavos],
        ...grupo('Custos dos shows', d.custos, -1),
        ['Custos dos shows', 'Total de custos', -d.custosCentavos],
        ['Resultado bruto', '', d.resultadoBrutoCentavos],
        ...grupo('Despesas', d.despesas, -1),
        ['Despesas', 'Total de despesas', -d.despesasCentavos],
        ['Resultado do período', '', d.resultadoCentavos],
      ],
    },
  ];
}

// ---------------------------------------------------------------------------
// Comercial: vendas, funil, comissões e shows
// ---------------------------------------------------------------------------

/** Regras de comissão: o padrão de cada vendedor e o ajuste de cada venda. */
async function regrasDeComissao(db: Db) {
  const padroes = new Map((await db.select().from(comissaoVendedor)).map((x) => [x.usuarioId, { forma: x.forma, valor: x.valor } as RegraComissao]));
  const ajustes = new Map((await db.select().from(comissaoVenda)).map((x) => [x.eventoId, x]));
  return (vendedorId: string | null, e: { id: string; cache: number | null; ajuda: number }) => {
    const ajuste = ajustes.get(e.id);
    const padrao = (vendedorId && padroes.get(vendedorId)) || ({ forma: 'percentual', valor: 0 } as RegraComissao);
    const regra: RegraComissao = ajuste?.forma != null && ajuste.valor != null ? { forma: ajuste.forma, valor: ajuste.valor } : padrao;
    // Base: cachê artístico (valor total − ajuda de custo) por padrão; "valor total" só onde o dono mudou (pendências 34, 40 e 41).
    const base: BaseComissao = ajuste?.base ?? 'artistico';
    const baseCentavos = baseDaComissao(e.cache ?? 0, e.ajuda, base);
    return { baseCentavos, comissaoCentavos: calcularComissao(regra, baseCentavos) };
  };
}

/** Quem não é administrador vê só a própria carteira. */
const daCarteira = (a: Acesso, coluna: SQL) => (ehAdministrador(a) ? sql`` : sql` and ${coluna} = ${a.usuarioId}`);

async function vendas(db: Db, a: Acesso, p: PedidoGerador): Promise<Tabela[]> {
  type L = { titulo: string; valor: string | number | null; evento_id: string | null; contratante: string; vendedor_id: string | null; vendedor: string | null; fechado_em: string; show: string | null; cache: string | number | null; ajuda: string | number | null };
  const r = await linhas<L>(
    db,
    sql`select * from (
          select n.titulo, n.valor_centavos as valor, n.evento_id, cl.nome as contratante, cl.carteira_vendedor_id as vendedor_id, u.nome as vendedor,
                 (select max((h.criado_em at time zone 'America/Sao_Paulo')::date)::text from negociacao_historico h
                   where h.negociacao_id = n.id and h.tipo = 'etapa' and h.para = 'fechado') as fechado_em,
                 e.nome as show, e.cache_centavos as cache, e.ajuda_custo_centavos as ajuda
          from negociacao n
            join cliente cl on cl.id = n.cliente_id
            left join usuario u on u.id = cl.carteira_vendedor_id
            left join evento e on e.id = n.evento_id and e.apagado_em is null
          where n.etapa = 'fechado' and n.apagado_em is null ${daCarteira(a, sql`cl.carteira_vendedor_id`)}
        ) v
        where v.fechado_em between ${p.de} and ${p.ate}
        order by v.fechado_em, v.titulo`,
  );
  const comissao = await regrasDeComissao(db);
  return [
    {
      titulo: 'Vendas',
      subtitulo: `Negociações fechadas de ${dataBR(p.de)} a ${dataBR(p.ate)} · comissão sobre o cachê artístico, salvo ajuste na venda`,
      colunas: [
        { titulo: 'Data de fechamento', tipo: 'data' },
        { titulo: 'Show', tipo: 'texto' },
        { titulo: 'Contratante', tipo: 'texto' },
        { titulo: 'Vendedor', tipo: 'texto' },
        { titulo: 'Valor', tipo: 'reais' },
        { titulo: 'Comissão', tipo: 'reais' },
      ],
      linhas: r.map((l) => [
        l.fechado_em,
        l.show ?? l.titulo,
        l.contratante,
        l.vendedor ?? '',
        l.cache != null ? Number(l.cache) : l.valor != null ? Number(l.valor) : null,
        l.evento_id && l.cache != null ? comissao(l.vendedor_id, { id: l.evento_id, cache: Number(l.cache), ajuda: Number(l.ajuda ?? 0) }).comissaoCentavos : null,
      ]),
    },
  ];
}

const ETAPAS_FUNIL = ['Lead', 'Qualificado', 'Proposta', 'Negociação', 'Fechado'] as const;

/**
 * Cada etapa conta as negociações que chegaram nela ou além, no período (nascer conta como "Lead"; mover a etapa conta nela).
 * A conversão é a quantidade da próxima etapa ÷ a desta. "Perdido" fica à parte, sem conversão.
 */
async function funil(db: Db, a: Acesso, p: PedidoGerador): Promise<Tabela[]> {
  const ini = p.de;
  const fim = somarDias(p.ate, 1);
  type L = { valor: string | number; nivel: string | number | null; perdido: boolean | string };
  const r = await linhas<L>(
    db,
    sql`select coalesce(n.valor_centavos, 0) as valor, max(e.nivel) as nivel, bool_or(e.perdido) as perdido
        from negociacao n
          join cliente cl on cl.id = n.cliente_id
          join (
            select n2.id as negociacao_id, 0 as nivel, false as perdido from negociacao n2
              where (n2.criado_em at time zone 'America/Sao_Paulo')::date >= ${ini}::date and (n2.criado_em at time zone 'America/Sao_Paulo')::date < ${fim}::date
            union all
            select h.negociacao_id,
                   case h.para when 'lead' then 0 when 'qualificado' then 1 when 'proposta' then 2 when 'negociacao' then 3 when 'fechado' then 4 end,
                   h.para = 'perdido'
              from negociacao_historico h
              where h.tipo = 'etapa' and h.para is not null and (h.criado_em at time zone 'America/Sao_Paulo')::date >= ${ini}::date and (h.criado_em at time zone 'America/Sao_Paulo')::date < ${fim}::date
          ) e on e.negociacao_id = n.id
        where n.apagado_em is null ${daCarteira(a, sql`cl.carteira_vendedor_id`)}
        group by n.id, n.valor_centavos`,
  );
  const negociacoes = r.map((x) => ({ valor: Number(x.valor), nivel: x.nivel == null ? null : Number(x.nivel), perdido: x.perdido === true || String(x.perdido) === 't' }));
  const etapas = ETAPAS_FUNIL.map((nome, i) => {
    const alcancaram = negociacoes.filter((n) => n.nivel != null && n.nivel >= i);
    return { nome, qtd: alcancaram.length, valor: alcancaram.reduce((s, n) => s + n.valor, 0) };
  });
  const perdidas = negociacoes.filter((n) => n.perdido);
  const ls: Celula[][] = etapas.map((e, i) => {
    const proxima = etapas[i + 1];
    return [e.nome, e.qtd, e.valor, proxima && e.qtd > 0 ? Math.round((proxima.qtd * 10_000) / e.qtd) : null];
  });
  const vazio = negociacoes.length === 0;
  return [
    {
      titulo: 'Funil e conversão',
      subtitulo: `${dataBR(p.de)} a ${dataBR(p.ate)} · cada etapa conta quem chegou nela ou além · valor proposto na negociação`,
      colunas: [
        { titulo: 'Etapa', tipo: 'texto' },
        { titulo: 'Quantidade', tipo: 'numero' },
        { titulo: 'Valor', tipo: 'reais' },
        { titulo: 'Conversão para a próxima etapa', tipo: 'percentual' },
      ],
      linhas: vazio ? [] : [...ls, ['Perdido', perdidas.length, perdidas.reduce((s, n) => s + n.valor, 0), null]],
    },
  ];
}

/** Por vendedor (dono da carteira do cliente, ou o vendedor do show sem cliente), pelos shows confirmados do período. */
async function comissoes(db: Db, a: Acesso, p: PedidoGerador): Promise<Tabela[]> {
  type L = { id: string; vendedor_id: string | null; cache: string | number | null; ajuda: string | number };
  const r = await linhas<L>(
    db,
    sql`select e.id, case when e.cliente_id is null then e.vendedor_id else cl.carteira_vendedor_id end as vendedor_id,
               e.cache_centavos as cache, e.ajuda_custo_centavos as ajuda
        from evento e left join cliente cl on cl.id = e.cliente_id
        where e.status = 'verde' and not e.sem_financeiro and e.apagado_em is null and e.data between ${p.de}::date and ${p.ate}::date`,
  );
  const vendidos = r.filter((x) => x.vendedor_id && (ehAdministrador(a) || x.vendedor_id === a.usuarioId));
  const nomes = new Map((await db.select({ id: usuario.id, nome: usuario.nome }).from(usuario)).map((u) => [u.id, u.nome]));
  const calcular = await regrasDeComissao(db);
  const porVendedor = new Map<string, { shows: number; base: number; comissao: number }>();
  for (const x of vendidos) {
    const c = calcular(x.vendedor_id, { id: x.id, cache: x.cache == null ? null : Number(x.cache), ajuda: Number(x.ajuda) });
    const g = porVendedor.get(x.vendedor_id!) ?? { shows: 0, base: 0, comissao: 0 };
    g.shows += 1;
    g.base += c.baseCentavos;
    g.comissao += c.comissaoCentavos;
    porVendedor.set(x.vendedor_id!, g);
  }
  const ordenados = [...porVendedor.entries()]
    .map(([id, g]) => ({ nome: nomes.get(id) ?? 'Sem nome', ...g }))
    .sort((x, y) => y.comissao - x.comissao || ordemPt(x.nome, y.nome));
  return [
    {
      titulo: 'Comissões',
      subtitulo: `Shows confirmados de ${dataBR(p.de)} a ${dataBR(p.ate)}, pela data do show · base: cachê artístico (valor total menos ajuda de custo), salvo ajuste na venda`,
      colunas: [
        { titulo: 'Vendedor', tipo: 'texto' },
        { titulo: 'Shows', tipo: 'numero' },
        { titulo: 'Base', tipo: 'reais' },
        { titulo: 'Comissão', tipo: 'reais' },
      ],
      linhas: ordenados.map((g) => [g.nome, g.shows, g.base, g.comissao]),
    },
  ];
}

async function showsPorCidadeEContratante(db: Db, a: Acesso, p: PedidoGerador): Promise<Tabela[]> {
  const r = await relatorioDeShows(db, a, { de: p.de, ate: p.ate });
  const tabela = (titulo: string, primeira: string, grupos: { nome: string; quantidade: number; cacheCentavos: number | null }[]): Tabela => ({
    titulo,
    subtitulo: `${dataBR(p.de)} a ${dataBR(p.ate)} · só os shows confirmados${r.comValores ? '' : ' · sem valores (sem acesso ao Financeiro)'}`,
    colunas: [
      { titulo: primeira, tipo: 'texto' },
      { titulo: 'Shows', tipo: 'numero' },
      { titulo: 'Total', tipo: 'reais' },
      { titulo: 'Ticket médio', tipo: 'reais' },
    ],
    linhas: grupos.map((g) => [g.nome, g.quantidade, g.cacheCentavos, g.cacheCentavos == null || !g.quantidade ? null : Math.round(g.cacheCentavos / g.quantidade)]),
  });
  return [tabela('Shows por cidade', 'Cidade', r.porCidade), tabela('Shows por contratante', 'Contratante', r.porContratante)];
}

// ---------------------------------------------------------------------------
// Entradas públicas
// ---------------------------------------------------------------------------

export async function gerarRelatorio(db: Db, a: Acesso, d: PedidoGerador): Promise<Tabela[]> {
  if (!(RELATORIOS_GERADOR as readonly string[]).includes(d.relatorio)) throw new PedidoInvalido('Escolha o relatório.');
  if (!podeGerar(a, d.relatorio)) throw new AcessoNegado();
  if (d.escopo !== 'pj' && d.escopo !== 'pf') throw new PedidoInvalido('Caixa inválido.');
  if (!dataValida(d.de) || !dataValida(d.ate) || d.ate < d.de) throw new PedidoInvalido('Período inválido.');
  switch (d.relatorio) {
    case 'extrato':
      return extrato(db, d);
    case 'balanco':
      return balanco(db, d);
    case 'gastos_categoria':
      return gastosPorCategoria(db, a, d);
    case 'gastos_centro':
      return gastosPorCentro(db, a, d);
    case 'dre':
      return demonstracao(db, a, d);
    case 'vendas':
      return vendas(db, a, d);
    case 'funil':
      return funil(db, a, d);
    case 'comissoes':
      return comissoes(db, a, d);
    case 'shows_cidade_contratante':
      return showsPorCidadeEContratante(db, a, d);
  }
}

export const FORMATOS_GERADOR = ['pdf', 'xlsx'] as const;
export type FormatoGerador = (typeof FORMATOS_GERADOR)[number];

export interface ArquivoGerado {
  nome: string;
  tipoMime: string;
  bytes: Uint8Array;
}

/** Um PDF por tabela, com as páginas juntas num arquivo só. */
export async function pdfDeTabelas(tabelas: Tabela[], geradoEm: string, titulo?: string): Promise<Uint8Array> {
  const unico = await PDFDocument.create();
  for (const t of tabelas) {
    const parte = await PDFDocument.load(await paraPdf(t, geradoEm));
    for (const pagina of await unico.copyPages(parte, parte.getPageIndices())) unico.addPage(pagina);
  }
  unico.setTitle(titulo ?? tabelas[0]?.titulo ?? 'Relatório');
  unico.setCreator('DJ Boss Sistema');
  unico.setProducer('DJ Boss Sistema');
  return unico.save();
}

/** Gera o arquivo (PDF ou planilha) com tudo, sem o limite da prévia, e registra na auditoria. */
export async function baixarRelatorio(db: Db, a: Acesso, p: PedidoGerador & { formato: FormatoGerador }): Promise<ArquivoGerado> {
  if (!(FORMATOS_GERADOR as readonly string[]).includes(p.formato)) throw new PedidoInvalido('Escolha o formato.');
  const tabelas = await gerarRelatorio(db, a, p);
  const hoje = hojeEmSaoPaulo();
  const bytes = p.formato === 'pdf' ? await pdfDeTabelas(tabelas, hoje) : await paraXlsx(tabelas);
  const nome = `relatorio-${p.relatorio}-${p.escopo}-${p.de}-a-${p.ate}.${p.formato}`;
  await executarComo(db, a.usuarioId, (tx) =>
    tx.insert(auditoria).values({
      usuarioId: a.usuarioId,
      tabela: 'exportacao',
      registroId: `gerador:${p.relatorio}`,
      acao: 'EXPORTAR',
      depois: { formato: p.formato, arquivo: nome, linhas: tabelas.reduce((s, t) => s + t.linhas.length, 0), escopo: p.escopo, de: p.de, ate: p.ate },
    }),
  );
  return {
    nome,
    tipoMime: p.formato === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    bytes,
  };
}
