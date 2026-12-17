/** Fonte única das abas do Financeiro. Ordem padrão por grupo; a ordem por pessoa fica salva nas preferências. */
export type GrupoAbaFinanceiro = {
  id: string;
  titulo: string;
  descricao: string;
  abas: { chave: string; href: string; texto: string; atalho?: string }[];
};

export const GRUPOS_FINANCEIRO: GrupoAbaFinanceiro[] = [
  {
    id: 'lancar',
    titulo: 'Lançar',
    descricao: 'Entrada rápida de dados',
    abas: [
      { chave: 'novo', href: '/financeiro/novo', texto: 'Novo lançamento', atalho: 'N' },
      { chave: 'cupons', href: '/financeiro/cupons', texto: 'Para confirmar', atalho: 'C' },
      { chave: 'reembolsos', href: '/financeiro/reembolsos', texto: 'A reembolsar' },
      { chave: 'adiantamentos', href: '/financeiro/adiantamentos', texto: 'Adiantamentos' },
            { chave: 'pagamento-funcionario', href: '/financeiro/pagamento-funcionario', texto: 'Pagamento de funcionário' },
      { chave: 'repasse-artista', href: '/financeiro/repasse-artista', texto: 'Repasses de artista' },
    ],
  },
  {
    id: 'acompanhar',
    titulo: 'Acompanhar',
    descricao: 'Visão do dia a dia',
    abas: [
      { chave: 'visao', href: '/financeiro', texto: 'Visão geral' },
      { chave: 'lancamentos', href: '/financeiro/lancamentos', texto: 'Lançamentos' },
      { chave: 'recebimentos', href: '/financeiro/recebimentos', texto: 'Recebimentos' },
      { chave: 'cartoes', href: '/financeiro/cartoes', texto: 'Cartões e faturas' },
      { chave: 'despesas-fixas', href: '/financeiro/despesas-fixas', texto: 'Despesas fixas' },
      { chave: 'ajustes', href: '/financeiro/ajustes', texto: 'Ajustes e juros' },
    ],
  },
  {
    id: 'rotina',
    titulo: 'Rotina',
    descricao: 'Conciliação e verificação',
    abas: [
      { chave: 'conciliacao', href: '/financeiro/conciliacao', texto: 'Conciliação' },
      { chave: 'fechamento', href: '/financeiro/fechamento', texto: 'Fechamento mensal' },
      { chave: 'pendencias', href: '/financeiro/pendencias', texto: 'Pendências' },
      { chave: 'bancos', href: '/financeiro/bancos', texto: 'Bancos' },
      { chave: 'regras', href: '/financeiro/regras', texto: 'Regras' },
    ],
  },
  {
    id: 'analisar',
    titulo: 'Analisar',
    descricao: 'Relatórios e insights',
    abas: [
      { chave: 'fluxo', href: '/financeiro/fluxo', texto: 'Fluxo de caixa' },
      { chave: 'orcamento', href: '/financeiro/orcamento', texto: 'Orçamento' },
      { chave: 'dre', href: '/financeiro/dre', texto: 'DRE' },
      { chave: 'saude', href: '/financeiro/saude', texto: 'Saúde do caixa' },
      { chave: 'saude-financeira', href: '/financeiro/saude-financeira', texto: 'Saúde financeira e score' },
      { chave: 'metas', href: '/financeiro/metas', texto: 'Metas' },
      { chave: 'explorar', href: '/financeiro/explorar', texto: 'Explorar gastos' },
    ],
  },
  {
    id: 'configurar',
    titulo: 'Configurar',
    descricao: 'Setup do financeiro',
    abas: [
      { chave: 'cadastros', href: '/financeiro/cadastros', texto: 'Contas e cartões' },
      { chave: 'categorias', href: '/financeiro/categorias', texto: 'Categorias' },
    ],
  },
];

export const ABAS_FINANCEIRO = GRUPOS_FINANCEIRO.flatMap((g) => g.abas);

export type ChaveAba = (typeof ABAS_FINANCEIRO)[number]['chave'];
export const CHAVES_ABAS = ABAS_FINANCEIRO.map((a) => a.chave) as ChaveAba[];
export const PREF_ABAS = 'financeiro.abas';
export const PREF_QUADRO_METAS = 'painel.quadroMetas';
