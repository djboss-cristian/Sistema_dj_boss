'use client';
import { useState } from 'react';

/** Alterna claro e escuro em um toque. A escolha fica salva neste aparelho. */
export function AlternarTema({ inicial }: { inicial: 'claro' | 'escuro' }) {
  const [tema, setTema] = useState(inicial);
  function trocar() {
    const novo = tema === 'claro' ? 'escuro' : 'claro';
    setTema(novo);
    document.documentElement.dataset.tema = novo;
    document.cookie = `tema=${novo}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <button type="button" onClick={trocar} className="botao-secundario min-h-11 px-4 text-sm" aria-pressed={tema === 'escuro'}>
      {tema === 'claro' ? 'Tema escuro' : 'Tema claro'}
    </button>
  );
}
