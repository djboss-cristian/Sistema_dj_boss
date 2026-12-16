'use server';
import { pedirData } from '@djboss/crm';
import { normalizarTelefone } from '@djboss/core';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';

/**
 * Pedido de data pelo link público (sem login).
 * O token do link é o que autoriza; nada de sessão é usado aqui.
 */
export async function pedirDataAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    let whatsapp = '';
    try {
      whatsapp = normalizarTelefone(texto(f, 'whatsapp')) ?? '';
    } catch {
      whatsapp = '';
    }
    if (!whatsapp) throw new Error('Informe o WhatsApp com DDD.');
    await pedirData(db(), texto(f, 'token'), {
      nome: texto(f, 'nome'),
      whatsapp,
      cidade: texto(f, 'cidade'),
      tipoEvento: texto(f, 'tipoEvento') || undefined,
      dataDesejada: texto(f, 'dataDesejada'),
    });
    return 'Pedido recebido! Vamos chamar você no WhatsApp.';
  });
}
