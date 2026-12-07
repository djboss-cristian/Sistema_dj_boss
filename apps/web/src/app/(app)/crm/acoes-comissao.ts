'use server';
import { revalidatePath } from 'next/cache';
import { ajustarComissaoDaVenda, marcarMetaComemorada } from '@djboss/crm';
import { db } from '@/lib/db';
import { baseDoFormulario, regraDoFormulario } from '@/lib/comissao';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

export async function ajustarComissaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    // A base só vem do formulário do administrador (o vendedor vê a base, sem o campo).
    const base = f.has('base') ? baseDoFormulario(f) : undefined;
    const ajuste =
      f.get('voltarAoPadrao') === '1'
        ? { base, voltarAoPadrao: true }
        : f.get('regraMudou') === '1'
          ? { ...regraDoFormulario(f), base }
          : { base };
    await ajustarComissaoDaVenda(db(), await obterAcesso(), texto(f, 'eventoId'), ajuste);
    revalidatePath('/crm/vendas');
    revalidatePath('/crm/metas');
    revalidatePath('/eventos/[id]', 'page');
    revalidatePath('/crm/negociacao/[id]', 'page');
    return 'Comissão desta venda ajustada.';
  });
}

export async function metaVendedorComemoradaAcao(metaId: string): Promise<void> {
  await marcarMetaComemorada(db(), await obterAcesso(), metaId);
}
