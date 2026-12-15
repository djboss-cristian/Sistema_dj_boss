import type { Metadata } from 'next';
import Link from 'next/link';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { listarQuadro, type CartaoDoQuadro } from '@djboss/producao';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { agruparPorMes, tituloDoMes } from '../eventos/calendario';
import { SeloEvento } from '../eventos/componentes';
import { BarraProgresso } from './barra-progresso';
import { mesValido, plural, resumosPorMes } from './resumo';

export const metadata: Metadata = { title: 'Produção' };

const COLUNAS: { status: CartaoDoQuadro['statusFicha']; titulo: string; vazio: string }[] = [
  { status: 'sem_ficha', titulo: 'Sem ficha', vazio: 'Todo show já tem ficha aberta.' },
  { status: 'em_edicao', titulo: 'Em edição', vazio: 'Nenhuma ficha em edição.' },
  { status: 'pronta', titulo: 'Pronta', vazio: 'Nenhuma ficha pronta ainda.' },
];

function Cartao({ c }: { c: CartaoDoQuadro }) {
  const pend = c.pendentes ?? 0;
  const borda = c.statusFicha === 'sem_ficha' ? 'border-l-borda' : pend > 0 ? 'border-l-amarelo' : 'border-l-verde';
  return (
    <li>
      <Link
        href={`/producao/${c.eventoId}`}
        className={`painel block border-l-4 ${borda} hover:-translate-y-0.5 hover:shadow-[var(--sombra-media)]`}
      >
        <p className="text-sm text-texto-suave">
          {dataBR(c.data)} · {c.cidade}
        </p>
        <p className="font-semibold">{c.nome}</p>
        <BarraProgresso progresso={c.progresso} />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <SeloEvento status={c.statusShow} />
          {c.pendentes == null ? (
            <span className="text-texto-suave">Abrir ficha</span>
          ) : pend > 0 ? (
            <span className="rounded-full bg-amarelo/10 px-2 py-0.5 text-xs font-semibold text-amarelo">
              {pend === 1 ? '1 pendente' : `${pend} pendentes`}
            </span>
          ) : (
            <span className="rounded-full bg-verde/10 px-2 py-0.5 text-xs font-semibold text-verde">Sem pendências</span>
          )}
          {c.checklistTotal > 0 && (
            <span className="text-texto-suave">
              Checklist {c.checklistFeitos}/{c.checklistTotal}
            </span>
          )}
          {c.anexos > 0 && <span className="text-texto-suave">{c.anexos === 1 ? '1 anexo' : `${c.anexos} anexos`}</span>}
        </div>
      </Link>
    </li>
  );
}

export default async function PaginaProducao({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const acesso = await exigirModulo('producao');
  const todos = await listarQuadro(db(), acesso, hojeEmSaoPaulo());
  const mes = mesValido((await searchParams).mes);
  const resumos = resumosPorMes(todos);
  const cartoes = mes ? todos.filter((c) => c.data.startsWith(mes)) : todos;

  return (
    <>
      <CabecalhoPagina titulo="Produção" ajuda="A ficha de cada show daqui para a frente. Abra um cartão para preencher contatos, transporte, hospedagem e checklists." />
      {todos.length === 0 ? (
        <div className="painel py-10 text-center">
          <p className="text-lg font-semibold">Nenhum show pela frente para acompanhar.</p>
          <p className="ajuda mt-1">Quando um show entrar na agenda, a ficha dele aparece aqui.</p>
          <Link href="/eventos" className="botao-secundario mt-4">
            Abrir a agenda
          </Link>
        </div>
      ) : (
        <>
        <nav aria-label="Filtrar por mês" className="mb-4 flex flex-wrap gap-2">
          <Link href="/producao" aria-current={mes ? undefined : 'page'} className={mes ? 'botao-secundario' : 'botao-principal'}>
            Todos
          </Link>
          {resumos.map((m) => (
            <Link
              key={m.mes}
              href={`/producao?mes=${m.mes}`}
              aria-current={mes === m.mes ? 'page' : undefined}
              className={mes === m.mes ? 'botao-principal' : 'botao-secundario'}
            >
              {m.titulo}
            </Link>
          ))}
        </nav>
        {cartoes.length === 0 ? (
          <div className="painel py-8 text-center">
            <p className="text-lg font-semibold">Nenhum show em {tituloDoMes(mes!)}.</p>
            <Link href="/producao" className="botao-secundario mt-4">
              Ver todos os meses
            </Link>
          </div>
        ) : (
        <>
        <ul className="mb-4 grid gap-1 text-sm font-semibold text-texto-suave" aria-label="Resumo por mês">
          {resumos
            .filter((r) => !mes || r.mes === mes)
            .map((r) => (
              <li key={r.mes}>{r.texto}</li>
            ))}
        </ul>
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {COLUNAS.map((col) => {
            const lista = cartoes.filter((c) => c.statusFicha === col.status);
            return (
              <section key={col.status} aria-labelledby={`col-${col.status}`}>
                <h2 id={`col-${col.status}`} className="mb-2 flex items-center gap-2 text-lg font-semibold">
                  {col.titulo}
                  <span className="rounded-full bg-superficie-2 px-2 text-xs font-semibold text-texto-suave">{lista.length}</span>
                </h2>
                {lista.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-borda px-3 py-6 text-center text-sm text-texto-suave">{col.vazio}</p>
                ) : (
                  <div className="grid gap-4">
                    {agruparPorMes(lista).map((g) => (
                      <div key={g.mes}>
                        <h3 className="mb-2 text-sm font-semibold text-texto-suave">{g.titulo} · {plural(g.itens.length, 'show', 'shows')}</h3>
                        <ul className="grid gap-3">
                          {g.itens.map((c) => (
                            <Cartao key={c.eventoId} c={c} />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
        </>
        )}
        </>
      )}
    </>
  );
}
