'use server';
import { revalidatePath } from 'next/cache';
import { criarCartao, criarConta, desativarCartao, desativarConta } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { numero, rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

export async function adicionarConta(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await criarConta(db(), acesso, {
      caixaId: texto(f, 'caixaId'),
      banco: texto(f, 'banco'),
      apelido: texto(f, 'apelido'),
      ultimosDigitos: texto(f, 'ultimosDigitos'),
    });
    revalidatePath('/financeiro');
    return 'Conta adicionada.';
  });
}

export async function adicionarCartao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await criarCartao(db(), acesso, {
      caixaId: texto(f, 'caixaId'),
      apelido: texto(f, 'apelido'),
      bandeira: texto(f, 'bandeira'),
      ultimosDigitos: texto(f, 'ultimosDigitos'),
      diaFechamento: numero(f, 'diaFechamento'),
      diaVencimento: numero(f, 'diaVencimento'),
    });
    revalidatePath('/financeiro');
    return 'Cartão adicionado.';
  });
}

export async function removerConta(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desativarConta(db(), await obterAcesso(), texto(f, 'id'));
    revalidatePath('/financeiro');
    return 'Conta desativada. O histórico continua guardado.';
  });
}

export async function removerCartao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desativarCartao(db(), await obterAcesso(), texto(f, 'id'));
    revalidatePath('/financeiro');
    return 'Cartão desativado. O histórico continua guardado.';
  });
}
