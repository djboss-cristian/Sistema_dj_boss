'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { GRUPOS_FINANCEIRO, type GrupoAbaFinanceiro } from './abas';

const ICONES: Record<string, React.ReactNode> = {
  lancar: (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v4m0 16v4M3 12h4m16 0h4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
    </svg>
  ),
  acompanhar: (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </svg>
  ),
  rotina: (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v16m8-8H4" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  analisar: (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 18h18M3 12h18M3 6h18" />
    </svg>
  ),
  configurar: (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1l2.1-2.1M17 7l2.1-2.1" />
    </svg>
  ),
};

const CHAVE_GRUPO: Record<string, string> = {};
GRUPOS_FINANCEIRO.forEach((g) => { g.abas.forEach((a) => { CHAVE_GRUPO[a.chave] = g.id; }); });

export interface AbaComGrupo { chave: string; href: string; texto: string; grupo: string; atalho?: string; }

export function expandirGrupos(grupos: readonly GrupoAbaFinanceiro[]): AbaComGrupo[] {
  return grupos.flatMap((g) => g.abas.map((a) => ({ ...a, grupo: g.id })));
}

export function organizarPorGrupo(ordemSalva: string[], podeEditar: boolean) {
  const todas = expandirGrupos(GRUPOS_FINANCEIRO).filter((a) => a.chave !== 'cupons' || podeEditar);
  const mapaOrdem = new Map(ordemSalva.map((k, i) => [k, i]));
  const maxOrdem = ordemSalva.length;
  const ordenadas = [...todas].sort((a, b) => {
    const oa = mapaOrdem.get(a.chave) ?? maxOrdem + 1;
    const ob = mapaOrdem.get(b.chave) ?? maxOrdem + 1;
    return oa - ob || a.chave.localeCompare(b.chave);
  });
  const grupos = GRUPOS_FINANCEIRO.map((g) => {
    const abasDoGrupo = ordenadas.filter((a) => a.grupo === g.id);
    return { ...g, icone: ICONES[g.id] ?? null, abas: abasDoGrupo.map(({ href, texto, atalho }) => ({ href, texto, atalho })) };
  }).filter((g) => g.abas.length > 0);
  return { grupos, todas: ordenadas };
}

export function useGruposExpansao() {
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setExpandidos((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  return { expandidos, toggle };
}

export function SubNavFinanceiroAgrupado({
  grupos,
  podeEditar,
  onNovoLancamento,
}: {
  grupos: ReturnType<typeof organizarPorGrupo>['grupos'];
  podeEditar: boolean;
  onNovoLancamento?: () => void;
}) {
  const pathname = usePathname();
  const ativo = (href: string) => (href === '/financeiro' ? pathname === href : pathname.startsWith(href));
  const { expandidos, toggle } = useGruposExpansao();
  const ehMobile = typeof window !== 'undefined' && window.innerWidth < 1024;

  return (
    <nav aria-label="Seções do financeiro agrupadas" className="vidro-barra z-[5] -mx-4 mb-6 border-y border-borda py-2 sm:mx-0 sm:rounded-full sm:border lg:sticky lg:top-3">
      <ul className="relative flex flex-col gap-1.5 overflow-x-auto px-4 sm:px-1 lg:flex-row lg:flex-wrap lg:gap-1 lg:items-center">
        {grupos.map((grupo) => {
          const temAtivo = grupo.abas.some((a) => ativo(a.href));
          const expandido = ehMobile ? expandidos.has(grupo.id) : true;
          return (
            <li key={grupo.id} className="shrink-0">
              <div
                className={`flex items-center gap-2 px-2 py-1.5 rounded-xl transition-colors ${temAtivo ? 'bg-acento-suave/50' : 'hover:bg-superficie-2/50'}`}
                role={ehMobile ? 'button' : undefined}
                tabIndex={ehMobile ? 0 : undefined}
                onClick={ehMobile ? () => toggle(grupo.id) : undefined}
                onKeyDown={ehMobile ? (e) => { if (e.key === 'Enter' || e.key === ' ') toggle(grupo.id); } : undefined}
              >
                <span className="shrink-0 text-texto-suave/70">{grupo.icone}</span>
                <span className="font-semibold text-sm text-texto">{grupo.titulo}</span>
                <span className="text-xs text-texto-suave ml-auto">{grupo.abas.length}</span>
                {ehMobile && (
                  <svg aria-hidden viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 text-texto-suave transition-transform ${expandido ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                )}
              </div>
              {expandido && (
                <ul className={`flex flex-wrap gap-1 px-2 transition-all duration-200 ${ehMobile ? 'mt-1 ml-6 border-l border-borda/50' : ''}`} role="group" aria-label={grupo.titulo}>
                  {grupo.abas.map((aba, i) => (
                    <li key={aba.href || i} className="shrink-0">
                      <Link href={aba.href} aria-current={ativo(aba.href) ? 'page' : undefined} className={`flex min-h-10 items-center gap-2 rounded-full px-3.5 text-sm font-semibold ${ativo(aba.href) ? 'bg-acento-suave text-acento' : 'text-texto-suave hover:bg-superficie-2/80 hover:text-texto'}`} title={aba.atalho ? `${aba.texto} (${aba.atalho})` : undefined}>
                        {aba.texto}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}

        {podeEditar && (
          <li className="shrink-0 lg:ml-auto">
            <button onClick={onNovoLancamento} className="flex min-h-10 items-center gap-2 rounded-full bg-acento px-4 text-sm font-semibold text-sobre-acento hover:bg-acento-forte active:scale-[0.98] shadow-suave" aria-label="Novo lançamento">
              <span aria-hidden className="text-xl leading-none">+</span>
              <span>Novo lançamento</span>
            </button>
          </li>
        )}

        <li className="shrink-0 lg:ml-auto">
          <Link href="/financeiro/abas" aria-current={pathname === '/financeiro/abas' ? 'page' : undefined} className="flex min-h-10 items-center rounded-full px-3.5 text-sm text-texto-suave hover:bg-superficie-2/80 hover:text-texto aria-[current=page]:bg-acento-suave aria-[current=page]:text-acento" title="Mudar a ordem das abas">
            <span aria-hidden>⇅</span>
            <span className="sr-only">Organizar abas</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}

export { CHAVE_GRUPO };
