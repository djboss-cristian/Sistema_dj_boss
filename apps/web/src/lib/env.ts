/** Variáveis de ambiente. Valores reais ficam no .env (fora do Git) e no painel da Vercel. */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabaseChave: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  /** Padrão de minutos sem uso até o bloqueio automático, para quem ainda não escolheu em Minhas configurações. */
  minutosInatividade: Number(process.env.NEXT_PUBLIC_MINUTOS_INATIVIDADE ?? 30),
};

export function supabaseConfigurado(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseChave);
}

export function bancoConfigurado(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
