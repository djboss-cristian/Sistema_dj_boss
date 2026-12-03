'use server';
import { revalidatePath } from 'next/cache';
import { definirValorFinanciado, paraCentavos } from '@djboss/financeiro';
import { removerSimulacaoConsorcio, salvarSimulacaoConsorcio } from '@djboss/relatorios';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';
import { parametrosDoFormulario } from './consorcio/formulario';

export async function valorFinanciadoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const t = texto(f, 'valorFinanciado');
    await definirValorFinanciado(db(), await obterAcesso(), texto(f, 'modeloId'), t ? paraCentavos(t) : null);
    revalidatePath('/relatorios/dividas');
    revalidatePath('/relatorios/imovel');
    return t ? 'Valor financiado salvo. Os juros já aparecem.' : 'Valor financiado apagado.';
  });
}

export async function salvarSimulacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await salvarSimulacaoConsorcio(db(), await obterAcesso(), texto(f, 'nome'), parametrosDoFormulario(f));
    revalidatePath('/relatorios/consorcio');
    return 'Simulação salva.';
  });
}

export async function removerSimulacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerSimulacaoConsorcio(db(), await obterAcesso(), texto(f, 'id'));
    revalidatePath('/relatorios/consorcio');
    return 'Simulação removida.';
  });
}
