import { cookies } from 'next/headers';
import { itensDoMenu, tem } from '@djboss/core';
import { Menu } from '@/components/menu';
import { ProvedorSaldos } from '@/components/saldos';
import { AvisosNoNavegador } from '@/components/avisos';
import { AlternarTema } from '@/components/tema';
import { BloqueioPorInatividade, BotaoSair } from '@/components/inatividade';
import { env } from '@/lib/env';
import { obterAcesso } from '@/lib/sessao';
import { SincronizarFila } from './financeiro/novo/sincronizar-fila';

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const acesso = await obterAcesso();
  const tema = (await cookies()).get('tema')?.value === 'escuro' ? 'escuro' : 'claro';

  return (
    <div className="fundo-brilho min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="vidro-barra sticky top-0 z-10 border-b border-borda lg:h-dvh lg:border-b-0 lg:border-r lg:p-4">
        <div className="flex items-center gap-3 px-4 pt-3 lg:px-2 lg:pt-1">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-acento text-sm font-semibold text-sobre-acento">
            DJ
          </span>
          <div className="min-w-0">
            <p className="text-lg font-semibold leading-none tracking-tight">DJ Boss</p>
            <p className="mt-0.5 truncate text-sm text-texto-suave">{acesso.nome}</p>
          </div>
        </div>
        <div className="lg:mt-4">
          <Menu itens={itensDoMenu(acesso)} />
        </div>
        <div className="hidden gap-2 lg:mt-6 lg:grid">
          <AlternarTema inicial={tema} />
          <BotaoSair />
        </div>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16 pt-6 sm:px-6 lg:pt-10">
        <ProvedorSaldos>{children}</ProvedorSaldos>
        <div className="mt-12 flex gap-2 lg:hidden">
          <AlternarTema inicial={tema} />
          <BotaoSair />
        </div>
      </main>
      <BloqueioPorInatividade minutos={env.minutosInatividade} />
      {tem(acesso, 'financeiro', 'editar') && <SincronizarFila usuarioId={acesso.usuarioId} />}
      {tem(acesso, 'financeiro', 'ver') && <AvisosNoNavegador />}
    </div>
  );
}
