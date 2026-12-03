import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Acesso } from '@djboss/core';
import { preencherContrato, prepararContrato, registrarContrato } from '@djboss/crm';
import { baixarArquivoContrato, enviarArquivoContrato } from './armazenamento';
import { db } from './db';

/**
 * Gera o contrato do show com o modelo em uso: preenche, guarda no armazenamento privado e
 * registra a nova versão. Sem modelo, prepararContrato para tudo antes de gerar qualquer arquivo.
 */
export async function gerarContratoDoShow(acesso: Acesso, eventoId: string): Promise<{ versao: number; nomeArquivo: string }> {
  const { modelo, valores } = await prepararContrato(db(), acesso, eventoId);
  const arquivo = preencherContrato(await baixarArquivoContrato(modelo.caminho), valores);
  const caminho = `gerados/${eventoId}/${randomUUID()}.docx`;
  await enviarArquivoContrato(caminho, arquivo);
  const r = await registrarContrato(db(), acesso, { eventoId, modeloId: modelo.id, caminho });
  return { versao: r.versao, nomeArquivo: r.nomeArquivo };
}
