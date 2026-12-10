/** Abas do Financeiro, na ordem padrão. A ordem de cada pessoa fica salva nas preferências. */
export const ABAS_FINANCEIRO = [
  { chave: 'visao', href: '/financeiro', texto: 'Visão geral' },
  { chave: 'lancamentos', href: '/financeiro/lancamentos', texto: 'Lançamentos' },
  // Cupons enviados pelo celular esperando o ok. Só para quem edita o Financeiro; o layout soma a contagem.
  { chave: 'cupons', href: '/financeiro/cupons', texto: 'Para confirmar' },
  // Despesas pagas por uma pessoa do próprio bolso, esperando o reembolso.
  { chave: 'reembolsos', href: '/financeiro/reembolsos', texto: 'A reembolsar' },
  // Dinheiro entregue para viagem: gastos, saldo e acerto.
  { chave: 'adiantamentos', href: '/financeiro/adiantamentos', texto: 'Adiantamentos' },
  { chave: 'pagamento-funcionario', href: '/financeiro/pagamento-funcionario', texto: 'Pagamento de funcionário' },
  { chave: 'recebimentos', href: '/financeiro/recebimentos', texto: 'Recebimentos' },
  { chave: 'despesas-fixas', href: '/financeiro/despesas-fixas', texto: 'Despesas fixas' },
  { chave: 'ajustes', href: '/financeiro/ajustes', texto: 'Ajustes e juros' },
  { chave: 'fluxo', href: '/financeiro/fluxo', texto: 'Fluxo de caixa' },
  { chave: 'orcamento', href: '/financeiro/orcamento', texto: 'Orçamento' },
  { chave: 'cadastros', href: '/financeiro/cadastros', texto: 'Contas e cartões' },
  { chave: 'cartoes', href: '/financeiro/cartoes', texto: 'Cartões e faturas' },
  { chave: 'categorias', href: '/financeiro/categorias', texto: 'Categorias' },
  { chave: 'regras', href: '/financeiro/regras', texto: 'Regras' },
  { chave: 'explorar', href: '/financeiro/explorar', texto: 'Explorar gastos' },
  { chave: 'dre', href: '/financeiro/dre', texto: 'DRE' },
  { chave: 'saude', href: '/financeiro/saude', texto: 'Saúde do caixa' },
  { chave: 'metas', href: '/financeiro/metas', texto: 'Metas' },
  { chave: 'bancos', href: '/financeiro/bancos', texto: 'Bancos' },
  { chave: 'conciliacao', href: '/financeiro/conciliacao', texto: 'Conciliação' },
  { chave: 'fechamento', href: '/financeiro/fechamento', texto: 'Fechamento mensal' },
] as const;

export type ChaveAba = (typeof ABAS_FINANCEIRO)[number]['chave'];
export const CHAVES_ABAS = ABAS_FINANCEIRO.map((a) => a.chave) as ChaveAba[];
export const PREF_ABAS = 'financeiro.abas';
export const PREF_QUADRO_METAS = 'painel.quadroMetas';
