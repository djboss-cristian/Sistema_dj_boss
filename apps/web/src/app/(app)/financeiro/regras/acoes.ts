'use server';
import { revalidatePath } from 'next/cache';
import { AcessoNegado } from '@djboss/core';
import { criarRegra, PedidoInvalido, removerRegra, type Escopo } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

/** Só mensagens de AcessoNegado e PedidoInvalido chegam à tela; o resto vai para o registro do servidor. */
async function executar(fn: () => Promise<string>): Promise<Resultado> {
  try {
    const ok = await fn();
    revalidatePath('/', 'layout');
    return { ok };
  } catch (e) {
    if (e instanceof AcessoNegado || e instanceof PedidoInvalido) return { erro: e.message };
    console.error(e);
    return { erro: 'Não foi possível concluir. Tente de novo.' };
  }
}

export async function criarRegraAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return executar(async () => {
    const escopo: Escopo = texto(f, 'escopo') === 'pf' ? 'pf' : 'pj';
    await criarRegra(db(), await obterAcesso(), {
      escopo,
      texto: texto(f, 'texto'),
      categoriaId: texto(f, 'categoriaId'),
      subcategoriaId: texto(f, 'subcategoriaId') || null,
    });
    return 'Regra criada.';
  });
}

export async function removerRegraAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return executar(async () => {
    await removerRegra(db(), await obterAcesso(), texto(f, 'id'));
    return 'Regra removida.';
  });
}
