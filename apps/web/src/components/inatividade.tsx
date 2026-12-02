'use client';
import { useEffect } from 'react';
import { supabaseNavegador } from '@/lib/supabase/navegador';

/** Bloqueio automático: sem uso por X minutos, a sessão é encerrada. */
export function BloqueioPorInatividade({ minutos }: { minutos: number }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sair = async () => {
      await supabaseNavegador().auth.signOut();
      window.location.href = '/entrar?motivo=inatividade';
    };
    const reiniciar = () => {
      clearTimeout(timer);
      timer = setTimeout(sair, minutos * 60_000);
    };
    const eventos = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    eventos.forEach((e) => window.addEventListener(e, reiniciar, { passive: true }));
    reiniciar();
    return () => {
      clearTimeout(timer);
      eventos.forEach((e) => window.removeEventListener(e, reiniciar));
    };
  }, [minutos]);
  return null;
}

export function BotaoSair() {
  return (
    <button
      type="button"
      className="botao-secundario min-h-11 px-4 text-sm"
      onClick={async () => {
        await supabaseNavegador().auth.signOut();
        window.location.href = '/entrar';
      }}
    >
      Sair
    </button>
  );
}
