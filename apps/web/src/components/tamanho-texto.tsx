'use client';
import { useEffect } from 'react';

/** Texto grande: aumenta a base das medidas (rem) enquanto a pessoa está no app. */
export function AplicarTamanhoDoTexto({ grande }: { grande: boolean }) {
  useEffect(() => {
    const raiz = document.documentElement;
    raiz.style.fontSize = grande ? '112.5%' : '';
    return () => {
      raiz.style.fontSize = '';
    };
  }, [grande]);
  return null;
}
