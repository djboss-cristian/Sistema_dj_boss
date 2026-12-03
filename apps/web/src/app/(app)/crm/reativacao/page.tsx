import type { Metadata } from 'next';
import Link from 'next/link';
import { clientesParaReativar, META_PARCERIA, parceriasDaCarteira, posVendaPendentes } from '@djboss/crm';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { AbasCrm } from '../componentes';

export const metadata: Metadata = { title: 'Reativação' };

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const tempo = (dias: number) => (dias >= 60 ? `${Math.floor(dias / 30)} meses` : `${dias} dias`);

export default async function PaginaReativacao({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('crm');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const pedido = Number(um(sp.meses));
  const meses = Number.isInteger(pedido) && pedido >= 1 && pedido <= 120 ? pedido : 6;

  const [parados, parcerias, posVenda] = await Promise.all([
    clientesParaReativar(db(), acesso, hoje, meses),
    parceriasDaCarteira(db(), acesso, hoje),
    posVendaPendentes(db(), acesso, hoje),
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo="Reativação"
        ajuda="Pós-venda dos shows que passaram, casas parceiras (três datas por ano) e clientes da sua carteira sem contato há tempo."
      />
      <AbasCrm atual="/crm/reativacao" />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="painel" aria-labelledby="t-posvenda">
          <h2 id="t-posvenda" className="text-xl font-bold">
            Pós-venda a fazer
          </h2>
          <p className="ajuda">Shows dos últimos 60 dias sem o retorno do contratante.</p>
          {posVenda.length === 0 ? (
            <p className="mt-2 text-sm text-texto-suave">Nenhum pós-venda pendente.</p>
          ) : (
            <ul className="mt-2 divide-y divide-borda">
              {posVenda.map((p) => (
                <li key={p.eventoId}>
                  <Link href={`/eventos/${p.eventoId}#t-posvenda`} className="flex flex-wrap justify-between gap-2 py-2 hover:underline">
                    <span className="font-semibold">{p.clienteNome}</span>
                    <span className="text-sm text-texto-suave">
                      {p.nome} · {dataBR(p.data)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="painel" aria-labelledby="t-parcerias">
          <h2 id="t-parcerias" className="text-xl font-bold">
            Parcerias
          </h2>
          <p className="ajuda">
            Meta: {META_PARCERIA} datas por ano em cada casa parceira, com 2 a 3 meses entre elas. Marque a parceria na ficha do cliente.
          </p>
          {parcerias.length === 0 ? (
            <p className="mt-2 text-sm text-texto-suave">Nenhuma casa marcada como parceria.</p>
          ) : (
            <ul className="mt-2 grid gap-2">
              {parcerias.map((p) => {
                const s = p.situacao;
                return (
                  <li key={p.clienteId} className={`rounded-xl border p-3 ${s.lembrar ? 'border-amarelo' : 'border-borda'}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link href={`/crm/${p.clienteId}`} className="font-semibold underline">
                        {p.nome}
                      </Link>
                      <span className="text-sm font-semibold">
                        {s.datasNoAno} de {META_PARCERIA} em {s.ano}
                      </span>
                    </div>
                    <p className="text-sm">
                      {s.proximaMarcada
                        ? `Próxima data marcada: ${dataBR(s.proximaMarcada)}.`
                        : s.faltam === 0
                          ? 'Meta do ano cumprida.'
                          : s.janela
                            ? `Marcar a próxima entre ${dataBR(s.janela.de)} e ${dataBR(s.janela.ate)}.`
                            : 'Ainda sem show: marcar a primeira data.'}
                    </p>
                    {s.lembrar && <p className="text-sm font-semibold text-amarelo">Hora de oferecer a próxima data.</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="painel mt-4" aria-labelledby="t-parados">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="t-parados" className="text-xl font-bold">
              Sem contato há {meses} {meses === 1 ? 'mês' : 'meses'} ou mais
            </h2>
            <p className="ajuda">Contato = último show ou último movimento de negociação. Quem já tem show marcado fica fora.</p>
          </div>
          <form className="flex items-end gap-2" aria-label="Mudar o tempo sem contato">
            <label className="block">
              <span className="rotulo">Meses</span>
              <input type="number" name="meses" min={1} max={120} defaultValue={meses} className="campo w-24" />
            </label>
            <button type="submit" className="botao-secundario min-h-11">
              Filtrar
            </button>
          </form>
        </div>
        {parados.length === 0 ? (
          <p className="mt-3 text-sm text-texto-suave">Nenhum cliente parado na sua carteira.</p>
        ) : (
          <ul className="mt-3 divide-y divide-borda">
            {parados.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <Link href={`/crm/${c.id}`} className="font-semibold underline">
                    {c.nome}
                  </Link>
                  {c.cidade && (
                    <span className="text-sm text-texto-suave">
                      {' '}
                      · {c.cidade}
                      {c.uf ? `/${c.uf}` : ''}
                    </span>
                  )}
                  {c.parceria && <span className="ml-2 rounded-full border border-dourado/60 px-2 py-0.5 text-xs font-semibold">Parceria</span>}
                </span>
                <span className="text-sm">
                  {c.ultimoContato ? `Último contato ${dataBR(c.ultimoContato)} (${tempo(c.diasSemContato ?? 0)})` : 'Nunca teve contato'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
