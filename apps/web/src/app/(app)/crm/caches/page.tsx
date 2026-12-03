import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { tem } from '@djboss/core';
import { tabelaDeCaches } from '@djboss/crm';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { AbasCrm } from '../componentes';

export const metadata: Metadata = { title: 'Cachês por casa' };

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function PaginaCaches({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await obterAcesso();
  const todos = tem(acesso, 'financeiro', 'ver');
  if (!todos && !tem(acesso, 'crm', 'ver')) notFound();
  const sp = await searchParams;
  const termo = um(sp.busca).slice(0, 80);
  const cidade = um(sp.cidade).slice(0, 100);
  const linhas = await tabelaDeCaches(db(), acesso, { termo, cidade });
  const filtrando = Boolean(termo || cidade);

  return (
    <>
      <CabecalhoPagina
        titulo="Cachês por casa"
        ajuda={
          todos
            ? 'Cachês de shows confirmados, por casa e cidade. Use para montar a proposta.'
            : 'Cachês de shows confirmados com os clientes da sua carteira, por casa e cidade.'
        }
      />
      {tem(acesso, 'crm', 'ver') && <AbasCrm atual="/crm/caches" />}

      <form className="painel mb-4 grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end" role="search" aria-label="Filtrar cachês">
        <label className="block">
          <span className="rotulo">Casa</span>
          <input name="busca" defaultValue={termo} className="campo" placeholder="Nome da casa ou do cliente" />
        </label>
        <label className="block">
          <span className="rotulo">Cidade</span>
          <input name="cidade" defaultValue={cidade} className="campo" />
        </label>
        <div className="flex gap-2">
          <button type="submit" className="botao-secundario">
            Filtrar
          </button>
          {filtrando && (
            <Link href="/crm/caches" className="botao-secundario">
              Limpar
            </Link>
          )}
        </div>
      </form>

      {linhas.length === 0 ? (
        <div className="painel">
          <p className="font-semibold">{filtrando ? 'Nenhum cachê com esses filtros.' : 'Nenhum show confirmado com cachê ainda.'}</p>
          <p className="mt-1 text-texto-suave">A tabela se monta sozinha com os shows confirmados que têm cachê.</p>
        </div>
      ) : (
        <div className="painel overflow-x-auto p-0">
          <table className="w-full min-w-[40rem] text-left">
            <thead className="border-b border-borda text-sm text-texto-suave">
              <tr>
                <th scope="col" className="px-4 py-2 font-semibold">Casa</th>
                <th scope="col" className="px-4 py-2 font-semibold">Cidade</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Shows</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Último cachê</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Faixa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {linhas.map((l) => (
                <tr key={`${l.clienteId ?? l.casa}|${l.cidade}`}>
                  <td className="px-4 py-2 font-semibold">
                    {l.clienteId && tem(acesso, 'crm', 'ver') ? (
                      <Link href={`/crm/${l.clienteId}`} className="hover:underline">
                        {l.casa}
                      </Link>
                    ) : (
                      l.casa
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {l.cidade}
                    {l.uf ? `/${l.uf}` : ''}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{l.shows}</td>
                  <td className="px-4 py-2 text-right">
                    <Valor centavos={l.ultimoCentavos} className="font-semibold" />
                    <span className="block text-xs text-texto-suave">{dataBR(l.ultimaData)}</span>
                  </td>
                  <td className="px-4 py-2 text-right text-sm">
                    {l.menorCentavos === l.maiorCentavos ? (
                      '—'
                    ) : (
                      <>
                        <Valor centavos={l.menorCentavos} /> a <Valor centavos={l.maiorCentavos} />
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
