import type { Metadata } from 'next';
import Link from 'next/link';
import { hojeEmSaoPaulo, mesDe, somarMeses } from '@djboss/financeiro';
import { nomeDoMes, relatorioDeShows, ultimoDiaDoMes, type Agrupamento } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR, mesCurto } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { BotoesExportar } from '../exportar-links';
import { Bloco, dataValida, Pilulas, primeiro } from '../partes';

export const metadata: Metadata = { title: 'Relatório de shows' };

const pct = (bp: number | null) => (bp == null ? '—' : `${(bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);

function TabelaGrupo({ titulo, primeiraColuna, linhas, comValores }: { titulo: string; primeiraColuna: string; linhas: Agrupamento[]; comValores: boolean }) {
  return (
    <section className="painel mt-6">
      {/* Mobile: cards */}
      <ul className="grid gap-3 sm:hidden" aria-label={titulo}>
        {linhas.length === 0 && <li className="painel text-texto-suave">Nenhum show confirmado no período.</li>}
        {linhas.map((l) => (
          <li key={l.nome} className="painel">
            <p className="font-semibold">{l.nome}</p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-texto-suave">Shows</dt><dd className="font-semibold tabular-nums">{l.quantidade}</dd></div>
              {comValores && <div><dt className="text-texto-suave">Cachê</dt><dd className="font-semibold"><Valor centavos={l.cacheCentavos} /></dd></div>}
            </dl>
          </li>
        ))}
      </ul>

      {/* Desktop: tabela */}
      <div className="hidden overflow-x-auto p-0 sm:block">
        <table className="w-full text-sm">
          <caption className="px-4 pt-4 text-left text-lg font-bold">{titulo}</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="px-4 py-3 font-semibold">{primeiraColuna}</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Shows</th>
              {comValores && <th scope="col" className="px-4 py-3 text-right font-semibold">Cachê</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {linhas.length === 0 && (
              <tr><td colSpan={3} className="px-4 py-3 text-texto-suave">Nenhum show confirmado no período.</td></tr>
            )}
            {linhas.map((l) => (
              <tr key={l.nome}>
                <th scope="row" className="px-4 py-2 text-left font-normal">{l.nome}</th>
                <td className="px-3 py-2 text-right tabular-nums">{l.quantidade}</td>
                {comValores && <td className="px-4 py-2 text-right"><Valor centavos={l.cacheCentavos} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default async function PaginaShows({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('relatorios');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const g = primeiro(sp.g) === 'ano' ? 'ano' : 'mes';
  const ref = dataValida(primeiro(sp.ref)) ?? hoje;
  const intervalo =
    g === 'ano' ? { de: `${ref.slice(0, 4)}-01-01`, ate: `${ref.slice(0, 4)}-12-31` } : { de: mesDe(ref), ate: ultimoDiaDoMes(ref) };
  const r = await relatorioDeShows(db(), acesso, intervalo);
  const link = (gg: string, rr: string) => `/relatorios/shows?${new URLSearchParams({ g: gg, ref: rr })}`;
  const anterior = g === 'ano' ? `${Number(ref.slice(0, 4)) - 1}-01-01` : somarMeses(mesDe(ref), -1);
  const proximo = g === 'ano' ? `${Number(ref.slice(0, 4)) + 1}-01-01` : somarMeses(mesDe(ref), 1);
  const nome = g === 'ano' ? ref.slice(0, 4) : nomeDoMes(mesDe(ref));
  const c = r.confirmados;

  return (
    <>
      <CabecalhoPagina
        titulo="Shows"
        ajuda={
          r.comValores
            ? 'Só os shows verdes (confirmados) entram nos números. Reservas (amarelo) e cancelados aparecem à parte. Os valores de cada show são os mesmos da página do show.'
            : 'Só os shows verdes (confirmados) entram na contagem. Você vê os shows que já aparecem na sua agenda, sem valores.'
        }
        acao={<BotoesExportar relatorio="shows" formatos={['pdf', 'xlsx']} filtros={intervalo} />}
      />

      <div className="mb-6 grid gap-3">
        <Pilulas
          atual={g}
          opcoes={[
            { valor: 'mes', texto: 'Mês', href: link('mes', ref) },
            { valor: 'ano', texto: 'Ano', href: link('ano', ref) },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Link href={link(g, anterior)} className="botao-secundario min-h-10 min-w-0 px-3">
            ‹ Anterior
          </Link>
          <p className="min-w-44 text-center font-semibold" aria-live="polite">
            {nome}
          </p>
          <Link href={link(g, proximo)} className="botao-secundario min-h-10 min-w-0 px-3">
            Próximo ›
          </Link>
        </div>
      </div>

      <div className={`grid gap-4 ${r.comValores ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
        <Bloco rotulo="Shows confirmados" valor={c.quantidade}>
          <p className="text-sm text-texto-suave">
            {r.reservas.length} {r.reservas.length === 1 ? 'reserva' : 'reservas'} e {r.cancelados.length}{' '}
            {r.cancelados.length === 1 ? 'cancelado' : 'cancelados'} à parte
          </p>
        </Bloco>
        {r.comValores && (
          <>
            <Bloco rotulo="Cachê dos confirmados" valor={<Valor centavos={c.cacheCentavos} />}>
              <p className="text-sm text-texto-suave">
                Comissão <Valor centavos={c.comissaoCentavos} /> · custos <Valor centavos={c.custosCentavos} />
              </p>
            </Bloco>
            <Bloco rotulo="Resultado (depois do rateio)" destaque valor={<Valor centavos={c.resultadoCentavos} />}>
              <p className="text-sm text-texto-suave">Margem {pct(c.margemBp)}</p>
            </Bloco>
          </>
        )}
      </div>

      {/* Mobile: cards */}
      <ul className="mt-6 grid gap-3 sm:hidden" aria-label="Shows confirmados">
        {r.shows.length === 0 && <li className="painel text-texto-suave">Nenhum show confirmado em {nome.toLowerCase()}.</li>}
        {r.shows.map((s) => (
          <li key={s.id} className="painel">
            <p className="text-sm text-texto-suave tabular-nums">{dataBR(s.data)}</p>
            <p className="font-semibold">
              <Link href={`/eventos/${s.id}`} className="hover:underline">{s.nome}</Link>
            </p>
            <p className="text-sm text-texto-suave">{s.contratante} · {s.cidade}</p>
            {r.comValores && (
              <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                <div><dt className="text-texto-suave">Cachê</dt><dd className="font-semibold"><Valor centavos={s.cacheCentavos} /></dd></div>
                <div><dt className="text-texto-suave">Resultado</dt><dd className={`font-semibold ${(s.resultadoCentavos ?? 0) < 0 ? 'text-vermelho' : ''}`}>{s.resultadoCentavos == null ? '—' : <Valor centavos={s.resultadoCentavos} />}</dd></div>
                <div><dt className="text-texto-suave">Margem</dt><dd className="font-semibold tabular-nums">{pct(s.margemBp)}</dd></div>
              </dl>
            )}
          </li>
        ))}
      </ul>

      {/* Desktop: tabela */}
      <section className="painel mt-6 hidden overflow-x-auto p-0 sm:block">
        <table className="w-full min-w-[44rem] text-sm">
          <caption className="px-4 pt-4 text-left text-lg font-bold">Shows confirmados</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="px-4 py-3 font-semibold">Data</th>
              <th scope="col" className="px-3 py-3 font-semibold">Show</th>
              <th scope="col" className="px-3 py-3 font-semibold">Cidade</th>
              {r.comValores && (
                <>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Cachê</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Resultado</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Margem</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {r.shows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-3 text-texto-suave">
                  Nenhum show confirmado em {nome.toLowerCase()}.
                </td>
              </tr>
            )}
            {r.shows.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2 whitespace-nowrap tabular-nums">{dataBR(s.data)}</td>
                <th scope="row" className="px-3 py-2 text-left font-semibold">
                  <Link href={`/eventos/${s.id}`} className="hover:underline">{s.nome}</Link>
                  <span className="block text-xs font-normal text-texto-suave">{s.contratante}</span>
                </th>
                <td className="px-3 py-2">{s.cidade}</td>
                {r.comValores && (
                  <>
                    <td className="px-3 py-2 text-right"><Valor centavos={s.cacheCentavos} /></td>
                    <td className={`px-3 py-2 text-right ${(s.resultadoCentavos ?? 0) < 0 ? 'text-vermelho' : ''}`}>
                      {s.resultadoCentavos == null ? '—' : <Valor centavos={s.resultadoCentavos} />}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{pct(s.margemBp)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {g === 'ano' && (
        <div className="mt-6">
          <TabelaGrupo
            titulo="Por mês"
            primeiraColuna="Mês"
            comValores={r.comValores}
            linhas={r.porMes.map((m) => ({ ...m, nome: mesCurto(m.mes) }))}
          />
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <TabelaGrupo titulo="Por cidade" primeiraColuna="Cidade" linhas={r.porCidade} comValores={r.comValores} />
        <TabelaGrupo titulo="Por contratante" primeiraColuna="Contratante" linhas={r.porContratante} comValores={r.comValores} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="painel">
          <h2 className="text-lg font-bold">
            <span className="mr-2 inline-block h-3 w-3 rounded-full bg-amarelo align-middle" aria-hidden />
            Reservas (amarelo) · fora da conta
          </h2>
          {r.reservas.length === 0 ? (
            <p className="mt-2 text-texto-suave">Nenhuma reserva no período.</p>
          ) : (
            <ul className="mt-2 divide-y divide-borda">
              {r.reservas.map((s) => (
                <li key={s.id} className="py-2">
                  <Link href={`/eventos/${s.id}`} className="font-semibold hover:underline">
                    {dataBR(s.data)} · {s.nome}
                  </Link>
                  <span className="block text-sm text-texto-suave">
                    {s.cidade}
                    {s.prazoReserva && ` · segura até ${dataBR(s.prazoReserva)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="painel">
          <h2 className="text-lg font-bold">
            <span className="mr-2 inline-block h-3 w-3 rounded-full bg-cinza align-middle" aria-hidden />
            Cancelados · fora da conta
          </h2>
          {r.cancelados.length === 0 ? (
            <p className="mt-2 text-texto-suave">Nenhum cancelado no período.</p>
          ) : (
            <ul className="mt-2 divide-y divide-borda">
              {r.cancelados.map((s) => (
                <li key={s.id} className="py-2">
                  <Link href={`/eventos/${s.id}`} className="font-semibold hover:underline">
                    {dataBR(s.data)} · {s.nome}
                  </Link>
                  <span className="block text-sm text-texto-suave">{s.cidade}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
