import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { alertasDeOrcamento, custoNoPeriodo, hojeEmSaoPaulo, listarCategorias, periodoDaUrl } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { valorParaCampo } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { salvarOrcamentoAcao } from '../acoes';
import { EditarCategoria, NovaCategoria, SetasCategoria } from '../categorias/controles';
import { FiltroPeriodo, nomeDoPeriodo, Valor } from '../componentes';

export const metadata: Metadata = { title: 'Orçamento' };

export default async function PaginaOrcamento({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const periodo = periodoDaUrl(await searchParams, hoje);
  const [categorias, limites, custo] = await Promise.all([
    listarCategorias(db(), acesso, escopo),
    alertasDeOrcamento(db(), acesso, periodo.ate ?? hoje, escopo),
    custoNoPeriodo(db(), acesso, { de: periodo.de, ate: periodo.ate, escopo }),
  ]);
  const despesas = categorias.filter((c) => c.tipo === 'despesa');
  const meses = custo.meses;

  return (
    <>
      <CabecalhoPagina
        titulo={`Orçamento · ${escopo.toUpperCase()}`}
        ajuda="Um limite por mês para cada categoria de despesa. Adicione, renomeie, remova e mude a ordem das categorias aqui mesmo. Em períodos de vários meses, o limite é somado mês a mês."
      />
      <FiltroPeriodo caminho="/financeiro/orcamento" periodo={periodo} hoje={hoje} />
      {meses > 1 && (
        <p className="ajuda -mt-2 mb-4">
          {nomeDoPeriodo(periodo)}: {meses} meses, limite × {meses}.
        </p>
      )}

      {/* Mobile: cards */}
      <ul className="grid gap-3 sm:hidden">
        {despesas.map((c, i) => {
          const l = limites.find((x) => x.categoriaId === c.id);
          const gasto = custo.porCategoria.find((x) => x.categoriaId === c.id)?.totalCentavos ?? 0;
          const limite = l ? l.limiteCentavos * meses : null;
          const percentual = limite ? Math.floor((gasto * 100) / limite) : 0;
          const atingido = limite != null && gasto >= limite;
          const cor = !limite ? 'bg-cinza' : atingido ? 'bg-vermelho' : percentual >= 80 ? 'bg-amarelo' : 'bg-verde';
          return (
            <li key={c.id} className={`painel ${atingido ? 'border-vermelho/60' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{c.nome}</p>
                  <p className="text-sm">
                    <Valor centavos={gasto} className="font-semibold" />
                    {limite != null && (
                      <span className="text-texto-suave">
                        {' '}
                        de <Valor centavos={limite} />
                      </span>
                    )}
                  </p>
                </div>
                {podeEditar && <SetasCategoria id={c.id} nome={c.nome} primeira={i === 0} ultima={i === despesas.length - 1} />}
              </div>
              {limite != null ? (
                <>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-superficie-2"
                    role="progressbar"
                    aria-valuenow={percentual}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${percentual}% do limite de ${c.nome}`}
                  >
                    <div className={`h-full ${cor}`} style={{ width: `${Math.min(100, percentual)}%` }} />
                  </div>
                  <p className={`mt-1 text-sm ${atingido ? 'font-semibold text-vermelho' : 'text-texto-suave'}`}>
                    {atingido ? `Limite atingido (${percentual}%).` : `${percentual}% do limite.`}
                  </p>
                </>
              ) : (
                <p className="ajuda mt-1">Sem limite definido.</p>
              )}
              {podeEditar && (
                <>
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer font-semibold underline">{l ? 'Mudar limite' : 'Definir limite'}</summary>
                    <Formulario acao={salvarOrcamentoAcao} rotulo="Salvar limite" limparAoSalvar={false} className="mt-3 grid gap-3">
                      <input type="hidden" name="categoriaId" value={c.id} />
                      <Campo
                        rotulo="Limite por mês (R$)"
                        nome="limite"
                        inputMode="decimal"
                        defaultValue={valorParaCampo(l?.limiteCentavos)}
                        ajuda="Deixe vazio para tirar o limite."
                      />
                    </Formulario>
                  </details>
                  <EditarCategoria id={c.id} nome={c.nome} />
                </>
              )}
            </li>
          );
        })}
      </ul>

      {/* Desktop: grid */}
      <ul className="hidden sm:grid gap-3 sm:grid-cols-2">
        {despesas.map((c, i) => {
          const l = limites.find((x) => x.categoriaId === c.id);
          const gasto = custo.porCategoria.find((x) => x.categoriaId === c.id)?.totalCentavos ?? 0;
          const limite = l ? l.limiteCentavos * meses : null;
          const percentual = limite ? Math.floor((gasto * 100) / limite) : 0;
          const atingido = limite != null && gasto >= limite;
          const cor = !limite ? 'bg-cinza' : atingido ? 'bg-vermelho' : percentual >= 80 ? 'bg-amarelo' : 'bg-verde';
          return (
            <li key={c.id} className={`painel ${atingido ? 'border-vermelho/60' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{c.nome}</p>
                  <p className="text-sm">
                    <Valor centavos={gasto} className="font-semibold" />
                    {limite != null && (
                      <span className="text-texto-suave">
                        {' '}
                        de <Valor centavos={limite} />
                      </span>
                    )}
                  </p>
                </div>
                {podeEditar && <SetasCategoria id={c.id} nome={c.nome} primeira={i === 0} ultima={i === despesas.length - 1} />}
              </div>
              {limite != null ? (
                <>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-superficie-2"
                    role="progressbar"
                    aria-valuenow={percentual}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${percentual}% do limite de ${c.nome}`}
                  >
                    <div className={`h-full ${cor}`} style={{ width: `${Math.min(100, percentual)}%` }} />
                  </div>
                  <p className={`mt-1 text-sm ${atingido ? 'font-semibold text-vermelho' : 'text-texto-suave'}`}>
                    {atingido ? `Limite atingido (${percentual}%).` : `${percentual}% do limite.`}
                  </p>
                </>
              ) : (
                <p className="ajuda mt-1">Sem limite definido.</p>
              )}
              {podeEditar && (
                <>
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer font-semibold underline">{l ? 'Mudar limite' : 'Definir limite'}</summary>
                    <Formulario acao={salvarOrcamentoAcao} rotulo="Salvar limite" limparAoSalvar={false} className="mt-3 grid gap-3">
                      <input type="hidden" name="categoriaId" value={c.id} />
                      <Campo
                        rotulo="Limite por mês (R$)"
                        nome="limite"
                        inputMode="decimal"
                        defaultValue={valorParaCampo(l?.limiteCentavos)}
                        ajuda="Deixe vazio para tirar o limite."
                      />
                    </Formulario>
                  </details>
                  <EditarCategoria id={c.id} nome={c.nome} />
                </>
              )}
            </li>
          );
        })}
      </ul>

      {podeEditar && (
        <section className="painel mt-6 max-w-md" aria-labelledby="nova-cat">
          <h2 id="nova-cat" className="mb-3 text-xl font-bold">
            Nova categoria no orçamento
          </h2>
          <NovaCategoria escopo={escopo} tipo="despesa" comLimite />
        </section>
      )}
    </>
  );
}
