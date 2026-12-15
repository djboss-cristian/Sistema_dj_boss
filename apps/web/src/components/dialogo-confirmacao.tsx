'use client';
import { useEffect, useRef } from 'react';

/**
 * Caixa de confirmação (elemento <dialog> nativo: prende o foco e fecha com Esc).
 * O foco começa em "Voltar", o lado seguro.
 */
export function DialogoConfirmacao({
  aberto,
  titulo,
  children,
  rotuloConfirmar,
  ocupado,
  erro,
  aoConfirmar,
  aoCancelar,
}: {
  aberto: boolean;
  titulo: string;
  children: React.ReactNode;
  rotuloConfirmar: string;
  ocupado: boolean;
  erro?: string;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="titulo-confirmacao"
      onCancel={(e) => {
        e.preventDefault();
        if (!ocupado) aoCancelar();
      }}
      className="m-auto w-[min(92vw,28rem)] rounded-camada border border-borda bg-superficie p-6 text-texto shadow-flutuante backdrop:bg-black/40"
    >
      <h2 id="titulo-confirmacao" className="text-xl font-semibold tracking-tight">
        {titulo}
      </h2>
      <div className="mt-3 grid gap-2 text-sm leading-relaxed text-texto-suave [&_strong]:text-texto">{children}</div>
      <p role="alert" aria-live="polite" className="mt-2 min-h-5 text-sm font-semibold text-vermelho">
        {erro}
      </p>
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" autoFocus onClick={aoCancelar} disabled={ocupado} className="botao-secundario">
          Voltar
        </button>
        <button type="button" onClick={aoConfirmar} disabled={ocupado} className="botao-principal">
          {ocupado ? 'Aguarde…' : rotuloConfirmar}
        </button>
      </div>
    </dialog>
  );
}
