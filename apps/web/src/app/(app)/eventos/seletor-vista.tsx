'use client';
import Link from 'next/link';
import { salvarVistaAgendaAcao } from './acoes';

export type OpcaoDeVista = { vista: 'mes' | 'semana' | 'dia' | 'cascata'; texto: string; href: string };

/** Controle segmentado Mês · Semana · Dia · Cascata. Ao escolher, guarda a preferência sem travar a troca. */
export function SeletorVista({ atual, opcoes }: { atual: OpcaoDeVista['vista']; opcoes: OpcaoDeVista[] }) {
  return (
    <nav aria-label="Modo de visualização" className="segmento max-w-full self-start lg:self-auto">
      {opcoes.map((o) => (
        <Link
          key={o.vista}
          href={o.href}
          aria-current={atual === o.vista ? 'page' : undefined}
          className="min-w-0 justify-center px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento sm:px-4"
          onClick={() => {
            const preferida = o.vista === 'cascata' ? 'cascata' : 'calendario';
            // Falhou? A vista troca do mesmo jeito.
            void salvarVistaAgendaAcao(preferida).catch(() => undefined);
          }}
        >
          {o.texto}
        </Link>
      ))}
    </nav>
  );
}
