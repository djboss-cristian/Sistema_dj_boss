'use server';

import { obterAcesso } from '@/lib/sessao';
import { db } from '@/lib/db';
import { traduzirComClaude, resolverModeloAssistenteAsync, type TraducaoAssistente } from '@djboss/assistente';
import { validarFiltros, verificarEConsumir, lerStatusLimite, definirLimiteMaximo, estornarQuota, executarBusca, registrarPergunta, listarHistorico } from '@djboss/assistente';
import { tem } from '@djboss/core';
import { listarEtiquetas } from '@djboss/crm';
import { listarCategorias, listarCaixas, lerConfiguracao } from '@djboss/financeiro';
import { revalidatePath } from 'next/cache';

export async function interpretarPergunta(pergunta: string, hoje: string): Promise<
  | { ok: true; traducao: TraducaoAssistente; statusLimite: Awaited<ReturnType<typeof lerStatusLimite>> }
  | { ok: false; erro: string; statusLimite?: Awaited<ReturnType<typeof lerStatusLimite>> }
> {
  const acesso = await obterAcesso();
  if (!tem(acesso, 'assistente', 'ver')) return { ok: false, erro: 'Assistente desligado para você.' };

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return { ok: false, erro: 'Assistente desligado. Configure ANTHROPIC_API_KEY no ambiente.' };

  const limite = await lerStatusLimite(db(), hoje);
  if (limite?.atingiuLimite) return { ok: false, erro: 'Limite mensal de consultas atingido.', statusLimite: limite };

  // contexto: só nomes/opções válidas, sem dados pessoais
  const [grupos, categorias, caixas] = await Promise.all([
    tem(acesso, 'crm', 'ver') ? listarEtiquetas(db(), acesso) : Promise.resolve([]),
    tem(acesso, 'financeiro', 'ver') ? listarCategorias(db(), acesso) : Promise.resolve([]),
    tem(acesso, 'financeiro', 'ver') ? listarCaixas(db(), acesso) : Promise.resolve([]),
  ]);

  const etiquetas = grupos.flatMap((g) => g.etiquetas.map((e) => e.nome));
  const estagios = ['prospecção', 'contato', 'proposta', 'negociação', 'fechado', 'perdido'];
  const nomesCategorias = categorias.map((c) => c.nome);
  const nomesCaixas = caixas.map((c) => c.nome);

  try {
    const modelo = await resolverModeloAssistenteAsync({ lerConfiguracao: (chave) => lerConfiguracao(db(), chave) });
    const traducao = await traduzirComClaude(apiKey, pergunta, hoje, {
      etiquetas,
      estagios,
      categorias: nomesCategorias,
      caixas: nomesCaixas,
    }, modelo);

    // valida antes de mostrar para confirmar - se inválido, não consome
    validarFiltros(traducao.modulo, traducao.filtros);

    // checa permissão do módulo alvo antes de consumir
    if (traducao.modulo === 'crm' && !tem(acesso, 'crm', 'ver')) {
      return { ok: false, erro: 'Você não tem acesso ao CRM para essa consulta.', statusLimite: limite };
    }
    if (traducao.modulo === 'financeiro' && !tem(acesso, 'financeiro', 'ver')) {
      return { ok: false, erro: 'Você não tem acesso ao Financeiro para essa consulta.', statusLimite: limite };
    }
    if (traducao.modulo === 'eventos' && !tem(acesso, 'eventos', 'ver') && !tem(acesso, 'financeiro', 'ver')) {
      return { ok: false, erro: 'Você não tem acesso à Agenda para essa consulta.', statusLimite: limite };
    }

    return { ok: true, traducao, statusLimite: limite };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Erro ao interpretar pergunta.';
    return { ok: false, erro: msg, statusLimite: limite };
  }
}

export async function confirmarBusca(
  pergunta: string,
  traducao: TraducaoAssistente,
  hoje: string
): Promise<
  | { ok: true; resultado: Awaited<ReturnType<typeof executarBusca>>; statusLimite: Awaited<ReturnType<typeof lerStatusLimite>> }
  | { ok: false; erro: string; statusLimite?: Awaited<ReturnType<typeof lerStatusLimite>> }
> {
  const acesso = await obterAcesso();
  if (!tem(acesso, 'assistente', 'ver')) return { ok: false, erro: 'Assistente desligado para você.' };

  // consome limite só na confirmação/execução autorizada
  const consumo = await verificarEConsumir(db(), acesso, hoje);
  if (consumo.atingiuLimite) return { ok: false, erro: 'Limite mensal de consultas atingido.', statusLimite: consumo };

  try {
    const resultado = await executarBusca(db(), acesso, traducao.modulo, traducao.filtros, hoje);
    await registrarPergunta(db(), acesso, {
      pergunta,
      modulo: traducao.modulo,
      filtrosEntendidos: traducao.filtrosEntendidos,
      oQueFicouDeFora: traducao.oQueFicouDeFora ?? null,
      tokensUsados: traducao.tokensUsados,
    });
    const statusLimite = await lerStatusLimite(db(), hoje);
    revalidatePath('/assistente');
    return { ok: true, resultado, statusLimite };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Erro ao executar busca.';
    // Política de quota em falha: estornar se configurado
    const { lerPoliticaQuotaEmFalha } = await import('@djboss/assistente');
    const politica = await lerPoliticaQuotaEmFalha(db());
    if (politica === 'estornar') {
      const { estornarQuota } = await import('@djboss/assistente');
      await estornarQuota(db(), hoje);
    }
    const statusLimite = await lerStatusLimite(db(), hoje);
    return { ok: false, erro: msg, statusLimite };
  }
}

export async function obterStatusLimite(hoje: string) {
  await obterAcesso();
  return lerStatusLimite(db(), hoje);
}

export async function alterarLimiteMaximo(limiteMaximo: number, hoje: string) {
  const acesso = await obterAcesso();
  if (acesso.papel !== 'dono') throw new Error('Somente administrador.');
  if (!Number.isInteger(limiteMaximo) || limiteMaximo < 1 || limiteMaximo > 100000) throw new Error('Limite inválido.');
  await definirLimiteMaximo(db(), limiteMaximo, hoje);
  revalidatePath('/assistente');
  revalidatePath('/configuracao');
}

export async function obterHistorico(opcoes: { limite?: number } = {}) {
  const acesso = await obterAcesso();
  if (acesso.papel !== 'dono') throw new Error('Somente administrador.');
  return listarHistorico(db(), acesso, opcoes);
}