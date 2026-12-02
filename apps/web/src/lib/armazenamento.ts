import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';

/** Comprovantes ficam num bucket privado do Supabase (São Paulo). Só o servidor acessa. */
export const BUCKET_COMPROVANTES = 'comprovantes';
export const TAMANHO_MAXIMO = 5 * 1024 * 1024;
export const TIPOS_ACEITOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];

let cliente: SupabaseClient | undefined;
let bucketPronto = false;

function admin(): SupabaseClient {
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) throw new Error('Armazenamento de comprovantes não configurado (SUPABASE_SECRET_KEY).');
  cliente ??= createClient(env.supabaseUrl, chave, { auth: { persistSession: false } });
  return cliente;
}

async function garantirBucket(s: SupabaseClient) {
  if (bucketPronto) return;
  const { data } = await s.storage.getBucket(BUCKET_COMPROVANTES);
  if (!data) {
    const { error } = await s.storage.createBucket(BUCKET_COMPROVANTES, {
      public: false,
      fileSizeLimit: TAMANHO_MAXIMO,
      allowedMimeTypes: TIPOS_ACEITOS,
    });
    if (error && !/already exists/i.test(error.message)) throw new Error('Não foi possível preparar o armazenamento.');
  }
  bucketPronto = true;
}

export async function enviarComprovante(caminho: string, arquivo: File): Promise<void> {
  const s = admin();
  await garantirBucket(s);
  const { error } = await s.storage
    .from(BUCKET_COMPROVANTES)
    .upload(caminho, arquivo, { contentType: arquivo.type, upsert: false });
  if (error) throw new Error('Não foi possível enviar o comprovante. Tente de novo.');
}

/** Link temporário (1 minuto) para abrir o comprovante. */
export async function linkDoComprovante(caminho: string): Promise<string> {
  const { data, error } = await admin().storage.from(BUCKET_COMPROVANTES).createSignedUrl(caminho, 60);
  if (error || !data) throw new Error('Comprovante indisponível.');
  return data.signedUrl;
}
