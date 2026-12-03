import type { Metadata } from 'next';
import Link from 'next/link';
import { hojeEmSaoPaulo, mesDe, nomeDoEscopo, somarMeses } from '@djboss/financeiro';
import { mesAMes, nomeDoMes } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { mesCurto, mesDaUrl } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { GraficoEntradasSaidas } from '../graficos';
import { BotoesExportar } from '../exportar-links';
import { EscolhaEscopo } from '../partes';

export const metadata: Metadata = { title: 'Mês a mês' };

export default async function PaginaMesAMes({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  await exigirModulo('relatorios');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const ate = mesDaUrl(sp.ate, hoje);
  const escopo = await escopoAtual();
  const r = await mesAMes(db(), acesso, { escopo, ate });
  const link = (m: string) => `/relatorios/mes-a-mes?ate=${m.slice(0, 7)}`;
  const total = r.meses.reduce((s, m) => ({ e: s.e + m.entradasCentavos, s: s.s + m.saidasCentavos }), { e: 0, s: 0 });
  const titulo = `Entradas e saídas de ${mesCurto(r.meses[0]!.mes)} a ${mesCurto(ate)}`;

  return (
    <>
      <CabecalhoPagina
        titulo={`Mês a mês · ${escopo.toUpperCase()}`}
        ajuda="Os últimos 12 meses lado a lado, no total e por categoria. Mesmos critérios do resumo: compra no cartão na data da compra; fatura e transferência não entram."
      />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <EscolhaEscopo escopo={escopo} />
        <BotoesExportar relatorio="mes-a-mes" formatos={['pdf', 'xlsx']} filtros={{ escopo, ate }} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={link(somarMeses(ate, -12))} className="botao-secundario min-h-10 min-w-0 px-3">
          ‹ 12 meses antes
        </Link>
        <p className="min-w-52 text-center font-semibold">Até {nomeDoMes(ate).toLowerCase()}</p>
        <Link href={link(somarMeses(ate, 12))} className="botao-secundario min-h-10 min-w-0 px-3">
          12 meses depois ›
        </Link>
        {ate !== mesDe(hoje) && (
          <Link href={link(hoje)} className="inline-flex min-h-10 items-center rounded-full border border-borda px-3 text-sm font-semibold hover:bg-superficie-2">
            Até este mês
          </Link>
        )}
      </div>

      <section className="painel mb-6">
        <h2 className="mb-1 text-lg font-bold">{titulo}</h2>
        <p className="mb-3 text-sm text-texto-suave">
          No período: entradas <Valor centavos={total.e} />, saídas <Valor centavos={total.s} />, resultado <Valor centavos={total.e - total.s} />.
        </p>
        <GraficoEntradasSaidas
          titulo={titulo}
          meses={r.meses.map((m) => ({ rotulo: mesCurto(m.mes), titulo: nomeDoMes(m.mes), entradas: m.entradasCentavos, saidas: m.saidasCentavos }))}
        />
      </section>

      {/* Mobile: cards por categoria */}
      <ul className="grid gap-3 sm:hidden" aria-label="Mês a mês por categoria">
        {r.categorias.map((c) => (
          <li key={`${c.tipo}:${c.categoriaId}`} className="painel">
            <h3 className="font-semibold">{c.nome} <span className="text-xs text-texto-suave">({c.tipo === 'receita' ? 'entrada' : 'saída'})</span></h3>
            <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
              {c.valores.map((v, i) => (
                <div key={i} className="text-center">
                  <dt className="text-texto-suave">{mesCurto(r.meses[i]!.mes)}</dt>
                  <dd className="font-semibold text-right">{v === 0 ? '—' : <Valor centavos={v} />}</dd>
                </div>
              ))}
              <div className="col-span-3 text-right border-t border-borda pt-2">
                <dt className="text-texto-suave">Total</dt>
                <dd className="font-bold"><Valor centavos={c.totalCentavos} /></dd>
              </div>
            </dl>
          </li>
        ))}
        {/* Resumo geral (entradas, saídas, resultado) */}
        {[
          { texto: 'Entradas', valores: r.meses.map((m) => m.entradasCentavos), total: total.e },
          { texto: 'Saídas', valores: r.meses.map((m) => m.saidasCentavos), total: total.s },
          { texto: 'Resultado', valores: r.meses.map((m) => m.resultadoCentavos), total: total.e - total.s },
        ].map((l) => (
          <li key={l.texto} className="painel bg-superficie-2">
            <h3 className="font-semibold">{l.texto}</h3>
            <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
              {l.valores.map((v, i) => (
                <div key={i} className="text-center">
                  <dt className="text-texto-suave">{mesCurto(r.meses[i]!.mes)}</dt>
                  <dd className={`font-semibold ${v < 0 ? 'text-vermelho' : ''} text-right`}>{v === 0 ? '—' : <Valor centavos={v} />}</dd>
                </div>
              ))}
              <div className="col-span-3 text-right border-t border-borda pt-2">
                <dt className="text-texto-suave">Total</dt>
                <dd className="font-bold"><Valor centavos={l.total} /></dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>

      {/* Desktop: tabela */}
      <section className="painel hidden overflow-x-auto p-0 sm:block">
        <table className="w-full min-w-[64rem] text-sm">
          <caption className="px-4 pt-4 text-left text-lg font-bold">Por categoria · {nomeDoEscopo(escopo)}</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="sticky left-0 bg-superficie px-4 py-3 font-semibold">
                Categoria
              </th>
              {r.meses.map((m) => (
                <th key={m.mes} scope="col" className="px-2 py-3 text-right font-semibold">
                  {mesCurto(m.mes)}
                </th>
              ))}
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {[
              { texto: 'Entradas', valores: r.meses.map((m) => m.entradasCentavos), total: total.e },
              { texto: 'Saídas', valores: r.meses.map((m) => m.saidasCentavos), total: total.s },
              { texto: 'Resultado', valores: r.meses.map((m) => m.resultadoCentavos), total: total.e - total.s },
            ].map((l) => (
              <tr key={l.texto} className="bg-superficie-2 font-semibold">
                <th scope="row" className="sticky left-0 bg-superficie-2 px-4 py-2 text-left">
                  {l.texto}
                </th>
                {l.valores.map((v, i) => (
                  <td key={i} className={`px-2 py-2 text-right ${v < 0 ? 'text-vermelho' : ''}`}>
                    {v === 0 ? '—' : <Valor centavos={v} />}
                  </td>
                ))}
                <td className="px-4 py-2 text-right">
                  <Valor centavos={l.total} />
                </td>
              </tr>
            ))}
            {r.categorias.map((c) => (
              <tr key={`${c.tipo}:${c.categoriaId}`}>
                <th scope="row" className="sticky left-0 bg-superficie px-4 py-2 text-left font-normal">
                  {c.nome}
                  <span className="ml-1 text-xs text-texto-suave">({c.tipo === 'receita' ? 'entrada' : 'saída'})</span>
                </th>
                {c.valores.map((v, i) => (
                  <td key={i} className="px-2 py-2 text-right">
                    {v === 0 ? <span className="text-texto-suave">—</span> : <Valor centavos={v} />}
                  </td>
                ))}
                <td className="px-4 py-2 text-right font-semibold">
                  <Valor centavos={c.totalCentavos} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
