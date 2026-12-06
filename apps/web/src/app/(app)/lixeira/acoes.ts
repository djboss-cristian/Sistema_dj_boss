'use server';
import { revalidatePath } from 'next/cache';
import { apagar, expurgar, restaurar, TIPOS_LIXEIRA, type TipoLixeira } from '@djboss/core';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { removerArquivos } from '@/lib/armazenamento';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

export type ResultadoApagar = Resultado & { lote?: string };

const revalidar = () => revalidatePath('/', 'layout');

/** Manda o item (e o que está ligado a ele) para a Lixeira. Devolve o lote para o "Desfazer". */
export async function apagarAcao(tipo: string, id: string): Promise<ResultadoApagar> {
  let lote: string | undefined;
  const r = await rodar(async () => {
    if (!(TIPOS_LIXEIRA as readonly string[]).includes(tipo)) throw new Error('Não dá para apagar este tipo de item.');
    ({ lote } = await apagar(db(), await obterAcesso(), tipo as TipoLixeira, id));
    revalidar();
    return 'Apagado.';
  });
  return { ...r, lote };
}

/** Desfazer e Restaurar: devolve o lote inteiro. */
export async function restaurarAcao(lote: string): Promise<Resultado> {
  return rodar(async () => {
    await restaurar(db(), await obterAcesso(), lote);
    revalidar();
    return 'Restaurado.';
  });
}

export async function restaurarFormAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return restaurarAcao(texto(f, 'lote'));
}

/** Apaga para sempre (só o administrador) e limpa os arquivos do armazenamento. */
export async function expurgarAcao(lote: string): Promise<Resultado> {
  return rodar(async () => {
    const { arquivos } = await expurgar(db(), await obterAcesso(), lote);
    revalidar();
    const { falhas } = await removerArquivos(arquivos);
    return falhas ? 'Apagado de vez. Alguns arquivos ficaram no armazenamento; avise o suporte.' : 'Apagado de vez.';
  });
}
