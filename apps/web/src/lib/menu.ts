import type { ItemMenu } from '@djboss/core';

/** Registro central do menu principal (rótulos/rotas/grupo). Permissão continua no core (`itensDoMenu`). */
export type ItemMenuWeb = {
  chave: ItemMenu;
  texto: string;
  href: string;
  grupo: 'operacao' | 'sistema';
};

export const ITENS_MENU: Record<ItemMenu, ItemMenuWeb> = {
  painel: { chave: 'painel', texto: 'Painel do dia', href: '/', grupo: 'operacao' },
  eventos: { chave: 'eventos', texto: 'Agenda', href: '/eventos', grupo: 'operacao' },
  crm: { chave: 'crm', texto: 'CRM', href: '/crm', grupo: 'operacao' },
  financeiro: { chave: 'financeiro', texto: 'Financeiro', href: '/financeiro', grupo: 'operacao' },
  producao: { chave: 'producao', texto: 'Produção', href: '/producao', grupo: 'operacao' },
  relatorios: { chave: 'relatorios', texto: 'Relatórios', href: '/relatorios', grupo: 'operacao' },
  assistente: { chave: 'assistente', texto: 'Assistente', href: '/assistente', grupo: 'operacao' },
  pessoas: { chave: 'pessoas', texto: 'Pessoas', href: '/pessoas', grupo: 'operacao' },
  configuracao: { chave: 'configuracao', texto: 'Configuração', href: '/configuracao', grupo: 'sistema' },
  usuarios: { chave: 'usuarios', texto: 'Usuários', href: '/usuarios', grupo: 'sistema' },
  lixeira: { chave: 'lixeira', texto: 'Lixeira', href: '/lixeira', grupo: 'sistema' },
};

/** Ordem de exibição do menu principal (operação primeiro, sistema ao final). */
export const ORDEM_MENU: ItemMenu[] = [
  'painel',
  'eventos',
  'crm',
  'financeiro',
  'producao',
  'relatorios',
  'assistente',
  'pessoas',
  'configuracao',
  'usuarios',
  'lixeira',
];
