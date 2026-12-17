'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ItemMenu } from '@djboss/core';
import { ITENS_MENU, ORDEM_MENU } from '@/lib/menu';

const TITULOS_GRUPO: Record<string, string> = {
  operacao: 'Trabalho',
  sistema: 'Sistema',
};

/** Ícones de traço fino (24×24), um por área. */
const ICONES: Record<ItemMenu, React.ReactNode> = {
  painel: <path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z" />,
  financeiro: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="3" />
      <path d="M3 10h18M16 15h2" />
    </>
  ),
  eventos: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  crm: <path d="M4 5h16l-6 7v6l-4 2v-8z" />,
  producao: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  pessoas: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.7-3.8 3.4-6 7-6s6.3 2.2 7 6" />
    </>
  ),
  configuracao: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
    </>
  ),
  lixeira: <path d="M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  usuarios: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c1.9.6 3.1 2.4 3.5 5.5" />
    </>
  ),
  relatorios: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  assistente: <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" />,
};

const CUPOM = {
  chave: 'cupom',
  texto: 'Enviar cupom',
  href: '/cupom',
  icone: <path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3" />,
};

function ItemLink({ href, texto, icone, ativo }: { href: string; texto: string; icone: React.ReactNode; ativo: boolean }) {
  return (
    <Link
      href={href}
      aria-current={ativo ? 'page' : undefined}
      className="flex min-h-11 items-center gap-2.5 rounded-full px-3.5 text-[0.95rem] font-semibold text-texto-suave hover:bg-superficie-2/80 hover:text-texto aria-[current=page]:bg-acento-suave aria-[current=page]:text-acento"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        {icone}
      </svg>
      {texto}
    </Link>
  );
}

export function Menu({ itens, cupom = false }: { itens: ItemMenu[]; cupom?: boolean }) {
  const atual = usePathname();
  const ativo = (href: string) => (href === '/' ? atual === '/' : atual.startsWith(href));
  const visiveis = ORDEM_MENU.filter((k) => itens.includes(k));
  const operacao = visiveis.filter((k) => ITENS_MENU[k].grupo === 'operacao');
  const sistema = visiveis.filter((k) => ITENS_MENU[k].grupo === 'sistema');

  const renderItem = (k: ItemMenu) => {
    const item = ITENS_MENU[k];
    return (
      <li key={item.chave} className="shrink-0">
        <ItemLink href={item.href} texto={item.texto} icone={ICONES[item.chave]} ativo={ativo(item.href)} />
      </li>
    );
  };

  return (
    <nav aria-label="Menu principal">
      {/* Mobile: experiência horizontal simples (sem agrupamento visual). */}
      <div className="relative lg:hidden">
        <ul className="flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {cupom && (
            <li className="shrink-0">
              <ItemLink href={CUPOM.href} texto={CUPOM.texto} icone={CUPOM.icone} ativo={ativo(CUPOM.href)} />
            </li>
          )}
          {[...operacao, ...sistema].map(renderItem)}
        </ul>
        {/* Dica de que o menu continua à direita (a rolagem horizontal é nativa, sem sequestrar). */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-fundo to-transparent"
        />
      </div>
      <div className="hidden lg:block">
        <p className="px-3 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-texto-suave/70">{TITULOS_GRUPO.operacao}</p>
        <ul className="mt-2 flex flex-col gap-1">
          {cupom && (
            <li>
              <ItemLink href={CUPOM.href} texto={CUPOM.texto} icone={CUPOM.icone} ativo={ativo(CUPOM.href)} />
            </li>
          )}
          {operacao.map(renderItem)}
        </ul>
        {sistema.length > 0 && (
          <>
            <div className="mx-3 my-4 border-t border-borda/70" aria-hidden />
            <p className="px-3 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-texto-suave/70">{TITULOS_GRUPO.sistema}</p>
            <ul className="mt-2 flex flex-col gap-1">{sistema.map(renderItem)}</ul>
          </>
        )}
      </div>
    </nav>
  );
}
