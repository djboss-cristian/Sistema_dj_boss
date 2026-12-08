'use server';
import { revalidatePath } from 'next/cache';
import { acertarAdiantamento, criarAdiantamento, lancarGastoDoAdiantamento, listarContas, paraCentavos } from '@djboss/financeiro';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

const ID = /^[0-9a-f-]{36}$/i;
const idOuNulo = (v: string) => (v && ID.test(v) ? v : null);

/** Entrega o adiantamento: o caixa vem da conta escolhida. */
export async function criarAdiantamentoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const pessoaId = texto(f, 'pessoaId');
    if (!ID.test(pessoaId)) throw new Error('Escolha a pessoa.');
    const contaId = texto(f, 'contaId');
    if (!ID.test(contaId)) throw new Error('Escolha a conta de onde saiu o dinheiro.');
    const conta = (await listarContas(db(), acesso)).find((c) => c.id === contaId);
    if (!conta) throw new Error('Conta não encontrada.');
    const [tipo, idDestino] = texto(f, 'destino').split(':');
    await criarAdiantamento(db(), acesso, {
      pessoaId,
      caixaId: conta.caixaId,
      contaId,
      valorCentavos: paraCentavos(texto(f, 'valor')),
      data: texto(f, 'data'),
      descricao: texto(f, 'descricao'),
      eventoId: tipo === 'evento' ? idOuNulo(idDestino ?? '') : null,
      centroCustoId: tipo === 'centro' ? idOuNulo(idDestino ?? '') : null,
    });
    revalidatePath('/financeiro/adiantamentos');
    revalidatePath('/financeiro', 'layout');
    return 'Adiantamento registrado.';
  });
}

export async function lancarGastoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const id = texto(f, 'adiantamentoId');
    if (!ID.test(id)) throw new Error('Adiantamento não encontrado.');
    const categoriaId = texto(f, 'categoriaId');
    if (!ID.test(categoriaId)) throw new Error('Escolha a categoria.');
    await lancarGastoDoAdiantamento(db(), acesso, id, {
      descricao: texto(f, 'descricao'),
      categoriaId,
      valorCentavos: paraCentavos(texto(f, 'valor')),
      data: texto(f, 'data'),
    });
    revalidatePath('/financeiro', 'layout');
    return 'Gasto lançado.';
  });
}

export async function acertarAdiantamentoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const id = texto(f, 'adiantamentoId');
    if (!ID.test(id)) throw new Error('Adiantamento não encontrado.');
    const contaId = texto(f, 'contaId');
    if (!ID.test(contaId)) throw new Error('Escolha a conta do acerto.');
    await acertarAdiantamento(db(), acesso, id, { data: texto(f, 'data'), contaId });
    revalidatePath('/financeiro', 'layout');
    return 'Adiantamento acertado.';
  });
}
