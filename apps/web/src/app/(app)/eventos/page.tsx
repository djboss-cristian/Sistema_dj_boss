import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ehAdministrador, lerMinhasPreferencias, tem } from '@djboss/core';
import { listarEventos, NOMES_STATUS, pessoasDoSistema, podeVerAgenda, type EventoNaAgenda, type StatusEvento } from '@djboss/eventos';
import { hojeEmSaoPaulo, mesDe, somarDias, somarMeses } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR, diaMes, mesPorExtenso } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { agruparPorMes, diasEntre, nomeDiaSemana, periodo, statusAoTrocarDeVista, type Vista } from './calendario';
import { COR_STATUS, LegendaStatus, LinhaShow, SeloEvento } from './componentes';
import { CalendarioExterno } from './calendario-externo';
import { SeletorVista } from './seletor-vista';

export const metadata: Metadata = { title: 'Agenda' };

type Busca = Record<string, string | string[] | undefined>;
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function PaginaAgenda({ searchParams }: { searchParams: Promise<Busca> }) {
  const acesso = await obterAcesso();
  if (!podeVerAgenda(acesso)) notFound();
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();

  // Sem ?vista vale a preferência da pessoa (cascata); sem preferência, o calendário do mês.
  let vista: Vista = (['mes', 'semana', 'dia', 'cascata'] as const).find((v) => v === um(sp.vista)) ?? 'mes';
  if (!um(sp.vista)) {
    try {
      const pref = await lerMinhasPreferencias(db(), acesso);
      if (pref.agenda_vista === 'cascata') vista = 'cascata';
    } catch {
      // Sem ler a preferência, abre o calendário do mês.
    }
  }
  const cascata = vista === 'cascata';
  const ancora = /^\d{4}-\d{2}-\d{2}$/.test(um(sp.data)) ? um(sp.data) : hoje;
  const statusUrl = (['verde', 'amarelo', 'cinza', 'todos'] as const).find((s) => s === um(sp.status));
  // Na cascata, sem status na URL só aparecem os confirmados; "todos" tira o filtro.
  const status = statusUrl === 'todos' ? undefined : cascata ? (statusUrl ?? 'verde') : statusUrl;
  const cidade = um(sp.cidade).trim();
  const pessoaId = /^[0-9a-f-]{36}$/.test(um(sp.pessoa)) ? um(sp.pessoa) : undefined;
  const p = periodo(vista === 'cascata' ? 'mes' : vista, ancora);
  // Cascata: de hoje até o fim do 12º mês depois do atual.
  const faixa = cascata ? { de: hoje, ate: somarDias(somarMeses(mesDe(hoje), 13), -1) } : p;

  const [eventos, pessoas] = await Promise.all([
    listarEventos(db(), acesso, { de: faixa.de, ate: faixa.ate, status, cidade, pessoaId }),
    pessoasDoSistema(db(), acesso),
  ]);

  const link = (mudar: Record<string, string>) => {
    const q = new URLSearchParams({ vista, data: ancora, ...(statusUrl && { status: statusUrl }), ...(cidade && { cidade }), ...(pessoaId && { pessoa: pessoaId }), ...mudar });
    // Valor vazio tira o parâmetro da URL.
    for (const [k, v] of [...q]) if (v === '') q.delete(k);
    return `/eventos?${q}`;
  };
  const porDia = new Map<string, EventoNaAgenda[]>();
  for (const e of eventos) porDia.set(e.data, [...(porDia.get(e.data) ?? []), e]);

  const titulo =
    vista === 'mes'
      ? mesPorExtenso(p.inicioMes!)
      : vista === 'semana'
        ? `Semana de ${diaMes(p.de)} a ${diaMes(p.ate)}`
        : vista === 'dia'
          ? `${nomeDiaSemana(ancora)}, ${dataBR(ancora)}`
          : 'Próximos 12 meses';
  const filtrando = Boolean(cascata ? statusUrl && statusUrl !== 'verde' : status) || Boolean(cidade || pessoaId);
  const meses = cascata ? agruparPorMes(eventos) : [];
  const podeCriar = tem(acesso, 'eventos', 'editar');

  return (
    <>
      <CabecalhoPagina
        titulo="Agenda"
        acao={
          podeCriar && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {ehAdministrador(acesso) && (
                <Link href="/eventos/importar" className="botao-secundario w-full sm:w-auto">
                  Importar do System One
                </Link>
              )}
              <Link href="/eventos/novo" className="botao-principal w-full sm:w-auto">
                Novo show
              </Link>
            </div>
          )
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          {!cascata && (
            <Link href={link({ data: p.anterior })} className="botao-secundario min-w-0 px-3" aria-label="Período anterior">
              ‹
            </Link>
          )}
          <h2 className="min-w-0 flex-1 text-center text-xl font-semibold sm:min-w-56 lg:text-left">{titulo}</h2>
          {!cascata && (
            <>
              <Link href={link({ data: p.proximo })} className="botao-secundario min-w-0 px-3" aria-label="Próximo período">
                ›
              </Link>
              <Link href={link({ data: hoje })} className="botao-secundario min-w-0 px-3">
                Hoje
              </Link>
            </>
          )}
        </div>
        <SeletorVista
          atual={vista}
          opcoes={(
            [
              ['mes', 'Mês'],
              ['semana', 'Semana'],
              ['dia', 'Dia'],
              ['cascata', 'Cascata'],
            ] as [Vista, string][]
          ).map(([v, t]) => ({ vista: v, texto: t, href: link({ vista: v, status: statusAoTrocarDeVista(vista, v, statusUrl) ?? '' }) }))}
        />
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <LegendaStatus />
        {cascata && (
          <nav aria-label="Filtro de status" className="segmento max-w-full self-start">
            <Link href={link({ status: 'verde' })} aria-current={status === 'verde' ? 'page' : undefined} className="min-w-0 px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento">
              Só confirmados
            </Link>
            <Link href={link({ status: 'todos' })} aria-current={!status ? 'page' : undefined} className="min-w-0 px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento">
              Todos
            </Link>
          </nav>
        )}
      </div>

      <CalendarioExterno />

      <details className="painel mb-4" open={filtrando}>
        <summary className="cursor-pointer font-semibold">Filtros{filtrando ? ' (ativos)' : ''}</summary>
        <form method="get" action="/eventos" className="mt-3 grid gap-3 sm:grid-cols-[repeat(3,1fr)_auto] sm:items-end">
          <input type="hidden" name="vista" value={vista} />
          <input type="hidden" name="data" value={ancora} />
          <label className="block">
            <span className="rotulo">Status</span>
            <select name="status" defaultValue={status ?? (cascata ? 'todos' : '')} className="campo">
              <option value={cascata ? 'todos' : ''}>Todos</option>
              {(Object.keys(NOMES_STATUS) as StatusEvento[]).map((s) => (
                <option key={s} value={s}>
                  {NOMES_STATUS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="rotulo">Cidade</span>
            <input name="cidade" defaultValue={cidade} className="campo" placeholder="Parte do nome" />
          </label>
          <label className="block">
            <span className="rotulo">Pessoa da equipe</span>
            <select name="pessoa" defaultValue={pessoaId ?? ''} className="campo">
              <option value="">Todas</option>
              {pessoas.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="submit" className="botao-principal flex-1">
              Filtrar
            </button>
            {filtrando && (
              <Link href={`/eventos?vista=${vista}&data=${ancora}`} className="botao-secundario">
                Limpar
              </Link>
            )}
          </div>
        </form>
      </details>

      {cascata && <Cascata meses={meses} status={status} podeCriar={podeCriar} link={link} />}
      {vista === 'mes' && <Mes dias={diasEntre(p.de, p.ate)} porDia={porDia} hoje={hoje} mesAtual={p.inicioMes!.slice(0, 7)} link={link} />}
      {vista === 'semana' && <ListaDeDias dias={diasEntre(p.de, p.ate)} porDia={porDia} hoje={hoje} link={link} grade />}
      {vista === 'dia' && <ListaDeDias dias={[ancora]} porDia={porDia} hoje={hoje} link={link} />}
    </>
  );
}

function Mes({
  dias,
  porDia,
  hoje,
  mesAtual,
  link,
}: {
  dias: string[];
  porDia: Map<string, EventoNaAgenda[]>;
  hoje: string;
  mesAtual: string;
  link: (m: Record<string, string>) => string;
}) {
  const doMes = dias.filter((d) => d.startsWith(mesAtual) && porDia.has(d));
  return (
    <>
      {/* Telas grandes: grade do mês. */}
      <div className="hidden overflow-hidden rounded-card border border-borda shadow-suave sm:block">
        <div className="grid grid-cols-7 border-b border-borda bg-superficie-2 text-center text-sm font-semibold text-texto-suave">
          {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {dias.map((d) => {
            const shows = porDia.get(d) ?? [];
            const fora = !d.startsWith(mesAtual);
            const dobra = shows.some((e) => e.dobra);
            const alerta = shows.some((e) => e.alertas.length > 0);
            return (
              <div key={d} className={`min-h-28 min-w-0 border-b border-r border-borda p-1.5 ${fora ? 'bg-fundo/60' : 'bg-superficie'}`}>
                <div className="flex items-center justify-between gap-1">
                  <Link
                    href={link({ vista: 'dia', data: d })}
                    className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-semibold hover:bg-superficie-2 ${
                      d === hoje ? 'bg-acento text-sobre-acento hover:bg-acento-forte' : fora ? 'text-texto-suave/60' : ''
                    }`}
                    aria-label={`Ver o dia ${dataBR(d)}`}
                  >
                    {Number(d.slice(8, 10))}
                  </Link>
                  {alerta ? (
                    <span className="whitespace-nowrap rounded-full bg-vermelho/10 px-1.5 text-[0.7rem] font-semibold text-vermelho" title="Conflito de horário ou deslocamento">
                      ⚠ Conflito
                    </span>
                  ) : (
                    dobra && <span className="rounded-full bg-destaque/10 px-1.5 text-[0.7rem] font-semibold text-destaque">Dobra</span>
                  )}
                </div>
                {/* No máximo 2 por dia na grade, para não sobrepor; o resto abre na vista do dia. */}
                <ul className="mt-1 grid min-w-0 gap-1">
                  {shows.slice(0, 2).map((e) => (
                    <li key={e.id} className="min-w-0">
                      <Link
                        href={`/eventos/${e.id}`}
                        className={`flex min-w-0 items-center gap-1.5 overflow-hidden rounded-full bg-superficie-2 px-2 py-0.5 text-xs font-semibold hover:bg-acento-suave ${
                          e.status === 'cinza' ? 'text-cinza line-through' : ''
                        }`}
                        title={`${e.rotulo} · ${e.cidade} · ${NOMES_STATUS[e.status]}`}
                      >
                        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${COR_STATUS[e.status].ponto}`} />
                        <span className="sr-only">{NOMES_STATUS[e.status]}: </span>
                        <span className="min-w-0 truncate">
                          {e.inicio ? `${e.inicio} ` : ''}
                          {e.nome}
                        </span>
                      </Link>
                    </li>
                  ))}
                  {shows.length > 2 && (
                    <li>
                      <Link href={link({ vista: 'dia', data: d })} className="block px-2 text-xs font-semibold text-acento hover:underline">
                        +{shows.length - 2} {shows.length - 2 === 1 ? 'show' : 'shows'}
                      </Link>
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Celular: lista dos dias com show. */}
      <div className="grid gap-3 sm:hidden">
        {doMes.length === 0 ? (
          <div className="estado-vazio">
            <p className="text-lg font-semibold">Nenhum show neste mês.</p>
            <p className="mt-1 text-texto-suave">Troque o mês ou crie um novo show.</p>
          </div>
        ) : (
          doMes.map((d) => <Dia key={d} dia={d} shows={porDia.get(d)!} hoje={hoje} />)
        )}
      </div>
    </>
  );
}

function ListaDeDias({
  dias,
  porDia,
  hoje,
  link,
  grade = false,
}: {
  dias: string[];
  porDia: Map<string, EventoNaAgenda[]>;
  hoje: string;
  link: (m: Record<string, string>) => string;
  grade?: boolean;
}) {
  return (
    <div className={grade ? 'grid gap-3 lg:grid-cols-7' : 'grid gap-3'}>
      {dias.map((d) => (
        <Dia key={d} dia={d} shows={porDia.get(d) ?? []} hoje={hoje} href={grade ? link({ vista: 'dia', data: d }) : undefined} compacto={grade} />
      ))}
    </div>
  );
}

function Dia({ dia, shows, hoje, href, compacto = false }: { dia: string; shows: EventoNaAgenda[]; hoje: string; href?: string; compacto?: boolean }) {
  const cabecalho = (
    <>
      {nomeDiaSemana(dia)} {diaMes(dia)}
      {dia === hoje && <span className="ml-2 rounded-full bg-acento px-2 py-0.5 text-xs text-sobre-acento">Hoje</span>}
      {shows.some((e) => e.dobra) && <span className="ml-2 rounded-full bg-destaque/10 px-2 py-0.5 text-xs font-semibold text-destaque">Dobra</span>}
    </>
  );
  return (
    <section aria-label={dataBR(dia)} className={compacto ? 'min-w-0' : ''}>
      <h3 className="mb-1.5 text-base font-semibold">
        {href ? (
          <Link href={href} className="hover:underline">
            {cabecalho}
          </Link>
        ) : (
          cabecalho
        )}
      </h3>
      {shows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-borda bg-superficie/40 px-3 py-4 text-center text-sm text-texto-suave">Sem show.</p>
      ) : (
        <ul className="grid gap-2">
          {shows.map((e) => (
            <li key={e.id}>
              <LinhaShow e={e} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Cascata({
  meses,
  status,
  podeCriar,
  link,
}: {
  meses: { mes: string; titulo: string; itens: EventoNaAgenda[] }[];
  status: StatusEvento | undefined;
  podeCriar: boolean;
  link: (m: Record<string, string>) => string;
}) {
  if (meses.length === 0) {
    return (
      <div className="painel grid gap-3">
        <p className="text-texto-suave">
          {status === 'verde' ? 'Nenhum show confirmado nos próximos 12 meses.' : 'Nenhum show nos próximos 12 meses.'}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          {podeCriar && (
            <Link href="/eventos/novo" className="botao-principal w-full sm:w-auto">
              Novo show
            </Link>
          )}
          {status === 'verde' && (
            <Link href={link({ status: 'todos' })} className="botao-secundario w-full sm:w-auto">
              Ver todos os status
            </Link>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      {meses.map((m) => (
        <section key={m.mes} aria-labelledby={`mes-${m.mes}`}>
          <h3 id={`mes-${m.mes}`} className="mb-2 text-lg font-semibold">
            {m.titulo}
          </h3>
          <ul className="grid gap-2">
            {m.itens.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/eventos/${e.id}`}
                  className={`flex min-w-0 items-start justify-between gap-2 rounded-2xl border border-l-4 border-borda bg-superficie p-3 shadow-suave hover:bg-superficie-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${COR_STATUS[e.status].borda}`}
                >
                  <span className={`min-w-0 break-words ${e.status === 'cinza' ? 'text-cinza line-through' : ''}`}>
                    <span className="font-semibold">
                      {diaMes(e.data)} · {nomeDiaSemana(e.data)} · {e.nome}
                    </span>
                    <span className="text-texto-suave">
                      {' '}
                      · {e.cidade}
                      {e.uf ? `/${e.uf}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0">
                    <SeloEvento status={e.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
