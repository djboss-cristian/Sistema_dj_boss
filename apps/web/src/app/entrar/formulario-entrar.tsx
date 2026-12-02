'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Campo } from '@/components/formulario';
import { supabaseNavegador } from '@/lib/supabase/navegador';

export function FormularioEntrar({ sairAntes }: { sairAntes: boolean }) {
  const router = useRouter();
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    // Quem chegou aqui sem cadastro ativo tem a sessão encerrada.
    if (sairAntes) supabaseNavegador().auth.signOut();
  }, [sairAntes]);

  async function entrar(dados: FormData) {
    setErro('');
    setEnviando(true);
    const { error } = await supabaseNavegador().auth.signInWithPassword({
      email: String(dados.get('email') ?? '').trim(),
      password: String(dados.get('senha') ?? ''),
    });
    setEnviando(false);
    if (error) {
      setErro('E-mail ou senha incorretos.');
      return;
    }
    router.replace('/entrar/verificar');
  }

  return (
    <form action={entrar} className="grid gap-4">
      <Campo rotulo="E-mail" nome="email" type="email" autoComplete="username" required />
      <Campo rotulo="Senha" nome="senha" type="password" autoComplete="current-password" required />
      <button type="submit" className="botao-principal w-full" disabled={enviando}>
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
      <p aria-live="polite" className="min-h-5 text-sm font-semibold text-vermelho">
        {erro}
      </p>
    </form>
  );
}
