import type { Metadata } from 'next';
import Link from 'next/link';
import { fluxoDeCaixa, hojeEmSaoPaulo, listarCaixas, mesDe, somarMeses } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { mesCurto, mesPorExtenso } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';

export const metadata: Metadata = { title: 'Fluxo de caixa' };

export default async function PaginaFluxo({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const caixas = await listarCaixas(db(), acesso);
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
  const de = somarMeses(mesDe(hoje), -2);
  const ate = somarMeses(mesDe(hoje), 6);
  const fluxo = await fluxoDeCaixa(db(), acesso, { caixaId: caixa.id, de, ate, hoje });
  const mesAtual = mesDe(hoje);

  return (
    <>
      <CabecalhoPagina
        titulo="Fluxo de caixa"
        ajuda="Dois meses para trás e seis para frente. Realizado é o que já foi pago ou recebido; previsto é o que ainda vence. Atrasados entram no mês atual. Fatura aberta sai no vencimento."
      />

      <nav aria-label="Escolher caixa" className="mb-4 flex flex-wrap gap-2">
        {caixas.map((c) => (
          <Link
            key={c.id}
            href={`/financeiro/fluxo?caixa=${c.id}`}
            aria-current={c.id === caixa.id ? 'page' : undefined}
            className="botao-secundario aria-[current=page]:border-couro aria-[current=page]:bg-couro aria-[current=page]:text-sobre-couro"
          >
            {c.nome}
          </Link>
        ))}
      </nav>

      <p className="mb-3 text-sm text-texto-suave">
        Saldo antes de {mesPorExtenso(de).toLowerCase()}: <Valor centavos={fluxo.saldoInicialCentavos} className="font-semibold text-texto" />
      </p>

      <div className="painel overflow-x-auto p-0">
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
                  <td className={`px-4 py-3 text-right font-bold ${m.saldoFinal < 0 ? 'text-vermelho' : ''}`}>
                    <Valor centavos={m.saldoFinal} />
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
