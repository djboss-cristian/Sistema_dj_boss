import { ehAdministrador, tem, type Acesso } from '@djboss/core';
import { podeVerAgenda } from '@djboss/eventos';

/** Abas de Relatórios que a pessoa pode abrir, na ordem (Exportar por último). */
export function abasDeRelatorios(a: Acesso): { href: string; texto: string }[] {
  const financeiro = tem(a, 'financeiro', 'ver');
  return [
    financeiro && { href: '/relatorios', texto: 'Resumo do período' },
    financeiro && { href: '/relatorios/mes-a-mes', texto: 'Mês a mês' },
    financeiro && { href: '/relatorios/previsao', texto: 'Previsão de caixa' },
    financeiro && { href: '/relatorios/dividas', texto: 'Dívidas' },
    financeiro && { href: '/relatorios/consorcio', texto: 'Consórcio' },
    podeVerAgenda(a) && { href: '/relatorios/shows', texto: 'Shows' },
    (ehAdministrador(a) || tem(a, 'crm', 'ver')) && { href: '/relatorios/comercial', texto: 'Comercial' },
    (financeiro || podeVerAgenda(a) || tem(a, 'crm', 'ver')) && { href: '/relatorios/exportar', texto: 'Exportar' },
  ].filter((x): x is { href: string; texto: string } => Boolean(x));
}
