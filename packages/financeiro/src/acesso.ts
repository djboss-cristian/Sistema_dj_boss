/**
 * Guarda de acesso ao Financeiro respeitando a regra do vendedor:
 * - Vendedor pode acessar Financeiro PESSOAL (PF) quando tem permissão 'financeiro'.
 * - Vendedor NÃO acessa Financeiro PJ (caixas operacional_pj/reserva).
 * - Relatórios financeiros continuam bloqueados para vendedor (já tratado em @djboss/core).
 *
 * Use esta função nos serviços/ações que operam sobre um escopo explícito.
 * A página/layout já faz a guarda visual; aqui blindamos o serviço/ação.
 */

import { AcessoNegado, tem, type Acesso, type Nivel } from '@djboss/core';
import type { Escopo } from './escopo';

/**
 * Exige permissão de Financeiro (ver/editar) E que o escopo seja compatível.
 * Se for vendedor e escopo === 'pj', lança AcessoNegado.
 */
export function exigirFinanceiro(
  acesso: Acesso,
  nivel: Exclude<Nivel, 'nenhum'>,
  escopo: Escopo,
): void {
  // 1) permissão do módulo (já valida relatorios_financeiros para vendedor via @djboss/core)
  if (!tem(acesso, 'financeiro', nivel)) {
    throw new AcessoNegado();
  }
  // 2) regra do pivot: vendedor só PF
  if (acesso.papel === 'vendedor' && escopo === 'pj') {
    throw new AcessoNegado('Vendedor não acessa o Financeiro PJ da agência.');
  }
}

/**
 * Versão que infere o escopo da requisição (página/action já define).
 * Útil quando o serviço não recebe escopo como parâmetro.
 */
export function exigirFinanceiroDoEscopo(
  acesso: Acesso,
  nivel: Exclude<Nivel, 'nenhum'>,
  getEscopo: () => Escopo,
): void {
  if (!tem(acesso, 'financeiro', nivel)) throw new AcessoNegado();
  if (acesso.papel === 'vendedor' && getEscopo() === 'pj') {
    throw new AcessoNegado('Vendedor não acessa o Financeiro PJ da agência.');
  }
}
