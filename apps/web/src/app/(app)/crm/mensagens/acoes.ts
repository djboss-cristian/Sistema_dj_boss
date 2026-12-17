'use server';
import { revalidatePath } from 'next/cache';
import {
  listarModelosMensagem,
  prepararEnvio,
  registrarMensagem,
  removerModeloMensagem,
  salvarModeloMensagem,
  type EnvioPreparado,
} from '@djboss/crm';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

const revalidar = () => revalidatePath('/', 'layout');

export async function salvarModeloAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await salvarModeloMensagem(db(), await obterAcesso(), {
      id: texto(f, 'id') || undefined,
      nome: texto(f, 'nome'),
      texto: texto(f, 'texto'),
    });
    revalidar();
    return 'Modelo salvo.';
  });
}

export async function removerModeloAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerModeloMensagem(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Modelo removido (fica guardado para auditoria).';
  });
}

/** Monta a mensagem para a tela (texto preenchido, telefone e alvos) sem registrar nada. */
export async function prepararEnvioAcao(clienteId: string, modeloId: string): Promise<{ erro?: string; ok?: string; envio?: EnvioPreparado }> {
  try {
    return { ok: 'Mensagem pronta.', envio: await prepararEnvio(db(), await obterAcesso(), { clienteId, modeloId }) };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Não foi possível preparar a mensagem.' };
  }
}

/** Registra o envio (linha do tempo) e devolve o link do WhatsApp. */
export async function registrarEnvioAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const link = await registrarMensagem(db(), await obterAcesso(), {
      clienteId: texto(f, 'clienteId'),
      negociacaoId: texto(f, 'negociacaoId') || null,
      eventoId: texto(f, 'eventoId') || null,
      modeloId: texto(f, 'modeloId') || null,
      texto: texto(f, 'texto'),
      telefone: texto(f, 'telefone'),
    });
    revalidar();
    return `Envio registrado. Abra o WhatsApp com a mensagem pronta: ${link}`;
  });
}

/** Modelos já garantidos (cria os exemplos na primeira vez). Usado pela tela. */
export async function modelosDaTela() {
  return listarModelosMensagem(db(), await obterAcesso());
}
