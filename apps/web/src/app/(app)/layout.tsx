import { cookies, headers } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { destinoDaTelaInicial, itensDoMenu, lerMinhasPreferencias, listarArtistas, nomesDoUsuario, tem } from '@djboss/core';
import { podeEnviarCupom } from '@djboss/financeiro';
import { AvisoDesfazer } from '@/components/aviso-desfazer';
import { Menu } from '@/components/menu';
import { SeletorArtista } from '@/components/seletor-artista';
import { artistaAtual } from '@/lib/escopo';
import { ProvedorSaldos } from '@/components/saldos';
import { AvisosNoNavegador } from '@/components/avisos';
import { AlternarTema } from '@/components/tema';
import { BloqueioPorInatividade, BotaoSair } from '@/components/inatividade';
import { AplicarTamanhoDoTexto } from '@/components/tamanho-texto';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { limitesDeSessao } from '@/lib/limites-sessao';
import { obterAcesso } from '@/lib/sessao';
import { CABECALHO_ENTRADA } from '@/lib/tela-inicial';
import { SincronizarFila } from './financeiro/novo/sincronizar-fila';

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const acesso = await obterAcesso();
  const prefs = await lerMinhasPreferencias(db(), acesso, { cfg: await limitesDeSessao(), minutosPadrao: env.minutosInatividade });
  const tema = (await cookies()).get('tema')?.value === 'escuro' ? 'escuro' : 'claro';
  // Seletor de artista ativo: só quando a pessoa pode ver o CRM (onde as pessoas são gerenciadas) e há mais de um.
  const artistas = tem(acesso, 'crm', 'ver') ? await listarArtistas(db(), acesso).catch(() => []) : [];
  const artista = await artistaAtual();
  // "Tela inicial": quem abre "/" pelo navegador vai para a tela escolhida (se puder vê-la).
  // Clicar em "Painel do dia" no menu não passa por aqui (o proxy só marca a abertura pelo navegador).
  if ((await headers()).get(CABECALHO_ENTRADA)) {
    const destino = destinoDaTelaInicial(acesso, prefs.tela_inicial);
    if (destino) redirect(destino);
  }

  return (
    <div className={`fundo-brilho min-h-dvh lg:grid lg:grid-cols-[15rem_1fr] ${prefs.densidade === 'compacta' ? 'densidade-compacta' : ''}`}>
      <aside className="vidro-barra sticky top-0 z-10 border-b border-borda lg:h-dvh lg:border-b-0 lg:border-r lg:p-4">
        <div className="flex items-center gap-3 px-4 pt-3 lg:px-2 lg:pt-1">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-acento text-sm font-semibold text-sobre-acento">
            DJ
          </span>
          <div className="min-w-0">
            <p className="text-lg font-semibold leading-none tracking-tight">DJ Boss</p>
            <Link href="/conta" title="Minhas configurações" className="mt-0.5 block truncate text-sm text-texto-suave underline-offset-2 hover:text-texto hover:underline">
              {nomesDoUsuario(acesso.nome).menu}
            </Link>
          </div>
        </div>
        {artistas.length > 1 && (
          <div className="px-4 pt-3 lg:px-2">
            <SeletorArtista artistas={artistas} atual={artista} />
          </div>
        )}
        <div className="lg:mt-4">
          <Menu itens={itensDoMenu(acesso)} cupom={podeEnviarCupom(acesso)} />
        </div>
        <div className="hidden gap-2 lg:mt-6 lg:grid">
          <AlternarTema inicial={tema} />
          <BotaoSair />
        </div>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16 pt-6 sm:px-6 lg:pt-10">
        <ProvedorSaldos iniciarVisivel={!prefs.ocultar_saldos}>{children}</ProvedorSaldos>
        <div className="mt-12 flex gap-2 lg:hidden">
          <AlternarTema inicial={tema} />
          <BotaoSair />
        </div>
      </main>
      <AvisoDesfazer />
      <BloqueioPorInatividade minutos={prefs.minutos_inatividade} />
      <AplicarTamanhoDoTexto grande={prefs.tamanho_texto === 'grande'} />
      {tem(acesso, 'financeiro', 'editar') && <SincronizarFila usuarioId={acesso.usuarioId} />}
      {tem(acesso, 'financeiro', 'ver') && <AvisosNoNavegador />}
    </div>
  );
}
