import 'server-only';
import { AcessoNegado } from '@djboss/core';
import { obterAcesso } from '@/lib/sessao';
import { exigirFinanceiro } from '@djboss/financeiro';
import { escopoAtual } from '@/lib/escopo';

/** Resultado padrão das ações de formulário, mostrado na tela. */
export type Resultado = { erro?: string; ok?: string };

/** Executa a ação e transforma erros em mensagens simples para a tela. */
export async function rodar(fn: () => Promise<string | void>): Promise<Resultado> {
  try {
    const ok = await fn();
    return { ok: ok ?? 'Salvo.' };
  } catch (e) {
    if (e instanceof AcessoNegado) return { erro: e.message };
    // Erros de redirect/notFound do Next precisam continuar subindo.
    if (e && typeof e === 'object' && 'digest' in e) throw e;
    const mensagem = e instanceof Error ? e.message : '';
    if (/duplicate key|unique/i.test(mensagem)) return { erro: 'Já existe um cadastro com esses dados.' };
    if (mensagem && !mensagem.startsWith('Failed query')) return { erro: mensagem };
    console.error(e);
    return { erro: 'Não foi possível salvar. Tente de novo; se continuar, avise o administrador.' };
  }
}

/** Rodar com guarda de escopo financeiro para vendedor (PF apenas). */
export async function rodarFinanceiro(
  nivel: 'ver' | 'editar',
  fn: () => Promise<string | void>
): Promise<Resultado> {
  const acesso = await obterAcesso();
  exigirFinanceiro(acesso, nivel, await escopoAtual());
  return rodar(fn);
}

export const texto = (f: FormData, campo: string) => String(f.get(campo) ?? '').trim();
export const numero = (f: FormData, campo: string) => Number(texto(f, campo));
