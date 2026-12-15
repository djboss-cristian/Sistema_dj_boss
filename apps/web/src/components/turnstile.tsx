'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Widget do Cloudflare Turnstile (CAPTCHA invisível).
 * Renderiza o widget, captura o token e devolve para validar no servidor.
 */
export function Turnstile({
  siteKey,
  onVerify,
  onError,
}: {
  siteKey: string;
  onVerify: (token: string) => void;
  onError?: (message: string) => void;
}) {
  const widgetRef = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState<string | null>(null);
  const [widgetId, setWidgetId] = useState<string | null>(null);

  useEffect(() => {
    // Carrega o script do Turnstile se ainda não estiver presente.
    if (typeof window === 'undefined' || document.getElementById('turnstile-script')) return;
    const script = document.createElement('script');
    script.id = 'turnstile-script';
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    if (!widgetRef.current || typeof window === 'undefined' || !(window as any).turnstile) return;

    const id = (window as any).turnstile.render(widgetRef.current!, {
      sitekey: siteKey,
      size: 'invisible',
      callback: (t: string) => {
        setToken(t);
        onVerify(t);
      },
      'error-callback': (err: any) => {
        const msg = err?.message || 'Falha de verificação do Turnstile.';
        setWidgetId(null);
        onError?.(msg);
      },
      'expired-callback': () => {
        setToken(null);
        setWidgetId(null);
        // Re-renderiza para permitir nova tentativa se o usuário tentar enviar de novo.
        if (widgetRef.current && typeof window !== 'undefined' && (window as any).turnstile) {
          (window as any).turnstile.reset();
        }
      },
    });
    setWidgetId(id);

    return () => {
      if (id && typeof window !== 'undefined' && (window as any).turnstile) {
        (window as any).turnstile.remove(id);
      }
    };
  }, [widgetRef.current, siteKey]);

  return <div ref={widgetRef} className="sr-only" aria-hidden={true} />;
}

/**
 * Executa a verificação manualmente (útil ao submeter o formulário).
 * Deve ser chamado após garantir que o token existe.
 */
export function executarTurnstile(siteKey: string): Promise<string> {
  if (typeof window === 'undefined' || !(window as any).turnstile) {
    return Promise.reject(new Error('Turnstile não disponível.'));
  }
  return new Promise((resolve, reject) => {
    const callback = (token: string) => resolve(token);
    const errorCallback = (err: any) => reject(new Error(err?.message || 'Turnstile falhou.'));
    // Cria um container temporário para renderização explícita.
    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '-9999px';
    document.body.appendChild(container);
    const id = (window as any).turnstile.render(container, {
      sitekey: siteKey,
      size: 'invisible',
      callback,
      'error-callback': errorCallback,
      'expired-callback': () => reject(new Error('Token expirou.')),
    });
    // Limpa após 30s.
    setTimeout(() => {
      try {
        (window as any).turnstile.remove(id);
        document.body.removeChild(container);
      } catch {}
    }, 30000);
  });
}
