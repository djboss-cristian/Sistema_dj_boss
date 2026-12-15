import type { Metadata } from 'next';
import { minhasMetas, type MinhaMeta } from '@djboss/crm';
import { formatarReais, hojeEmSaoPaulo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { nomeDaMeta, quantiaDaMeta } from '@/lib/comissao';
import { exigirModulo } from '@/lib/sessao';
import { Comemoracao } from '../../financeiro/metas/comemoracao';
import { metaVendedorComemoradaAcao } from '../acoes-comissao';
import { AbasCrm } from '../componentes';

export const metadata: Metadata = { title: 'Minhas metas' };

function CartaoMeta({ m }: { m: MinhaMeta }) {
  const nome = nomeDaMeta(m);
  return (
    <li className={`rounded-xl border p-4 transition-colors hover:shadow-[var(--sombra-media)] ${m.concluida ? 'border-verde/50' : 'border-borda'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">{nome}</h3>
        <span className="text-sm tabular-nums">
          {quantiaDaMeta(m.tipo, m.progresso)} de {quantiaDaMeta(m.tipo, m.alvo)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`Progresso: ${nome}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={m.percentual}
        className="mt-2 h-3 overflow-hidden rounded-full bg-superficie-2"
      >
        <div className={`h-full rounded-full transition-[width] duration-500 ease-[var(--curva)] ${m.concluida ? 'bg-verde' : 'bg-acento'}`} style={{ width: `${m.percentual}%` }} />
      </div>
      <p className="mt-1 text-sm text-texto-suave">
        {m.concluida
          ? 'Meta atingida.'
          : m.encerrada
            ? `Período encerrado com ${m.percentual}% da meta.`
            : `${m.percentual}% · faltam ${quantiaDaMeta(m.tipo, m.alvo - m.progresso)}.`}
      </p>
    </li>
  );
}

export default async function PaginaMinhasMetas() {
  const acesso = await exigirModulo('crm');
  const { ativas, concluidas } = await minhasMetas(db(), acesso, hojeEmSaoPaulo());
  const comemorar = concluidas
    .filter((m) => m.comemorar)
    .map((m) => ({
      id: m.id,
      nome: nomeDaMeta(m),
      icone: 'alvo',
      alvo: m.tipo === 'shows' ? `${m.alvo} shows` : formatarReais(m.alvo),
    }));

  return (
    <>
      <CabecalhoPagina titulo="Minhas metas" ajuda="Metas definidas pelo dono para você. O progresso conta só os shows confirmados da sua carteira." />
      <AbasCrm atual="/crm/metas" />
      <Comemoracao metas={comemorar} aoFechar={metaVendedorComemoradaAcao} />

      <section className="painel" aria-labelledby="t-ativas">
        <h2 id="t-ativas" className="text-xl font-bold">
          Em andamento
        </h2>
        {ativas.length === 0 ? (
          <p className="mt-2 text-sm text-texto-suave">Nenhuma meta em andamento. Quando o dono definir uma meta para você, ela aparece aqui.</p>
        ) : (
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {ativas.map((m) => (
              <CartaoMeta key={m.id} m={m} />
            ))}
          </ul>
        )}
      </section>

      <section className="painel mt-4" aria-labelledby="t-concluidas">
        <h2 id="t-concluidas" className="text-xl font-bold">
          Concluídas
        </h2>
        {concluidas.length === 0 ? (
          <p className="mt-2 text-sm text-texto-suave">Nenhuma meta concluída ainda.</p>
        ) : (
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {concluidas.map((m) => (
              <CartaoMeta key={m.id} m={m} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
