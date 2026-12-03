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
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 z-10 border-b border-borda bg-fundo/95 backdrop-blur lg:h-dvh lg:border-b-0 lg:border-r lg:p-4">
        <div className="costura mx-3 mt-3 rounded-xl bg-couro px-4 py-3 text-sobre-couro lg:mx-0 lg:mt-0">
          <p className="font-titulo text-2xl font-bold leading-none">DJ Boss</p>
          <p className="mt-1 truncate text-sm text-sobre-couro/85">{acesso.nome}</p>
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
