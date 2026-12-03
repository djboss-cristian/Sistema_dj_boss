'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ItemMenu } from '@djboss/core';

const ROTULOS: Record<ItemMenu, { texto: string; href: string }> = {
  painel: { texto: 'Painel do dia', href: '/' },
  financeiro: { texto: 'Financeiro', href: '/financeiro' },
  eventos: { texto: 'Eventos e agenda', href: '/eventos' },
  crm: { texto: 'CRM', href: '/crm' },
  producao: { texto: 'Produção', href: '/producao' },
  configuracao: { texto: 'Configuração', href: '/configuracao' },
  usuarios: { texto: 'Usuários', href: '/usuarios' },
  relatorios: { texto: 'Relatórios', href: '/relatorios' },
  assistente: { texto: 'Assistente', href: '/assistente' },
};

/** Recebe só as abas que a pessoa pode ver (calculadas no servidor). */
export function Menu({ itens }: { itens: ItemMenu[] }) {
  const atual = usePathname();
  const ativo = (href: string) => (href === '/' ? atual === '/' : atual.startsWith(href));
  return (
    <nav aria-label="Menu principal">
      <ul className="flex gap-1 overflow-x-auto px-3 py-2 lg:flex-col lg:overflow-visible lg:px-0 lg:py-0">
        {itens.map((i) => {
          const { texto, href } = ROTULOS[i];
          return (
            <li key={i} className="shrink-0">
              <Link
                href={href}
                aria-current={ativo(href) ? 'page' : undefined}
                className="flex min-h-11 items-center rounded-lg px-3 text-[0.95rem] font-semibold text-texto-suave transition-colors hover:bg-superficie-2 hover:text-texto aria-[current=page]:bg-couro aria-[current=page]:text-sobre-couro"
              >
                {texto}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
