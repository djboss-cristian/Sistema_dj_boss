import type { Db } from '@djboss/db';
import { tem, type Acesso } from '@djboss/core';
import { listarClientes, type FiltroClientes } from '@djboss/crm';
import { listarEventos, type FiltrosAgenda } from '@djboss/eventos';
import { hojeEmSaoPaulo, listarLancamentos, type FiltrosLancamento } from '@djboss/financeiro';
import { validarFiltros } from './validar';

export interface ResultadoAssistente {
  modulo: 'crm' | 'eventos' | 'financeiro';
  origem: string;
  filtrosAplicados: Record<string, unknown>;
  dados: unknown[];
  linkTela: string;
}

function paraQuery(filtros: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filtros)) {
    if (v !== undefined && v !== null && v !== false && v !== '') params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** Executa a busca no módulo correspondente usando as funções existentes. */
export async function executarBusca(
  db: Db,
  acesso: Acesso,
  modulo: 'crm' | 'eventos' | 'financeiro',
  filtrosBrutos: Record<string, unknown>,
  hoje = hojeEmSaoPaulo()
): Promise<ResultadoAssistente> {
  if (modulo === 'crm') {
    if (!tem(acesso, 'crm', 'ver')) {
      throw new Error('Você não tem acesso ao CRM.');
    }
    const filtros = validarFiltros('crm', filtrosBrutos) as FiltroClientes;
    const dados = await listarClientes(db, acesso, { ...filtros, hoje });
    return {
      modulo: 'crm',
      origem: acesso.papel === 'vendedor' ? `CRM, carteira de ${acesso.nome}` : 'CRM, todas as carteiras',
      filtrosAplicados: filtros as Record<string, unknown>,
      dados,
      linkTela: `/crm${paraQuery(filtros as Record<string, unknown>)}`,
    };
  }

  if (modulo === 'eventos') {
    const podeVer = tem(acesso, 'eventos', 'ver') || tem(acesso, 'financeiro', 'ver');
    if (!podeVer) {
      throw new Error('Você não tem acesso à Agenda.');
    }
    const filtros = validarFiltros('eventos', filtrosBrutos) as Partial<FiltrosAgenda>;
    // de/ate obrigatórios em FiltrosAgenda - default: ano atual
    const ano = hoje.slice(0, 4);
    const filtrosCompletos: FiltrosAgenda = {
      de: filtros.de ?? `${ano}-01-01`,
      ate: filtros.ate ?? `${ano}-12-31`,
      ...(filtros.status ? { status: filtros.status } : {}),
      ...(filtros.cidade ? { cidade: filtros.cidade } : {}),
      ...(filtros.pessoaId ? { pessoaId: filtros.pessoaId } : {}),
    };
    const dados = await listarEventos(db, acesso, filtrosCompletos);
    return {
      modulo: 'eventos',
      origem: 'Agenda',
      filtrosAplicados: filtrosCompletos as unknown as Record<string, unknown>,
      dados,
      linkTela: `/eventos${paraQuery(filtrosCompletos as unknown as Record<string, unknown>)}`,
    };
  }

  if (modulo === 'financeiro') {
    if (!tem(acesso, 'financeiro', 'ver')) {
      throw new Error('Você não tem acesso ao Financeiro.');
    }
    const filtros = validarFiltros('financeiro', filtrosBrutos) as FiltrosLancamento;
    const dados = await listarLancamentos(db, acesso, { ...filtros, hoje });
    const escopo = filtros.escopo === 'pj' ? 'PJ' : filtros.escopo === 'pf' ? 'PF' : 'PJ e PF';
    return {
      modulo: 'financeiro',
      origem: `Financeiro ${escopo}`,
      filtrosAplicados: filtros as Record<string, unknown>,
      dados,
      linkTela: `/financeiro/lancamentos${paraQuery(filtros as Record<string, unknown>)}`,
    };
  }

  throw new Error('Módulo desconhecido.');
}
