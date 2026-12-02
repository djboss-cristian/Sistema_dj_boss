/** Variáveis de ambiente. Valores reais ficam no .env (fora do Git) e no painel da Vercel. */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabaseChave: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  /** Minutos sem uso até o bloqueio automático. */
  minutosInatividade: Number(process.env.NEXT_PUBLIC_MINUTOS_INATIVIDADE ?? 30),
};

export function supabaseConfigurado(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseChave);
}

export function bancoConfigurado(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
