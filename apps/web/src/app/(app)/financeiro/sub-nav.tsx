'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function SubNavFinanceiro({ abas }: { abas: { href: string; texto: string }[] }) {
  const atual = usePathname();
  const ativo = (href: string) => (href === '/financeiro' ? atual === href : atual.startsWith(href));
  return (
    <nav aria-label="Seções do financeiro" className="-mx-4 mb-6 sm:mx-0">
      {/* relative: o texto só para leitor de tela (absolute) fica preso dentro da rolagem das abas. */}
      <ul className="relative flex gap-1 overflow-x-auto border-b border-borda px-4 sm:px-0">
        {abas.map((a) => (
          <li key={a.href} className="shrink-0">
            <Link
              href={a.href}
              aria-current={ativo(a.href) ? 'page' : undefined}
              className="flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-semibold text-texto-suave hover:text-texto aria-[current=page]:border-couro aria-[current=page]:text-texto"
            >
              {a.texto}
            </Link>
          </li>
        ))}
        <li className="shrink-0">
          <Link
            href="/financeiro/abas"
            aria-current={atual === '/financeiro/abas' ? 'page' : undefined}
            className="flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm text-texto-suave hover:text-texto aria-[current=page]:border-couro"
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
