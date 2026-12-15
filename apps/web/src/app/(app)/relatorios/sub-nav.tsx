'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function SubNavRelatorios({ abas }: { abas: { href: string; texto: string }[] }) {
  const atual = usePathname();
  const ativo = (href: string) => (href === '/relatorios' ? atual === href : atual.startsWith(href));
  return (
    <nav aria-label="Seções de relatórios" className="-mx-4 mb-6 sm:mx-0">
      <ul className="relative flex gap-1 overflow-x-auto border-b border-borda px-4 sm:px-0">
        {abas.map((a) => (
          <li key={a.href} className="shrink-0">
            <Link
              href={a.href}
              aria-current={ativo(a.href) ? 'page' : undefined}
              className="flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-semibold text-texto-suave hover:text-texto aria-[current=page]:border-acento aria-[current=page]:text-texto"
            >
              {a.texto}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
