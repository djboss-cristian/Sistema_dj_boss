'use server';
import { revalidatePath } from 'next/cache';
import { apagarFiltroGastos, salvarFiltroGastos } from '@djboss/financeiro';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** Salva o filtro que está na tela. Os critérios chegam como texto e o servidor valida tudo de novo. */
export async function salvarFiltroGastosAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    let filtros: unknown;
    try {
      filtros = JSON.parse(texto(f, 'filtros'));
    } catch {
      throw new Error('Não entendi o filtro. Aplique o filtro de novo e tente salvar.');
    }
    await salvarFiltroGastos(db(), await obterAcesso(), texto(f, 'nome'), filtros as Parameters<typeof salvarFiltroGastos>[3]);
    revalidatePath('/financeiro/explorar');
    return 'Filtro salvo. Ele aparece em "Meus filtros".';
  });
}

export async function apagarFiltroGastosAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await apagarFiltroGastos(db(), await obterAcesso(), texto(f, 'id'));
    revalidatePath('/financeiro/explorar');
    return 'Filtro apagado.';
  });
}
