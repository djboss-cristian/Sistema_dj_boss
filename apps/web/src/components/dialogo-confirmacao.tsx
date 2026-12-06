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
      className="m-auto w-[min(92vw,26rem)] rounded-card border border-borda bg-superficie p-5 text-texto shadow-suave backdrop:bg-black/50"
    >
      <h2 id="titulo-confirmacao" className="text-lg font-bold">
        {titulo}
      </h2>
      <div className="mt-2 grid gap-2 text-sm">{children}</div>
      <p role="alert" className="min-h-5 text-sm font-semibold text-vermelho">
        {erro}
      </p>
      <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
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
