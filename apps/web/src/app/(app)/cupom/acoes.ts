'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { AcessoNegado, carregarAcesso, tem } from '@djboss/core';
import { criarLeitorCupom } from '@djboss/assistente';
import { avisoDeCupomLido, inscricoesAtivas, podeEnviarCupom, registrarCupom } from '@djboss/financeiro';
import type { Db } from '@djboss/db';
import { rodar, texto } from '@/lib/acao';
import { BUCKET_COMPROVANTES, enviarComprovante, removerArquivos, TAMANHO_MAXIMO } from '@/lib/armazenamento';
import { db } from '@/lib/db';
import { enviarPushPara } from '@/lib/push';
import { obterAcesso } from '@/lib/sessao';

export type RespostaCupom = { ok?: string; erro?: string };

const TIPOS_FOTO: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heic',
};

/** Quem recebe o aviso de cupom lido: quem tem Financeiro com edição e algum aparelho inscrito. */
async function quemConfirma(banco: Db): Promise<string[]> {
  const ids = [...new Set((await inscricoesAtivas(banco)).map((i) => i.usuarioId))];
  const r: string[] = [];
  for (const id of ids) {
    const a = await carregarAcesso(banco, id).catch(() => null);
    if (a?.ativo && tem(a, 'financeiro', 'editar')) r.push(id);
  }
  return r;
}

/**
 * Recebe a foto (já reduzida no aparelho), guarda no armazenamento e registra o cupom.
 * Foto repetida (mesmo hash do original ou mesma chave offline) devolve o cupom que já existe:
 * o arquivo novo é apagado e nada é lido de novo.
 */
export async function enviarCupomAcao(f: FormData): Promise<RespostaCupom> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    if (!podeEnviarCupom(acesso)) throw new AcessoNegado();
    const arquivo = f.get('arquivo');
    const hashOriginal = texto(f, 'hashOriginal');
    const chaveOffline = texto(f, 'chaveOffline');
    if (!(arquivo instanceof File) || arquivo.size === 0) throw new Error('Tire ou escolha a foto do cupom.');
    const extensao = TIPOS_FOTO[arquivo.type];
    if (!extensao) throw new Error('Envie uma foto (JPG, PNG, WEBP ou HEIC).');
    if (arquivo.size > TAMANHO_MAXIMO) throw new Error('Foto maior que 5 MB. Tire a foto de novo.');
    if (!/^[0-9a-f]{64}$/.test(hashOriginal)) throw new Error('Foto sem identificação. Tire a foto de novo.');
    if (!/^[0-9a-f-]{36}$/i.test(chaveOffline)) throw new Error('Foto sem identificação. Tire a foto de novo.');

    const caminho = `cupons/${randomUUID()}.${extensao}`;
    await enviarComprovante(caminho, arquivo);
    let r: Awaited<ReturnType<typeof registrarCupom>>;
    try {
      r = await registrarCupom(db(), acesso, {
        caminho,
        hashOriginal,
        chaveOffline,
        foto: { bytes: new Uint8Array(await arquivo.arrayBuffer()), tipoMime: arquivo.type },
        leitor: criarLeitorCupom(),
      });
    } catch (e) {
      await removerArquivos([{ bucket: BUCKET_COMPROVANTES, caminho }]);
      throw e;
    }
    if (r.repetido) {
      await removerArquivos([{ bucket: BUCKET_COMPROVANTES, caminho }]);
      return 'Este cupom já tinha sido enviado. O financeiro confirma.';
    }

    if (r.lido) {
      // O push sai depois da resposta: quem enviou não espera. Falha só fica no registro do servidor.
      const cupomId = r.cupomId;
      after(async () => {
        try {
          const aviso = await avisoDeCupomLido(db(), acesso, cupomId);
          if (aviso) await enviarPushPara(db(), await quemConfirma(db()), aviso);
        } catch (e) {
          console.error('Cupom: não foi possível enviar o aviso push.', e instanceof Error ? e.message : e);
        }
      });
    }
    revalidatePath('/financeiro', 'layout');
    return r.aviso ?? 'Cupom enviado. O financeiro confirma.';
  });
}
