import type { Metadata } from 'next';
import Link from 'next/link';
import {
  explorarGastos,
  FORMAS_PAGAMENTO,
  hojeEmSaoPaulo,
  listarCaixas,
  listarCartoes,
  listarCategorias,
  listarContas,
  listarFiltrosGastos,
  NOMES_FORMA,
  opcoesExplorarGastos,
  tiposDoEscopo,
  type ResultadoGastos,
} from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR, diaMes } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';
import { apagarFiltroGastosAcao, salvarFiltroGastosAcao } from './acoes';
import { filtrosDaUrl, parametrosDoFiltro } from './filtros-url';
import { GraficoCategorias } from './grafico-categorias';

export const metadata: Metadata = { title: 'Explorar gastos' };

const MAXIMO_NA_TELA = 300;
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function PaginaExplorarGastos({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const filtros = filtrosDaUrl(sp, escopo, hoje);
  const base = db();

  const [categorias, caixas, contas, cartoes, opcoes, salvos] = await Promise.all([
    listarCategorias(base, acesso, escopo),
    listarCaixas(base, acesso),
    listarContas(base, acesso),
    listarCartoes(base, acesso),
    opcoesExplorarGastos(base, acesso),
    listarFiltrosGastos(base, acesso),
  ]);
  const doEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const despesas = categorias.filter((c) => c.tipo === 'despesa');

  let resultado: ResultadoGastos | null = null;
  let erro = um(sp.erro).slice(0, 200);
  try {
    resultado = await explorarGastos(base, acesso, filtros);
  } catch (e) {
    erro = e instanceof Error ? e.message : 'Não foi possível buscar os gastos.';
  }

  const parametros = parametrosDoFiltro(filtros);
  const exportar = (formato: string) => `/financeiro/explorar/exportar?${new URLSearchParams([['formato', formato], ...parametros])}`;
  const escolhida = filtros.categoriaIds?.[0] ?? '';
  const etiquetaEscolhida = filtros.etiquetaIds?.[0] ?? '';
  const filtrado = Boolean(
    filtros.categoriaIds || filtros.etiquetaIds || filtros.eventoId || filtros.centroCustoId || filtros.cartaoId || filtros.contaId || filtros.formaPagamento,
  );
  const dataCurta = filtros.de.slice(0, 4) === filtros.ate.slice(0, 4) ? diaMes : dataBR;
  const salvosDoCaixa = salvos.filter((s) => s.filtros.escopo === escopo);
  const naTela = resultado?.itens.slice(0, MAXIMO_NA_TELA) ?? [];

  return (
    <>
      <CabecalhoPagina
        titulo={`Explorar gastos · ${escopo.toUpperCase()}`}
        ajuda="Filtre as despesas por período, categoria, show e mais. O total e o gráfico acompanham o filtro. Cancelados e apagados não entram. Um gasto dividido entre shows conta pela parte quando você filtra por show ou centro de custo."
        acao={
          resultado && (
            <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Exportar estes gastos">
              <span className="text-texto-suave">Exportar:</span>
              {(['pdf', 'xlsx', 'csv'] as const).map((f) => (
                <a key={f} href={exportar(f)} download className="inline-flex min-h-10 items-center rounded-full border border-borda px-3 font-semibold hover:bg-superficie-2">
                  {f.toUpperCase()}
                </a>
              ))}
            </div>
          )
        }
      />

      {salvosDoCaixa.length > 0 && (
        <nav className="mb-4" aria-label="Meus filtros">
          <p className="mb-2 text-sm font-semibold text-texto-suave">Meus filtros</p>
          <ul className="flex flex-wrap gap-2">
            {salvosDoCaixa.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/financeiro/explorar?${parametrosDoFiltro(s.filtros)}`}
                  className="inline-flex min-h-10 items-center rounded-full border border-borda bg-superficie px-3 text-sm font-semibold hover:bg-superficie-2"
                >
                  {s.nome}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <form className="painel mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="search" aria-label="Filtrar gastos">
        <label className="block">
          <span className="rotulo">De</span>
          <input type="date" name="de" defaultValue={filtros.de} required className="campo" />
        </label>
        <label className="block">
          <span className="rotulo">Até</span>
          <input type="date" name="ate" defaultValue={filtros.ate} required className="campo" />
        </label>
        <label className="block">
          <span className="rotulo">Categoria</span>
          <select name="categoria" defaultValue={escolhida} className="campo">
            <option value="">Todas</option>
            {despesas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Forma de pagamento</span>
          <select name="forma" defaultValue={filtros.formaPagamento ?? ''} className="campo">
            <option value="">Todas</option>
            {FORMAS_PAGAMENTO.map((f) => (
              <option key={f} value={f}>
                {NOMES_FORMA[f]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Show</span>
          <select name="show" defaultValue={filtros.eventoId ?? ''} className="campo">
            <option value="">Todos</option>
            {opcoes.shows.map((s) => (
              <option key={s.id} value={s.id}>
                {dataBR(s.data)} · {s.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Centro de custo</span>
          <select name="centro" defaultValue={filtros.centroCustoId ?? ''} className="campo">
            <option value="">Todos</option>
            {opcoes.centros.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Cartão</span>
          <select name="cartao" defaultValue={filtros.cartaoId ?? ''} className="campo">
            <option value="">Todos</option>
            {cartoes
              .filter((c) => doEscopo.has(c.caixaId))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.apelido}
                </option>
              ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Conta</span>
          <select name="conta" defaultValue={filtros.contaId ?? ''} className="campo">
            <option value="">Todas</option>
            {contas
              .filter((c) => doEscopo.has(c.caixaId))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.apelido}
                </option>
              ))}
          </select>
        </label>
        {opcoes.etiquetas.length > 0 && (
          <label className="block">
            <span className="rotulo">Etiqueta</span>
            <select name="etiqueta" defaultValue={etiquetaEscolhida} className="campo">
              <option value="">Todas</option>
              {opcoes.etiquetas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
          <button type="submit" className="botao-principal">
            Filtrar
          </button>
          {(filtrado || sp.de || sp.ate) && (
            <Link href="/financeiro/explorar" className="botao-secundario">
              Limpar filtros
            </Link>
          )}
        </div>
      </form>

      {erro && (
        <p role="alert" className="mb-4 font-semibold text-vermelho">
          {erro}
        </p>
      )}

      {resultado && (
        <>
          <section className="painel mb-4" aria-labelledby="total-titulo">
            <h2 id="total-titulo" className="text-sm font-semibold text-texto-suave">
              Total de {dataBR(filtros.de)} a {dataBR(filtros.ate)}
            </h2>
            <p className="mt-1 text-3xl font-bold">
              <Valor centavos={resultado.totalCentavos} />
            </p>
            <p className="mt-1 text-sm text-texto-suave">{resultado.itens.length === 1 ? '1 gasto' : `${resultado.itens.length} gastos`}</p>
          </section>

          {resultado.itens.length === 0 ? (
            <div className="estado-vazio">
              <p className="text-lg font-semibold">Nenhum gasto com esses filtros.</p>
              <p className="mt-1 text-texto-suave">Mude o período ou tire algum filtro para ver os resultados.</p>
            </div>
          ) : (
            <>
              <section className="painel mb-4" aria-labelledby="grafico-titulo">
                <h2 id="grafico-titulo" className="mb-3 text-xl font-bold">
                  Por categoria
                </h2>
                <GraficoCategorias dados={resultado.porCategoria} total={resultado.totalCentavos} />
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm font-semibold text-texto-suave">Ver em tabela</summary>
                  <table className="mt-2 w-full text-sm">
                    <caption className="sr-only">Gastos por categoria</caption>
                    <thead>
                      <tr className="border-b border-borda text-left text-texto-suave">
                        <th scope="col" className="py-2 font-semibold">
                          Categoria
                        </th>
                        <th scope="col" className="py-2 text-right font-semibold">
                          Valor
                        </th>
                        <th scope="col" className="py-2 text-right font-semibold">
                          %
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-borda">
                      {resultado.porCategoria.map((c) => (
                        <tr key={c.categoriaId ?? 'sem-categoria'}>
                          <th scope="row" className="py-2 text-left font-normal">
                            {c.categoria}
                          </th>
                          <td className="py-2 text-right">
                            <Valor centavos={c.valorCentavos} />
                          </td>
                          <td className="py-2 text-right tabular-nums text-texto-suave">
                            {((c.valorCentavos / resultado.totalCentavos) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-borda font-bold">
                        <th scope="row" className="py-2 text-left">
                          Total
                        </th>
                        <td className="py-2 text-right">
                          <Valor centavos={resultado.totalCentavos} />
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </details>
              </section>

              <section aria-labelledby="gastos-titulo" className="mb-6">
                <h2 id="gastos-titulo" className="mb-3 text-xl font-bold">
                  Gastos
                </h2>
                <ul className="grid gap-2">
                  {naTela.map((i) => (
                    <li key={`${i.id}-${i.eventoId ?? i.centroCustoId ?? ''}`} className="painel flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="font-semibold">{i.descricao}</p>
                        <p className="text-sm text-texto-suave">
                          {dataCurta(i.data)} · {i.categoria} · {NOMES_FORMA[i.formaPagamento as keyof typeof NOMES_FORMA] ?? i.formaPagamento}
                          {i.status === 'previsto' && ' · previsto'}
                        </p>
                        {i.rateado && (
                          <p className="text-sm text-texto-suave">
                            Parte de um gasto dividido (total <Valor centavos={i.valorTotalCentavos} />)
                          </p>
                        )}
                      </div>
                      <Valor centavos={i.valorCentavos} className="shrink-0 font-semibold" />
                    </li>
                  ))}
                </ul>
                {resultado.itens.length > naTela.length && (
                  <p className="mt-2 text-sm text-texto-suave">
                    Mostrando os {MAXIMO_NA_TELA} mais recentes de {resultado.itens.length}. O total, o gráfico e a exportação têm todos.
                  </p>
                )}
              </section>
            </>
          )}

          <details className="painel mb-4">
            <summary className="cursor-pointer font-semibold">Salvar este filtro</summary>
            <Formulario acao={salvarFiltroGastosAcao} rotulo="Salvar filtro" className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
              <label className="block">
                <span className="rotulo">Nome do filtro</span>
                <input name="nome" required maxLength={80} className="campo" placeholder="Ex.: Viagens do trimestre" />
              </label>
              <input type="hidden" name="filtros" value={JSON.stringify(filtros)} />
            </Formulario>
          </details>

          {salvosDoCaixa.length > 0 && (
            <details className="mb-4">
              <summary className="cursor-pointer text-sm font-semibold text-texto-suave">Apagar filtros salvos</summary>
              <ul className="mt-2 grid gap-2">
                {salvosDoCaixa.map((s) => (
                  <li key={s.id} className="painel flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="font-semibold">{s.nome}</span>
                    <Formulario acao={apagarFiltroGastosAcao} rotulo="Apagar" variante="perigo" className="grid">
                      <input type="hidden" name="id" value={s.id} />
                    </Formulario>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
