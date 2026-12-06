import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { categoriaDoSistema, contarLancamentosPorCategoria, listarCategorias, listarCategoriasRemovidas, nomeDoEscopo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirModulo } from '@/lib/sessao';
import { restaurarCategoriaAcao } from '../acoes-gerais';
import { EditarCategoria, NovaCategoria, SetasCategoria } from './controles';

export const metadata: Metadata = { title: 'Categorias' };

export default async function PaginaCategorias() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const escopo = await escopoAtual();
  const [categorias, removidas, contagem] = await Promise.all([
    listarCategorias(db(), acesso, escopo),
    listarCategoriasRemovidas(db(), acesso, escopo),
    contarLancamentosPorCategoria(db(), acesso),
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo={`Categorias · ${escopo.toUpperCase()}`}
        ajuda={`Categorias de despesa e de receita do caixa ${nomeDoEscopo(escopo).toLowerCase()}. O outro caixa tem as suas, separadas. A ordem daqui é a ordem dos formulários e do orçamento.`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {(['despesa', 'receita'] as const).map((tipo) => {
          const lista = categorias.filter((c) => c.tipo === tipo);
          return (
            <section key={tipo} className="painel" aria-labelledby={`cat-${tipo}`}>
              <h2 id={`cat-${tipo}`} className="text-xl font-bold">
                {tipo === 'despesa' ? 'Despesas' : 'Receitas'}
              </h2>
              {lista.length === 0 ? (
                <p className="ajuda mt-2">Nenhuma categoria ainda.</p>
              ) : (
                <ul className="mt-3 divide-y divide-borda">
                  {lista.map((c, i) => (
                    <li key={c.id} className="py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold">{c.nome}</p>
                          {c.subcategorias.length > 0 && (
                            <p className="truncate text-sm text-texto-suave">{c.subcategorias.map((s) => s.nome).join(', ')}</p>
                          )}
                        </div>
                        {podeEditar && <SetasCategoria id={c.id} nome={c.nome} primeira={i === 0} ultima={i === lista.length - 1} />}
                      </div>
                      {podeEditar && <EditarCategoria
                          id={c.id}
                          nome={c.nome}
                          destinos={categoriaDoSistema(c.nome) ? [] : lista.filter((o) => o.id !== c.id).map((o) => ({ id: o.id, nome: o.nome }))}
                          lancamentos={contagem[c.id] ?? 0}
                        />}
                    </li>
                  ))}
                </ul>
              )}
              {podeEditar && (
                <div className="mt-4 border-t border-borda pt-4">
                  <NovaCategoria escopo={escopo} tipo={tipo} />
                </div>
              )}
            </section>
          );
        })}
      </div>

      {removidas.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer font-semibold text-texto-suave">Removidas ({removidas.length})</summary>
          <ul className="mt-2 divide-y divide-borda">
            {removidas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="text-texto-suave">
                  {c.nome} · {c.tipo === 'despesa' ? 'despesa' : 'receita'}
                </span>
                {podeEditar && (
                  <Formulario acao={restaurarCategoriaAcao} rotulo="Restaurar" variante="secundario" className="flex items-center gap-2">
                    <input type="hidden" name="id" value={c.id} />
                  </Formulario>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
