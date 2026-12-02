'use client';
import { useEffect } from 'react';

/** Registra o service worker que torna o app instalável e mostra a tela offline. */
export function RegistrarServiceWorker() {
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
  }, []);
  return null;
}
