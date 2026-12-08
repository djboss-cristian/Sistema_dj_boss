import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { listarCategorias, listarRegras, nomeDoEscopo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirModulo } from '@/lib/sessao';
import { removerRegraAcao } from './acoes';
import { NovaRegra } from './nova-regra';

export const metadata: Metadata = { title: 'Regras de categoria' };

export default async function PaginaRegras() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const escopo = await escopoAtual();
  const [regras, categorias] = await Promise.all([listarRegras(db(), acesso, escopo), listarCategorias(db(), acesso, escopo)]);

  return (
    <>
      <CabecalhoPagina
        titulo={`Regras de categoria · ${escopo.toUpperCase()}`}
        ajuda={`Quando a descrição de um movimento do banco, de um cupom ou de um lançamento novo tiver o texto da regra, a categoria já vem escolhida. Vale só para o caixa ${nomeDoEscopo(escopo).toLowerCase()}. Você também cria uma regra pelo botão "Sempre usar esta categoria", na aba Bancos.`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="painel min-w-0" aria-labelledby="regras-lista">
          <h2 id="regras-lista" className="text-xl font-bold">
            Regras
          </h2>
          {regras.length === 0 ? (
            <p className="ajuda mt-2">Nenhuma regra ainda.</p>
          ) : (
            <ul className="mt-3 divide-y divide-borda">
              {regras.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">Contém “{r.texto}”</p>
                    <p className="break-words text-sm text-texto-suave">
                      {r.categoria}
                      {r.subcategoria ? ` · ${r.subcategoria}` : ''}
                    </p>
                  </div>
                  {podeEditar && (
                    <Formulario acao={removerRegraAcao} rotulo="Remover" variante="secundario" className="shrink-0">
                      <input type="hidden" name="id" value={r.id} />
                    </Formulario>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        {podeEditar && (
          <section className="painel min-w-0" aria-labelledby="regras-nova">
            <h2 id="regras-nova" className="text-xl font-bold">
              Nova regra
            </h2>
            <div className="mt-3">
              <NovaRegra
                escopo={escopo}
                categorias={categorias.map((c) => ({ id: c.id, nome: c.nome, subcategorias: c.subcategorias.map((s) => ({ id: s.id, nome: s.nome })) }))}
              />
            </div>
          </section>
        )}
      </div>
    </>
  );
}
