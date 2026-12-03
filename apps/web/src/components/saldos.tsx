'use client';
import { createContext, useContext, useState } from 'react';

/**
 * Saldos ficam ocultos até a pessoa pedir para mostrar. A escolha vale enquanto o app
 * estiver aberto (troca de tela não esconde de novo); ao recarregar, volta a ficar oculto.
 */
const Contexto = createContext<{ visivel: boolean; alternar: () => void }>({ visivel: false, alternar: () => {} });

export function ProvedorSaldos({ children }: { children: React.ReactNode }) {
  const [visivel, setVisivel] = useState(false);
  return <Contexto.Provider value={{ visivel, alternar: () => setVisivel((v) => !v) }}>{children}</Contexto.Provider>;
}

/** Para gráficos e números que revelam saldo: só mostram com "Mostrar saldos" ligado. */
export const useSaldosVisiveis = () => useContext(Contexto).visivel;

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Um saldo: "R$ ••••" enquanto oculto. */
export function Saldo({ centavos, className = '' }: { centavos: number; className?: string }) {
  const { visivel } = useContext(Contexto);
  if (!visivel) {
    return (
      <span className={`whitespace-nowrap tracking-widest text-texto-suave ${className}`} aria-label="Saldo oculto">
        R$ ••••
      </span>
    );
  }
  return (
    <span className={`whitespace-nowrap tabular-nums ${centavos < 0 ? 'text-vermelho' : ''} ${className}`}>
      {centavos < 0 ? '− ' : ''}
      {reais(Math.abs(centavos))}
    </span>
  );
}

export function BotaoSaldos({ className = '' }: { className?: string }) {
  const { visivel, alternar } = useContext(Contexto);
  return (
    <button type="button" onClick={alternar} aria-pressed={visivel} className={`botao-secundario min-h-10 px-3 text-sm ${className}`}>
      <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        {visivel && <path d="M3 3l18 18" />}
      </svg>
      {visivel ? 'Ocultar saldos' : 'Mostrar saldos'}
    </button>
  );
}
