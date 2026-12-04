import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

/** Envia o convite de login pelo Supabase. Só funciona com a chave de serviço configurada no servidor. */
export async function convidar(email: string): Promise<boolean> {
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) return false;
  const admin = createClient(env.supabaseUrl, chave, { auth: { persistSession: false } });
  const { error } = await admin.auth.admin.inviteUserByEmail(email);
  return !error;
}
