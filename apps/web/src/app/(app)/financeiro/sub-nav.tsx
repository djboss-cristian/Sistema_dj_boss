'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function SubNavFinanceiro({ abas }: { abas: { href: string; texto: string }[] }) {
  const atual = usePathname();
  const ativo = (href: string) => (href === '/financeiro' ? atual === href : atual.startsWith(href));
  return (
    <nav aria-label="Seções do financeiro" className="vidro-barra z-[5] -mx-4 mb-6 border-y border-borda py-2 sm:mx-0 sm:rounded-full sm:border lg:sticky lg:top-3">
      {/* relative: o texto só para leitor de tela (absolute) fica preso dentro da rolagem das abas. */}
      <ul className="relative flex gap-1 overflow-x-auto px-4 sm:px-1">
        {abas.map((a) => (
          <li key={a.href} className="shrink-0">
            <Link
              href={a.href}
              aria-current={ativo(a.href) ? 'page' : undefined}
              className="flex min-h-10 items-center rounded-full px-3.5 text-sm font-semibold text-texto-suave hover:bg-superficie-2/80 hover:text-texto aria-[current=page]:bg-acento-suave aria-[current=page]:text-acento"
            >
              {a.texto}
            </Link>
          </li>
        ))}
        <li className="shrink-0">
          <Link
            href="/financeiro/abas"
            aria-current={atual === '/financeiro/abas' ? 'page' : undefined}
            className="flex min-h-10 items-center rounded-full px-3.5 text-sm text-texto-suave hover:bg-superficie-2/80 hover:text-texto aria-[current=page]:bg-acento-suave aria-[current=page]:text-acento"
            title="Mudar a ordem das abas"
          >
            <span aria-hidden>⇅</span>
            <span className="sr-only">Organizar abas</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}
