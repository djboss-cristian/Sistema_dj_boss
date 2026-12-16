'use client';
import { useEffect, useRef } from 'react';

type TurnstileApi = {
  render: (elemento: HTMLElement, opcoes: Record<string, unknown>) => string;
  remove: (id: string) => void;
  execute: (id?: string) => void;
  reset: (id?: string) => void;
};

function apiTurnstile(): TurnstileApi | undefined {
  return typeof window === 'undefined' ? undefined : (window as unknown as { turnstile?: TurnstileApi }).turnstile;
}

/** Carrega o script uma vez e só resolve quando `window.turnstile` existir (com timeout). */
function garantirScriptTurnstile(timeoutMs = 15000): Promise<TurnstileApi> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Turnstile não disponível.'));
  const existente = apiTurnstile();
  if (existente) return Promise.resolve(existente);
  return new Promise<TurnstileApi>((resolve, reject) => {
    const inicio = Date.now();
    const script = document.getElementById('turnstile-script') as HTMLScriptElement | null;
    if (!script) {
      const novo = document.createElement('script');
      novo.id = 'turnstile-script';
      novo.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      novo.async = true;
      novo.defer = true;
      document.head.appendChild(novo);
    }
    const sondar = () => {
      const api = apiTurnstile();
      if (api) return resolve(api);
      if (Date.now() - inicio > timeoutMs) return reject(new Error('Verificação de segurança não carregou. Tente de novo.'));
      window.setTimeout(sondar, 100);
    };
    sondar();
  });
}

/**
 * Widget do Cloudflare Turnstile (invisível). Monta o widget quando o script
 * termina de carregar e avisa o formulário quando há token. Cada envio pede um
 * token novo via `executarTurnstile` (o token é de uso único).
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
  const callbacks = useRef({ onVerify, onError });
  callbacks.current = { onVerify, onError };

  useEffect(() => {
    let cancelado = false;
    let id: string | undefined;
    let api: TurnstileApi | undefined;
    void (async () => {
      try {
        api = await garantirScriptTurnstile();
      } catch (e) {
        if (!cancelado) callbacks.current.onError?.(e instanceof Error ? e.message : 'Falha de verificação do Turnstile.');
        return;
      }
      if (cancelado || !widgetRef.current) return;
      id = api.render(widgetRef.current, {
        sitekey: siteKey,
        size: 'invisible',
        callback: (t: string) => callbacks.current.onVerify(t),
        'error-callback': (err: { message?: string }) =>
          callbacks.current.onError?.(err?.message || 'Falha de verificação do Turnstile.'),
        'expired-callback': () => {
          try {
            api?.reset(id);
          } catch {
            /* widget já removido */
          }
        },
      });
    })();
    return () => {
      cancelado = true;
      if (id) {
        try {
          api?.remove(id);
        } catch {
          /* widget já removido */
        }
      }
    };
  }, [siteKey]);

  return <div ref={widgetRef} className="sr-only" aria-hidden={true} />;
}

/**
 * Pede um token novo do Turnstile no envio do formulário.
 * Rejeita se o script não carregar, se o widget falhar ou se passar do tempo limite.
 */
export async function executarTurnstile(siteKey: string, timeoutMs = 20000): Promise<string> {
  const api = await garantirScriptTurnstile();
  return new Promise<string>((resolve, reject) => {
    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '-9999px';
    container.style.top = '-9999px';
    document.body.appendChild(container);
    let encerrado = false;
    const limpar = () => {
      try {
        api.remove(id);
      } catch {
        /* já removido */
      }
      container.remove();
    };
    const concluir = (fn: () => void) => {
      if (encerrado) return;
      encerrado = true;
      window.clearTimeout(temporizador);
      fn();
      limpar();
    };
    const id = api.render(container, {
      sitekey: siteKey,
      size: 'invisible',
      callback: (t: string) => concluir(() => resolve(t)),
      'error-callback': (err: { message?: string }) =>
        concluir(() => reject(new Error(err?.message || 'Verificação de segurança falhou.'))),
      'expired-callback': () => concluir(() => reject(new Error('Verificação de segurança expirou. Tente de novo.'))),
    });
    const temporizador = window.setTimeout(
      () => concluir(() => reject(new Error('Verificação de segurança demorou demais. Tente de novo.'))),
      timeoutMs,
    );
  });
}
