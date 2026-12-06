import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';

/** Arquivos ficam em buckets privados do Supabase (São Paulo). Só o servidor acessa. */
export const BUCKET_COMPROVANTES = 'comprovantes';
export const TAMANHO_MAXIMO = 5 * 1024 * 1024;
export const TIPOS_ACEITOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];

/** Produção: rider, fotos de palco e os PDFs gerados da ficha. */
export const BUCKET_PRODUCAO = 'producao';
export const TAMANHO_MAXIMO_PRODUCAO = 10 * 1024 * 1024;

/** CRM: modelo de contrato do dono e os contratos gerados (.docx). */
export const BUCKET_CONTRATOS = 'contratos';
export const TAMANHO_MAXIMO_CONTRATO = 5 * 1024 * 1024;
export const TIPO_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

let cliente: SupabaseClient | undefined;
const prontos = new Set<string>();

function admin(): SupabaseClient {
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) throw new Error('Armazenamento de arquivos não configurado (SUPABASE_SECRET_KEY).');
  cliente ??= createClient(env.supabaseUrl, chave, { auth: { persistSession: false } });
  return cliente;
}

async function garantirBucket(s: SupabaseClient, nome: string, limite: number, tipos: string[] = TIPOS_ACEITOS) {
  if (prontos.has(nome)) return;
  const { data } = await s.storage.getBucket(nome);
  if (!data) {
    const { error } = await s.storage.createBucket(nome, { public: false, fileSizeLimit: limite, allowedMimeTypes: tipos });
    if (error && !/already exists/i.test(error.message)) throw new Error('Não foi possível preparar o armazenamento.');
  }
  prontos.add(nome);
}

async function enviar(bucket: string, limite: number, caminho: string, arquivo: Blob, tipo: string, erro: string, tipos?: string[]) {
  const s = admin();
  await garantirBucket(s, bucket, limite, tipos);
  const { error } = await s.storage.from(bucket).upload(caminho, arquivo, { contentType: tipo, upsert: false });
  if (error) throw new Error(erro);
}

export async function enviarComprovante(caminho: string, arquivo: File): Promise<void> {
  await enviar(BUCKET_COMPROVANTES, TAMANHO_MAXIMO, caminho, arquivo, arquivo.type, 'Não foi possível enviar o comprovante. Tente de novo.');
}

/** Link temporário (1 minuto) para abrir o comprovante. */
export async function linkDoComprovante(caminho: string): Promise<string> {
  const { data, error } = await admin().storage.from(BUCKET_COMPROVANTES).createSignedUrl(caminho, 60);
  if (error || !data) throw new Error('Comprovante indisponível.');
  return data.signedUrl;
}

export async function enviarArquivoProducao(caminho: string, arquivo: Blob, tipo: string): Promise<void> {
  await enviar(BUCKET_PRODUCAO, TAMANHO_MAXIMO_PRODUCAO, caminho, arquivo, tipo, 'Não foi possível enviar o arquivo. Tente de novo.');
}

/** Link temporário (1 minuto) para abrir um anexo da ficha. */
export async function linkDoArquivoProducao(caminho: string): Promise<string> {
  const { data, error } = await admin().storage.from(BUCKET_PRODUCAO).createSignedUrl(caminho, 60);
  if (error || !data) throw new Error('Arquivo indisponível.');
  return data.signedUrl;
}

export async function enviarArquivoContrato(caminho: string, bytes: Uint8Array): Promise<void> {
  await enviar(
    BUCKET_CONTRATOS,
    TAMANHO_MAXIMO_CONTRATO,
    caminho,
    new Blob([bytes as BlobPart], { type: TIPO_DOCX }),
    TIPO_DOCX,
    'Não foi possível guardar o arquivo do contrato. Tente de novo.',
    [TIPO_DOCX],
  );
}

export async function baixarArquivoContrato(caminho: string): Promise<Uint8Array> {
  const { data, error } = await admin().storage.from(BUCKET_CONTRATOS).download(caminho);
  if (error || !data) throw new Error('Arquivo do modelo de contrato indisponível. Envie o modelo de novo em Configuração.');
  return new Uint8Array(await data.arrayBuffer());
}

/** Link temporário (1 minuto) que já baixa o contrato com o nome certo. */
export async function linkDoContrato(caminho: string, nomeArquivo: string): Promise<string> {
  const { data, error } = await admin().storage.from(BUCKET_CONTRATOS).createSignedUrl(caminho, 60, { download: nomeArquivo });
  if (error || !data) throw new Error('Contrato indisponível.');
  return data.signedUrl;
}

/** Baixa o arquivo pelo servidor (o link do grupo entrega o PDF sem expor o armazenamento). */
export async function baixarArquivoProducao(caminho: string): Promise<ArrayBuffer> {
  const { data, error } = await admin().storage.from(BUCKET_PRODUCAO).download(caminho);
  if (error || !data) throw new Error('Arquivo indisponível.');
  return data.arrayBuffer();
}

/**
 * Remove arquivos do armazenamento (usado depois de apagar de vez um item da lixeira).
 * Falha de armazenamento é registrada e não interrompe quem chamou: o banco já foi limpo.
 */
export async function removerArquivos(arquivos: { bucket: string; caminho: string }[]): Promise<{ removidos: number; falhas: number }> {
  let removidos = 0;
  let falhas = 0;
  const porBucket = new Map<string, string[]>();
  for (const a of arquivos) porBucket.set(a.bucket, [...(porBucket.get(a.bucket) ?? []), a.caminho]);
  for (const [bucket, caminhos] of porBucket) {
    try {
      const { error } = await admin().storage.from(bucket).remove(caminhos);
      if (error) throw error;
      removidos += caminhos.length;
    } catch (e) {
      falhas += caminhos.length;
      console.error(`Lixeira: não foi possível remover ${caminhos.length} arquivo(s) do armazenamento (${bucket}).`, e instanceof Error ? e.message : e);
    }
  }
  return { removidos, falhas };
}
