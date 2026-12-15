import type { Metadata } from 'next';
import Link from 'next/link';
import { custoNoPeriodo, fluxoDeCaixa, hojeEmSaoPaulo, listarCaixas, mesDe, periodoDaUrl, somarMeses, tiposDoEscopo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { BotaoSaldos, Saldo } from '@/components/saldos';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { mesCurto, mesPorExtenso } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { FiltroPeriodo, Valor } from '../componentes';

export const metadata: Metadata = { title: 'Fluxo de caixa' };

export default async function PaginaFluxo({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const caixas = (await listarCaixas(db(), acesso)).filter((c) => tiposDoEscopo(escopo).includes(c.tipo));
  const pedido = Array.isArray(sp.caixa) ? sp.caixa[0] : sp.caixa;
  const caixa = caixas.find((c) => c.id === pedido) ?? caixas[0];
  if (!caixa) {
    return (
      <>
        <CabecalhoPagina titulo="Fluxo de caixa" ajuda="Entradas e saídas mês a mês." />
        <p className="painel">Nenhum caixa cadastrado.</p>
      </>
    );
  }
  const mesAtual = mesDe(hoje);
  const escolheuPeriodo = Boolean(sp.mes || sp.periodo || sp.p || sp.de);
  const periodo = periodoDaUrl(sp, hoje);
  let de = escolheuPeriodo && periodo.de ? periodo.de : somarMeses(mesAtual, -2);
  let ate = escolheuPeriodo && periodo.ate ? periodo.ate : somarMeses(mesAtual, 6);
  if (escolheuPeriodo && !periodo.de) {
    // Histórico completo: do primeiro ao último lançamento deste caixa (e pelo menos até 6 meses à frente).
    const limites = await custoNoPeriodo(db(), acesso, { de: null, ate: null, escopo });
    de = limites.primeiroMes ?? somarMeses(mesAtual, -2);
    ate = [limites.ultimoMes ?? mesAtual, somarMeses(mesAtual, 6)].sort().at(-1)!;
  }
  const fluxo = await fluxoDeCaixa(db(), acesso, { caixaId: caixa.id, de, ate, hoje });

  return (
    <>
      <CabecalhoPagina
        titulo={`Fluxo de caixa · ${escopo.toUpperCase()}`}
        ajuda="Sem escolher período: dois meses para trás e seis para frente. Realizado é o que já foi pago ou recebido; previsto é o que ainda vence. Atrasados entram no mês atual. Fatura aberta sai no vencimento."
        acao={<BotaoSaldos />}
      />

      {caixas.length > 1 && (
        <nav aria-label="Escolher caixa" className="mb-4 flex flex-wrap gap-2">
          {caixas.map((c) => (
            <Link
              key={c.id}
              href={`/financeiro/fluxo?caixa=${c.id}`}
              aria-current={c.id === caixa.id ? 'page' : undefined}
              className="botao-secundario aria-[current=page]:border-transparent aria-[current=page]:bg-acento-suave aria-[current=page]:text-acento"
            >
              {c.nome}
            </Link>
          ))}
        </nav>
      )}

      <FiltroPeriodo
        caminho="/financeiro/fluxo"
        periodo={escolheuPeriodo ? periodo : { de, ate, atalho: null }}
        hoje={hoje}
        outros={{ caixa: caixa.id }}
      />

      <p className="mb-3 text-sm text-texto-suave">
        Saldo antes de {mesPorExtenso(de).toLowerCase()}: <Saldo centavos={fluxo.saldoInicialCentavos} className="font-semibold text-texto" />
      </p>

      {/* Mobile: cards */}
      <ul className="grid gap-3 sm:hidden" aria-label={`Fluxo de caixa de ${caixa.nome}`}>
        {fluxo.meses.map((m) => {
          const entradas = m.entradasRealizadas + m.entradasPrevistas;
          const saidas = m.saidasRealizadas + m.saidasPrevistas;
          const atual = m.mes === mesAtual;
          return (
            <li key={m.mes} className={`painel ${atual ? 'ring-1 ring-couro/40' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <Link href={`/financeiro/lancamentos?mes=${m.mes.slice(0, 7)}&caixa=${caixa.id}`} className="font-semibold hover:underline">
                  {mesCurto(m.mes)}
                </Link>
                {atual && <span className="text-xs text-texto-suave">este mês</span>}
              </div>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-texto-suave">Entradas</dt>
                  <dd className="font-semibold text-verde"><Valor centavos={entradas} /></dd>
                  {m.entradasPrevistas > 0 && <dd className="text-xs text-texto-suave"><Valor centavos={m.entradasPrevistas} /> prev.</dd>}
                </div>
                <div>
                  <dt className="text-texto-suave">Saídas</dt>
                  <dd className="font-semibold"><Valor centavos={saidas} /></dd>
                  {m.saidasPrevistas > 0 && <dd className="text-xs text-texto-suave"><Valor centavos={m.saidasPrevistas} /> prev.</dd>}
                </div>
                <div className="text-right">
                  <dt className="text-texto-suave">Saldo</dt>
                  <dd className="font-bold"><Saldo centavos={m.saldoFinal} /></dd>
                  {m.aberturaCentavos !== 0 && <dd className="text-xs text-texto-suave">com saldo de abertura</dd>}
                </div>
              </dl>
            </li>
          );
        })}
      </ul>

      {/* Desktop: tabela */}
      <div className="painel hidden overflow-x-auto p-0 sm:block">
        <table className="w-full min-w-[38rem] text-sm">
          <caption className="sr-only">Fluxo de caixa de {caixa.nome}</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="px-4 py-3 font-semibold">
                Mês
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Entradas
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Saídas
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Saldo no fim do mês
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {fluxo.meses.map((m) => {
              const entradas = m.entradasRealizadas + m.entradasPrevistas;
              const saidas = m.saidasRealizadas + m.saidasPrevistas;
              const atual = m.mes === mesAtual;
              return (
                <tr key={m.mes} className={atual ? 'bg-superficie-2' : ''}>
                  <th scope="row" className="px-4 py-3 text-left font-semibold">
                    <Link href={`/financeiro/lancamentos?mes=${m.mes.slice(0, 7)}&caixa=${caixa.id}`} className="hover:underline">
                      {mesCurto(m.mes)}
                    </Link>
                    {atual && <span className="ml-2 text-xs text-texto-suave">este mês</span>}
                  </th>
                  <td className="px-3 py-3 text-right">
                    <Valor centavos={entradas} className="text-verde" />
                    {m.entradasPrevistas > 0 && m.entradasRealizadas > 0 && (
                      <span className="block text-xs text-texto-suave">
                        <Valor centavos={m.entradasPrevistas} /> previsto
                      </span>
                    )}
                    {m.entradasPrevistas > 0 && m.entradasRealizadas === 0 && <span className="block text-xs text-texto-suave">previsto</span>}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <Valor centavos={saidas} />
                    {m.saidasPrevistas > 0 && m.saidasRealizadas > 0 && (
                      <span className="block text-xs text-texto-suave">
                        <Valor centavos={m.saidasPrevistas} /> previsto
                      </span>
                    )}
                    {m.saidasPrevistas > 0 && m.saidasRealizadas === 0 && <span className="block text-xs text-texto-suave">previsto</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-bold">
                    <Saldo centavos={m.saldoFinal} />
                    {m.aberturaCentavos !== 0 && <span className="block text-xs font-normal text-texto-suave">com saldo de abertura</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ajuda mt-3">Despesas sem valor não entram na projeção. Informe o valor para que elas apareçam aqui.</p>
    </>
  );
}
