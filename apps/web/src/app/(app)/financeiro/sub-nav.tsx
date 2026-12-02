'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ABAS = [
  { href: '/financeiro', texto: 'Visão geral' },
  { href: '/financeiro/lancamentos', texto: 'Lançamentos' },
  { href: '/financeiro/repasses', texto: 'Repasses' },
  { href: '/financeiro/cartoes', texto: 'Cartões e faturas' },
  { href: '/financeiro/despesas-fixas', texto: 'Despesas fixas' },
  { href: '/financeiro/fluxo', texto: 'Fluxo de caixa' },
  { href: '/financeiro/orcamento', texto: 'Orçamento' },
  { href: '/financeiro/cadastros', texto: 'Contas e cartões' },
];

export function SubNavFinanceiro() {
  const atual = usePathname();
  const ativo = (href: string) => (href === '/financeiro' ? atual === href : atual.startsWith(href));
  return (
    <nav aria-label="Seções do financeiro" className="-mx-4 mb-6 sm:mx-0">
      <ul className="flex gap-1 overflow-x-auto border-b border-borda px-4 sm:px-0">
        {ABAS.map((a) => (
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
      </ul>
    </nav>
  );
}
