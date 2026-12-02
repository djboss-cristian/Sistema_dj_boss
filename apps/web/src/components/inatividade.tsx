'use client';
import { useEffect } from 'react';
import { supabaseNavegador } from '@/lib/supabase/navegador';

/** Ao sair, apaga as telas guardadas para uso offline (a fila não enviada continua, marcada com o usuário). */
async function sairDaConta() {
  await supabaseNavegador().auth.signOut();
  try {
    navigator.serviceWorker?.controller?.postMessage('limpar-paginas');
    if ('caches' in window) await caches.delete('djboss-paginas');
  } catch {
    /* sem service worker: nada guardado */
  }
}

/** Bloqueio automático: sem uso por X minutos, a sessão é encerrada. */
export function BloqueioPorInatividade({ minutos }: { minutos: number }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sair = async () => {
      await sairDaConta();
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
        await sairDaConta();
        window.location.href = '/entrar';
      }}
    >
      Sair
    </button>
  );
}
