import type { Metadata } from 'next';
import { hojeEmSaoPaulo, nomeDoEscopo } from '@djboss/financeiro';
import { nomeDoMes, previsaoDeCaixa } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { BotaoSaldos, Saldo } from '@/components/saldos';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { mesCurto } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { GraficoSaldo } from '../graficos';
import { EscolhaEscopo } from '../partes';

export const metadata: Metadata = { title: 'Previsão de caixa' };

const BASE = {
  ano_passado: 'mesmo mês nos anos anteriores',
  ultimos_meses: 'média dos últimos 3 meses',
  sem_historico: 'sem histórico',
} as const;

export default async function PaginaPrevisao() {
  const acesso = await exigirModulo('financeiro');
  await exigirModulo('relatorios');
  const escopo = await escopoAtual();
  const r = await previsaoDeCaixa(db(), acesso, { escopo, hoje: hojeEmSaoPaulo() });
  const negativo = r.meses.find((m) => m.saldoFinalCentavos < 0);
  const apertado = !negativo && r.meses.find((m) => m.saldoMinimoCentavos < 0);

  return (
    <>
      <CabecalhoPagina
        titulo={`Previsão de caixa · ${escopo.toUpperCase()}`}
        ajuda="Próximos 6 meses. Para cada mês, vale o maior entre o que já está lançado e o que costuma acontecer (histórico). A faixa mostra o saldo se as entradas vierem 20% abaixo ou acima."
        acao={<BotaoSaldos />}
      />
      <EscolhaEscopo escopo={escopo} />

      {negativo && (
        <p className="mb-4 rounded-lg border border-vermelho/50 bg-vermelho/10 px-4 py-3 text-sm font-semibold" role="alert">
          <span aria-hidden>⚠ </span>Pela previsão, o caixa {nomeDoEscopo(escopo)} fica negativo em {nomeDoMes(negativo.mes).toLowerCase()}.
        </p>
      )}
      {apertado && (
        <p className="mb-4 rounded-lg border border-amarelo/60 bg-amarelo/10 px-4 py-3 text-sm font-semibold">
          <span aria-hidden>⚠ </span>Se as entradas vierem 20% abaixo, o caixa fica negativo em {nomeDoMes(apertado.mes).toLowerCase()}.
        </p>
      )}

      <section className="painel mb-6">
        <h2 className="mb-1 text-lg font-bold">Saldo no fim de cada mês</h2>
        <p className="mb-3 text-sm text-texto-suave">
          Saldo de hoje: <Saldo centavos={r.saldoInicialCentavos} className="font-semibold text-texto" />
        </p>
        <GraficoSaldo
          titulo={`Saldo previsto de ${nomeDoEscopo(escopo)} nos próximos 6 meses`}
          pontos={r.meses.map((m) => ({
            rotulo: mesCurto(m.mes),
            titulo: nomeDoMes(m.mes),
            saldo: m.saldoFinalCentavos,
            minimo: m.saldoMinimoCentavos,
            maximo: m.saldoMaximoCentavos,
          }))}
        />
      </section>

      {/* Mobile: cards */}
      <ul className="grid gap-3 sm:hidden" aria-label="Previsão mês a mês">
        {r.meses.map((m, i) => (
          <li key={m.mes} className={`painel ${i === 0 ? 'ring-1 ring-couro/40' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{mesCurto(m.mes)}</span>
              {i === 0 && <span className="text-xs text-texto-suave">este mês</span>}
            </div>
            <span className="text-xs text-texto-suave">Histórico: {BASE[m.historico.base]}</span>
            <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt className="text-texto-suave">Entradas</dt>
                <dd className="font-semibold"><Valor centavos={m.provavel.entradasCentavos} /></dd>
                <dd className="text-xs text-texto-suave">lançado <Valor centavos={m.lancado.entradasCentavos} /></dd>
              </div>
              <div>
                <dt className="text-texto-suave">Saídas</dt>
                <dd className="font-semibold"><Valor centavos={m.provavel.saidasCentavos} /></dd>
                <dd className="text-xs text-texto-suave">lançado <Valor centavos={m.lancado.saidasCentavos} /></dd>
              </div>
              <div className="text-right">
                <dt className="text-texto-suave">Saldo final</dt>
                <dd className="font-bold"><Saldo centavos={m.saldoFinalCentavos} /></dd>
                <dd className="text-xs text-texto-suave">entre <Saldo centavos={m.saldoMinimoCentavos} /> e <Saldo centavos={m.saldoMaximoCentavos} /></dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>

      {/* Desktop: tabela */}
      <section className="hidden overflow-x-auto p-0 sm:block">
        <table className="w-full min-w-[46rem] text-sm">
          <caption className="px-4 pt-4 text-left text-lg font-bold">Mês a mês</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="px-4 py-3 font-semibold">Mês</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Entradas prováveis</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Saídas prováveis</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Saldo no fim do mês</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {r.meses.map((m, i) => (
              <tr key={m.mes} className={i === 0 ? 'bg-superficie-2' : ''}>
                <th scope="row" className="px-4 py-3 text-left">
                  <span className="font-semibold">{mesCurto(m.mes)}</span>
                  {i === 0 && <span className="ml-2 text-xs text-texto-suave">este mês (o que ainda falta)</span>}
                  <span className="block text-xs font-normal text-texto-suave">Histórico: {BASE[m.historico.base]}</span>
                </th>
                <td className="px-3 py-3 text-right">
                  <Valor centavos={m.provavel.entradasCentavos} />
                  <span className="block text-xs text-texto-suave">lançado <Valor centavos={m.lancado.entradasCentavos} /></span>
                </td>
                <td className="px-3 py-3 text-right">
                  <Valor centavos={m.provavel.saidasCentavos} />
                  <span className="block text-xs text-texto-suave">lançado <Valor centavos={m.lancado.saidasCentavos} /></span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Saldo centavos={m.saldoFinalCentavos} className="font-bold" />
                  <span className="block text-xs text-texto-suave">entre <Saldo centavos={m.saldoMinimoCentavos} /> e <Saldo centavos={m.saldoMaximoCentavos} /></span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="ajuda mt-3">
        Lançado: o que já está no sistema e ainda não foi pago (atrasados contam neste mês), mais as faturas de cartão em aberto. Despesas sem valor não entram.
        Transferência entre caixas da mesma empresa não conta; entre PJ e PF, conta.
      </p>
    </>
  );
}
