import type { Metadata } from 'next';
import Link from 'next/link';
import { dre, hojeEmSaoPaulo, nomeDoEscopo, periodoDaUrl, type LinhaDre } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { mesCurto } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { podeVerRelatorioFinanceiro } from '@djboss/core';
import { BotoesExportar } from '../../relatorios/exportar-links';
import { FiltroPeriodo, nomeDoPeriodo, Valor } from '../componentes';

export const metadata: Metadata = { title: 'DRE' };

export default async function PaginaDre({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const sp = await searchParams;
  // Sem período escolhido, o DRE abre nos últimos 3 meses.
  const periodo = periodoDaUrl(sp.mes || sp.periodo || sp.p || sp.de ? sp : { periodo: '3m' }, hoje);
  const d = await dre(db(), acesso, { escopo, de: periodo.de, ate: periodo.ate });
  const margem = d.margemBp == null ? null : (d.margemBp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  return (
    <>
      <CabecalhoPagina
        titulo={`DRE · ${escopo.toUpperCase()}`}
        ajuda={`Demonstração do resultado do caixa ${nomeDoEscopo(escopo).toLowerCase()}, por competência: receitas, custos dos shows e despesas. Compras no cartão entram no mês da compra; pagamento de fatura e transferências não entram.`}
        acao={
          podeVerRelatorioFinanceiro(acesso) && (
            <BotoesExportar relatorio="dre" formatos={['pdf', 'xlsx']} filtros={{ escopo, de: periodo.de, ate: periodo.ate }} />
          )
        }
      />
      <FiltroPeriodo caminho="/financeiro/dre" periodo={periodo} hoje={hoje} />

      <section className="painel max-w-3xl p-0" aria-labelledby="dre-titulo">
        <h2 id="dre-titulo" className="border-b border-borda px-4 py-3 text-xl font-bold sm:px-5">
          {nomeDoPeriodo(periodo)}
        </h2>
        <table className="w-full text-sm sm:text-base">
          <caption className="sr-only">Demonstração do resultado, {nomeDoPeriodo(periodo)}</caption>
          <tbody>
            <Grupo titulo="Receitas" total={d.receitasCentavos} linhas={d.receitas} sinal="+" />
            {escopo === 'pj' && <Grupo titulo="(−) Custos dos shows" total={d.custosCentavos} linhas={d.custos} sinal="-" />}
            {escopo === 'pj' && <Total titulo="Resultado bruto" valor={d.resultadoBrutoCentavos} />}
            <Grupo titulo={escopo === 'pj' ? '(−) Despesas' : '(−) Gastos'} total={d.despesasCentavos} linhas={d.despesas} sinal="-" />
            <Total titulo="Resultado do período" valor={d.resultadoCentavos} destaque />
            {margem != null && (
              <tr>
                <th scope="row" className="px-4 pb-4 text-left font-normal text-texto-suave sm:px-5">
                  Margem (resultado ÷ receitas)
                </th>
                <td className="px-4 pb-4 text-right font-semibold tabular-nums sm:px-5">{margem}%</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {d.semValor > 0 && (
        <p className="mt-3 text-sm font-semibold text-amarelo">
          {d.semValor === 1 ? '1 despesa sem valor não entrou no DRE.' : `${d.semValor} despesas sem valor não entraram no DRE.`}{' '}
          <Link href="/financeiro/lancamentos?periodo=tudo&status=pendente_valor" className="underline">
            Informar valores
          </Link>
        </p>
      )}

      {d.meses.length > 1 && (
        <section className="mt-8" aria-labelledby="dre-meses">
          <h2 id="dre-meses" className="mb-3 text-xl font-bold">
            Mês a mês
          </h2>
          {/* Mobile: cards */}
          <ul className="grid gap-3 sm:hidden" aria-label="DRE mês a mês">
            {d.meses.map((m) => (
              <li key={m.mes} className="painel">
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/financeiro/dre?mes=${m.mes.slice(0, 7)}`} className="font-semibold hover:underline">
                    {mesCurto(m.mes)}
                  </Link>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <dt className="text-texto-suave">Receitas</dt>
                    <dd className="font-semibold"><Valor centavos={m.receitasCentavos} /></dd>
                  </div>
                  <div>
                    <dt className="text-texto-suave">Custos + despesas</dt>
                    <dd className="font-semibold"><Valor centavos={m.custosCentavos + m.despesasCentavos} /></dd>
                  </div>
                  <div className="text-right">
                    <dt className="text-texto-suave">Resultado</dt>
                    <dd className={`font-bold ${m.resultadoCentavos < 0 ? 'text-vermelho' : 'text-verde'}`}>
                      <Valor centavos={Math.abs(m.resultadoCentavos)} sinal={m.resultadoCentavos < 0 ? '-' : undefined} />
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>

          {/* Desktop: tabela */}
          <div className="painel hidden overflow-x-auto p-0 sm:block">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b border-borda text-left text-texto-suave">
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Mês
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">
                    Receitas
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">
                    Custos + despesas
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Resultado
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {d.meses.map((m) => (
                  <tr key={m.mes}>
                    <th scope="row" className="px-4 py-2 text-left font-semibold">
                      <Link href={`/financeiro/dre?mes=${m.mes.slice(0, 7)}`} className="hover:underline">
                        {mesCurto(m.mes)}
                      </Link>
                    </th>
                    <td className="px-3 py-2 text-right">
                      <Valor centavos={m.receitasCentavos} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Valor centavos={m.custosCentavos + m.despesasCentavos} />
                    </td>
                    <td className={`px-4 py-2 text-right font-semibold ${m.resultadoCentavos < 0 ? 'text-vermelho' : 'text-verde'}`}>
                      <Valor centavos={Math.abs(m.resultadoCentavos)} sinal={m.resultadoCentavos < 0 ? '-' : undefined} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function Grupo({ titulo, total, linhas, sinal }: { titulo: string; total: number; linhas: LinhaDre[]; sinal: '+' | '-' }) {
  return (
    <>
      <tr className="border-t border-borda first:border-t-0">
        <th scope="rowgroup" className="px-4 pt-4 text-left font-bold sm:px-5">
          {titulo}
        </th>
        <td className="px-4 pt-4 text-right font-bold sm:px-5">
          <Valor centavos={total} />
        </td>
      </tr>
      {linhas.length === 0 ? (
        <tr>
          <td colSpan={2} className="px-4 pb-3 pl-8 text-texto-suave sm:px-5 sm:pl-9">
            Nada no período.
          </td>
        </tr>
      ) : (
        linhas.map((l, i) => (
          <tr key={l.categoriaId}>
            <th scope="row" className={`px-4 pl-8 text-left font-normal text-texto-suave sm:px-5 sm:pl-9 ${i === linhas.length - 1 ? 'pb-4' : 'pb-1'}`}>
              {l.nome}
            </th>
            <td className={`px-4 text-right text-texto-suave sm:px-5 ${i === linhas.length - 1 ? 'pb-4' : 'pb-1'}`}>
              <Valor centavos={l.totalCentavos} sinal={sinal === '-' ? undefined : undefined} />
            </td>
          </tr>
        ))
      )}
    </>
  );
}

function Total({ titulo, valor, destaque = false }: { titulo: string; valor: number; destaque?: boolean }) {
  return (
    <tr className={`border-t-2 border-borda ${destaque ? 'bg-superficie-2' : ''}`}>
      <th scope="row" className={`px-4 py-3 text-left sm:px-5 ${destaque ? 'text-lg font-bold' : 'font-bold'}`}>
        {titulo}
      </th>
      <td className={`px-4 py-3 text-right sm:px-5 ${destaque ? 'text-lg' : ''} font-bold ${valor < 0 ? 'text-vermelho' : 'text-verde'}`}>
        <Valor centavos={Math.abs(valor)} sinal={valor < 0 ? '-' : undefined} />
      </td>
    </tr>
  );
}
