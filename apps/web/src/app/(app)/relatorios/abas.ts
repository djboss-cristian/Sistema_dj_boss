import { ehAdministrador, podeVerRelatorioFinanceiro, tem, type Acesso } from '@djboss/core';
import { podeVerAgenda } from '@djboss/eventos';
import { podeGerar, RELATORIOS_GERADOR } from '@djboss/relatorios';

/** Abas de Relatórios que a pessoa pode abrir, na ordem (Exportar por último). */
export function abasDeRelatorios(a: Acesso): { href: string; texto: string }[] {
  // Financeiros: Relatórios financeiros + Financeiro. Comerciais (shows, vendas, carteira): Relatórios comerciais.
  const financeiro = podeVerRelatorioFinanceiro(a);
  const comercial = tem(a, 'relatorios', 'ver');
  return [
    financeiro && { href: '/relatorios', texto: 'Resumo do período' },
    RELATORIOS_GERADOR.some((r) => podeGerar(a, r)) && { href: '/relatorios/gerador', texto: 'Gerador' },
    financeiro && { href: '/relatorios/dre-investidor', texto: 'DRE para investidor' },
    financeiro && { href: '/relatorios/semanal', texto: 'Semanal' },
    financeiro && { href: '/relatorios/mes-a-mes', texto: 'Mês a mês' },
    financeiro && { href: '/relatorios/previsao', texto: 'Previsão de caixa' },
    financeiro && { href: '/relatorios/dividas', texto: 'Dívidas' },
    financeiro && { href: '/relatorios/consorcio', texto: 'Consórcio' },
    comercial && podeVerAgenda(a) && { href: '/relatorios/shows', texto: 'Shows' },
    comercial && (ehAdministrador(a) || tem(a, 'crm', 'ver')) && { href: '/relatorios/comercial', texto: 'Comercial' },
    (financeiro || (comercial && (podeVerAgenda(a) || tem(a, 'crm', 'ver')))) && { href: '/relatorios/exportar', texto: 'Exportar' },
  ].filter((x): x is { href: string; texto: string } => Boolean(x));
}
