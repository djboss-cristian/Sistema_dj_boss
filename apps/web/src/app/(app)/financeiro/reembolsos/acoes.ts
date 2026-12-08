'use server';
import { revalidatePath } from 'next/cache';
import { FORMAS_PAGAMENTO, reembolsar, type FormaPagamento } from '@djboss/financeiro';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

const ID = /^[0-9a-f-]{36}$/i;

/** Paga o reembolso das despesas marcadas: elas saem da conta escolhida, na data informada. */
export async function reembolsarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const ids = f.getAll('lancamentoId').map(String).filter((x) => ID.test(x));
    if (!ids.length) throw new Error('Marque pelo menos uma despesa para reembolsar.');
    const forma = texto(f, 'formaPagamento');
    if (!(FORMAS_PAGAMENTO as readonly string[]).includes(forma)) throw new Error('Escolha a forma de pagamento.');
    const contaId = texto(f, 'contaId');
    if (!ID.test(contaId)) throw new Error('Escolha a conta de onde saiu o reembolso.');
    await reembolsar(db(), acesso, { lancamentoIds: ids, data: texto(f, 'data'), contaId, formaPagamento: forma as FormaPagamento });
    revalidatePath('/', 'layout');
    return `Reembolso registrado: ${ids.length} ${ids.length === 1 ? 'despesa paga' : 'despesas pagas'}.`;
  });
}
