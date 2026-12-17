'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  lancarSalarioDoMes,
  informarValorSalario,
  pagarSalario,
  criarAdiantamentoFuncionario,
  registrarEmprestimoFuncionario,
  pagarFuncionarioConsolidado,
} from '@djboss/financeiro';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';
import { paraCentavos } from '@djboss/financeiro';

const ID = /^[0-9a-f-]{36}$/i;

export async function lancarSalarioAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const pessoaId = texto(f, 'pessoaId');
    if (!ID.test(pessoaId)) throw new Error('Funcionário inválido.');
    const r = await lancarSalarioDoMes(db(), acesso, { pessoaId });
    revalidatePath('/', 'layout');
    return r.jaExistia ? 'Salário do mês já estava lançado.' : 'Salário do mês lançado (informe o valor se necessário).';
  });
}

export async function informarValorSalarioAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const lancamentoId = texto(f, 'lancamentoId');
    if (!ID.test(lancamentoId)) throw new Error('Lançamento inválido.');
    const valor = paraCentavos(texto(f, 'valor'));
    if (valor <= 0) throw new Error('Informe o valor do salário.');
    await informarValorSalario(db(), acesso, lancamentoId, valor);
    revalidatePath('/', 'layout');
    return 'Valor do salário atualizado.';
  });
}

export async function pagarSalarioAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const lancamentoId = texto(f, 'lancamentoId');
    if (!ID.test(lancamentoId)) throw new Error('Lançamento inválido.');
    const dataPagamento = texto(f, 'dataPagamento');
    const contaId = texto(f, 'contaId') || null;
    await pagarSalario(db(), acesso, lancamentoId, { dataPagamento, contaId });
    revalidatePath('/', 'layout');
    return 'Salário marcado como pago.';
  });
}

/** Botão único: paga o salário, quita os reembolsos e acerta os vales na mesma conta/data. */
export async function pagarConsolidadoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const pessoaId = texto(f, 'pessoaId');
    const contaId = texto(f, 'contaId');
    const dataPagamento = texto(f, 'dataPagamento');
    const lancamentoSalarioId = texto(f, 'lancamentoSalarioId') || null;
    if (!ID.test(pessoaId)) throw new Error('Funcionário inválido.');
    if (!ID.test(contaId)) throw new Error('Escolha a conta do pagamento.');
    const r = await pagarFuncionarioConsolidado(db(), acesso, { pessoaId, contaId, dataPagamento, lancamentoSalarioId });
    revalidatePath('/', 'layout');
    const partes: string[] = [];
    if (r.salarioPago) partes.push('salário pago');
    if (r.reembolsadoCentavos > 0) partes.push(`reembolso de ${(r.reembolsadoCentavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`);
    if (r.valesAcertados > 0) partes.push(`${r.valesAcertados} vale(s) acertado(s)`);
    return partes.length ? `Pagamento registrado: ${partes.join(', ')}.` : 'Nada a pagar para este funcionário.';
  });
}

export async function adiantarFuncionarioAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const pessoaId = texto(f, 'pessoaId');
    const contaId = texto(f, 'contaId');
    const caixaId = texto(f, 'caixaId');
    if (!ID.test(pessoaId)) throw new Error('Escolha o funcionário.');
    if (!ID.test(contaId)) throw new Error('Escolha a conta de onde saiu o dinheiro.');
    if (!ID.test(caixaId)) throw new Error('Caixa inválido.');
    const valor = paraCentavos(texto(f, 'valor'));
    if (valor <= 0) throw new Error('Informe o valor.');
    const data = texto(f, 'data');
    const descricao = texto(f, 'descricao') || 'Adiantamento salarial';
    await criarAdiantamentoFuncionario(db(), acesso, { pessoaId, caixaId, contaId, valorCentavos: valor, data, descricao });
    revalidatePath('/', 'layout');
    return 'Adiantamento registrado. Ele aparece em Adiantamentos para acerto.';
  });
}

export async function emprestarFuncionarioAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const pessoaId = texto(f, 'pessoaId');
    const contaId = texto(f, 'contaId');
    const caixaId = texto(f, 'caixaId');
    if (!ID.test(pessoaId)) throw new Error('Escolha o funcionário.');
    if (!ID.test(contaId)) throw new Error('Escolha a conta de onde saiu o dinheiro.');
    if (!ID.test(caixaId)) throw new Error('Caixa inválido.');
    const valor = paraCentavos(texto(f, 'valor'));
    if (valor <= 0) throw new Error('Informe o valor.');
    const data = texto(f, 'data');
    const descricao = texto(f, 'descricao') || 'Empréstimo da agência';
    await registrarEmprestimoFuncionario(db(), acesso, { pessoaId, caixaId, contaId, valorCentavos: valor, data, descricao });
    revalidatePath('/', 'layout');
    return 'Empréstimo registrado. Ele aparece em Adiantamentos para acerto/devolução.';
  });
}
