import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ehAdministrador, tem } from '@djboss/core';
import { listarEventos, NOMES_STATUS, pessoasDoSistema, podeVerAgenda, type EventoNaAgenda, type StatusEvento } from '@djboss/eventos';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR, diaMes, mesPorExtenso } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { diasEntre, nomeDiaSemana, periodo, type Vista } from './calendario';
import { COR_STATUS, LinhaShow } from './componentes';

export const metadata: Metadata = { title: 'Agenda' };

type Busca = Record<string, string | string[] | undefined>;
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function PaginaAgenda({ searchParams }: { searchParams: Promise<Busca> }) {
  const acesso = await obterAcesso();
  if (!podeVerAgenda(acesso)) notFound();
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();

  const vista: Vista = (['mes', 'semana', 'dia'] as const).find((v) => v === um(sp.vista)) ?? 'mes';
  const ancora = /^\d{4}-\d{2}-\d{2}$/.test(um(sp.data)) ? um(sp.data) : hoje;
  const status = (['verde', 'amarelo', 'cinza'] as const).find((s) => s === um(sp.status));
  const cidade = um(sp.cidade).trim();
  const pessoaId = /^[0-9a-f-]{36}$/.test(um(sp.pessoa)) ? um(sp.pessoa) : undefined;
  const p = periodo(vista, ancora);

  const [eventos, pessoas] = await Promise.all([
    listarEventos(db(), acesso, { de: p.de, ate: p.ate, status, cidade, pessoaId }),
    pessoasDoSistema(db(), acesso),
  ]);

  const link = (mudar: Record<string, string>) => {
    const q = new URLSearchParams({ vista, data: ancora, ...(status && { status }), ...(cidade && { cidade }), ...(pessoaId && { pessoa: pessoaId }), ...mudar });
    return `/eventos?${q}`;
  };
  const porDia = new Map<string, EventoNaAgenda[]>();
  for (const e of eventos) porDia.set(e.data, [...(porDia.get(e.data) ?? []), e]);

  const titulo =
    vista === 'mes'
      ? mesPorExtenso(p.inicioMes!)
      : vista === 'semana'
        ? `Semana de ${diaMes(p.de)} a ${diaMes(p.ate)}`
        : `${nomeDiaSemana(ancora)}, ${dataBR(ancora)}`;
  const filtrando = Boolean(status || cidade || pessoaId);

  return (
    <>
      <CabecalhoPagina
        titulo="Agenda"
        ajuda="Verde é confirmado, amarelo é reserva com prazo, cinza é cancelado. Só o verde conta como confirmado."
        acao={
          tem(acesso, 'eventos', 'editar') && (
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
          <Link href={link({ data: p.anterior })} className="botao-secundario min-w-0 px-3" aria-label="Período anterior">
            ‹
          </Link>
          <h2 className="min-w-0 flex-1 text-center text-xl font-semibold sm:min-w-56">{titulo}</h2>
          <Link href={link({ data: p.proximo })} className="botao-secundario min-w-0 px-3" aria-label="Próximo período">
            ›
          </Link>
          <Link href={link({ data: hoje })} className="botao-secundario min-w-0 px-3">
            Hoje
          </Link>
        </div>
        <nav aria-label="Modo de visualização" className="segmento self-start lg:self-auto">
          {(
            [
              ['mes', 'Mês'],
              ['semana', 'Semana'],
              ['dia', 'Dia'],
            ] as [Vista, string][]
          ).map(([v, t]) => (
            <Link
              key={v}
              href={link({ vista: v })}
              aria-current={vista === v ? 'page' : undefined}
            >
              {t}
            </Link>
          ))}
        </nav>
      </div>

      <details className="painel mb-4" open={filtrando}>
        <summary className="cursor-pointer font-semibold">Filtros{filtrando ? ' (ativos)' : ''}</summary>
        <form method="get" action="/eventos" className="mt-3 grid gap-3 sm:grid-cols-[repeat(3,1fr)_auto] sm:items-end">
          <input type="hidden" name="vista" value={vista} />
          <input type="hidden" name="data" value={ancora} />
          <label className="block">
            <span className="rotulo">Status</span>
            <select name="status" defaultValue={status ?? ''} className="campo">
              <option value="">Todos</option>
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
          <p className="painel text-texto-suave">Nenhum show neste mês.</p>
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
        <p className="rounded-2xl border border-dashed border-borda px-3 py-3 text-sm text-texto-suave">Sem show.</p>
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
