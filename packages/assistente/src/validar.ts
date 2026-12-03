import { z } from 'zod';
import { esquemaCriterios as esquemaCriteriosCrm } from '@djboss/crm';

// Eventos: de, ate, status, cidade, pessoaId
export const esquemaFiltrosEventos = z.object({
  de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inicial inválida.').optional(),
  ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data final inválida.').optional(),
  status: z.enum(['verde', 'amarelo', 'cinza']).optional(),
  cidade: z.string().trim().max(100).optional(),
  pessoaId: z.string().uuid().optional(),
}).strip();

// Financeiro: mes, de, ate, escopo, caixaId, tipo, status, busca
export const esquemaFiltrosFinanceiro = z.object({
  mes: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Mês inválido.').optional(),
  de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inicial inválida.').optional(),
  ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data final inválida.').optional(),
  escopo: z.enum(['pj', 'pf']).optional(),
  caixaId: z.string().uuid().optional(),
  tipo: z.enum(['receita', 'despesa', 'transferencia', 'pagamento_fatura']).optional(),
  status: z.enum(['previsto', 'pago', 'atrasado', 'pendente_valor', 'cancelado']).optional(),
  busca: z.string().trim().max(100).optional(),
}).strip();

export type FiltrosEventosValidados = z.infer<typeof esquemaFiltrosEventos>;
export type FiltrosFinanceiroValidados = z.infer<typeof esquemaFiltrosFinanceiro>;

export function validarFiltros(modulo: 'crm' | 'eventos' | 'financeiro', filtros: unknown) {
  if (modulo === 'crm') {
    const r = esquemaCriteriosCrm.safeParse(filtros);
    if (!r.success) throw new Error(`Filtros de CRM inválidos: ${r.error.issues.map(i => i.message).join(', ')}`);
    return r.data;
  }
  if (modulo === 'eventos') {
    const r = esquemaFiltrosEventos.safeParse(filtros);
    if (!r.success) throw new Error(`Filtros de Agenda inválidos: ${r.error.issues.map(i => i.message).join(', ')}`);
    if (!r.data.de && !r.data.ate && !r.data.status && !r.data.cidade && !r.data.pessoaId) {
       // Permitir busca vazia? Melhor exigir ao menos algo ou definir default
    }
    return r.data;
  }
  if (modulo === 'financeiro') {
    const r = esquemaFiltrosFinanceiro.safeParse(filtros);
    if (!r.success) throw new Error(`Filtros de Financeiro inválidos: ${r.error.issues.map(i => i.message).join(', ')}`);
    return r.data;
  }
  throw new Error('Módulo desconhecido.');
}
