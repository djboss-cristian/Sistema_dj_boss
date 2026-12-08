'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { tem } from '@djboss/core';
import { confirmarCupom, descartarCupom, FORMAS_PAGAMENTO, paraCentavos, type FormaPagamento } from '@djboss/financeiro';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { BUCKET_COMPROVANTES, removerArquivos } from '@/lib/armazenamento';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

/** O que o formulário de confirmação manda (valores como a pessoa digitou). */
export interface DadosConfirmacao {
  data: string;
  descricao: string;
  caixaId: string;
  formaPagamento: string;
  contaId: string;
  cartaoId: string;
  /** "evento:<id>", "centro:<id>" ou vazio. */
  destino: string;
  grupos: { categoriaId: string; valor: string }[];
  /** lancamentoIds do candidato escolhido ("Juntar com este"); vazio = lançar separado. */
  juntarCom: string[];
  /** Pessoa que pagou do próprio bolso (reembolso); vazio = saiu do caixa. */
  pagoPorPessoaId?: string;
}

const ID = /^[0-9a-f-]{36}$/i;
const idOuNulo = (v: string) => (v && ID.test(v) ? v : null);

export async function confirmarCupomAcao(_: Resultado, f: FormData): Promise<Resultado> {
  const cupomId = texto(f, 'cupomId');
  let primeiro: string | undefined;
  const r = await rodar(async () => {
    const acesso = await obterAcesso();
    if (!ID.test(cupomId)) throw new Error('Cupom não encontrado.');
    let d: DadosConfirmacao;
    try {
      d = JSON.parse(texto(f, 'dados')) as DadosConfirmacao;
    } catch {
      throw new Error('Não foi possível ler o formulário. Recarregue a página.');
    }
    if (!(FORMAS_PAGAMENTO as readonly string[]).includes(d.formaPagamento)) throw new Error('Escolha a forma de pagamento.');
    if (!ID.test(d.caixaId)) throw new Error('Escolha o caixa.');
    if (!Array.isArray(d.grupos) || d.grupos.some((g) => !ID.test(g.categoriaId))) throw new Error('Escolha a categoria de cada valor.');
    const grupos = d.grupos.map((g) => ({ categoriaId: g.categoriaId, valorCentavos: g.valor.trim() ? paraCentavos(g.valor) : 0 }));
    const [tipoDestino, destinoId] = (d.destino ?? '').split(':');
    const res = await confirmarCupom(db(), acesso, cupomId, {
      data: d.data,
      descricao: d.descricao,
      caixaId: d.caixaId,
      formaPagamento: d.formaPagamento as FormaPagamento,
      contaId: idOuNulo(d.contaId),
      cartaoId: idOuNulo(d.cartaoId),
      eventoId: tipoDestino === 'evento' ? idOuNulo(destinoId ?? '') : null,
      centroCustoId: tipoDestino === 'centro' ? idOuNulo(destinoId ?? '') : null,
      pagoPorPessoaId: !d.juntarCom?.length && d.formaPagamento !== 'cartao_credito' ? idOuNulo(d.pagoPorPessoaId ?? '') : null,
      grupos,
      juntarCom: Array.isArray(d.juntarCom) && d.juntarCom.length ? d.juntarCom.filter((x) => ID.test(x)) : null,
    });
    primeiro = res.lancamentoIds[0];
    revalidatePath('/', 'layout');
    return 'Cupom confirmado.';
  });
  // Fora do try: o redirect do Next não pode ser tratado como erro.
  if (r.ok && primeiro) redirect(`/financeiro/cupons?confirmado=${primeiro}`);
  return r;
}

/** Descarta o cupom e apaga a foto do armazenamento. */
export async function descartarCupomAcao(_: Resultado, f: FormData): Promise<Resultado> {
  const r = await rodar(async () => {
    const acesso = await obterAcesso();
    if (!tem(acesso, 'financeiro', 'editar')) throw new Error('Sem permissão para descartar cupons.');
    const cupomId = texto(f, 'cupomId');
    if (!ID.test(cupomId)) throw new Error('Cupom não encontrado.');
    const { caminho } = await descartarCupom(db(), acesso, cupomId);
    // O cupom já foi descartado: falha ao apagar o arquivo só fica no registro, a tela segue.
    try {
      await removerArquivos([{ bucket: BUCKET_COMPROVANTES, caminho }]);
    } catch (e) {
      console.error('Cupom: não foi possível apagar a foto do armazenamento.', e instanceof Error ? e.message : e);
    }
    revalidatePath('/', 'layout');
    return 'Cupom descartado.';
  });
  if (r.ok) redirect('/financeiro/cupons?descartado=1');
  return r;
}
