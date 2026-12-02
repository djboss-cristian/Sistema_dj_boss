import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { alertasDeOrcamento, custoMensal, hojeEmSaoPaulo, resumoDoPainel, saldosPorCaixa } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { diaMes, mesDaUrl } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { SeletorMes, Valor } from './componentes';

export const metadata: Metadata = { title: 'Financeiro' };

export default async function VisaoGeral({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const hoje = hojeEmSaoPaulo();
  const mes = mesDaUrl((await searchParams).mes, hoje);
  const [saldos, custo, painel, orcamentos] = await Promise.all([
    saldosPorCaixa(db(), acesso),
    custoMensal(db(), acesso, mes),
    resumoDoPainel(db(), acesso, hoje),
    alertasDeOrcamento(db(), acesso, mes),
  ]);
  const aPagar = [...painel.pagarAtrasadas, ...painel.pagarProximas];

  return (
    <>
      <CabecalhoPagina
        titulo="Financeiro"
        ajuda="Saldo de cada caixa, custo do mês e o que vence nos próximos 7 dias."
        acao={
          tem(acesso, 'financeiro', 'editar') && (
            <Link href="/financeiro/novo" className="botao-principal w-full sm:w-auto">
              Novo lançamento
            </Link>
          )
        }
      />

      <section aria-labelledby="saldos" className="mb-8">
        <h2 id="saldos" className="sr-only">
          Saldo dos caixas
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {saldos.map((s) => (
            <Link key={s.caixaId} href={`/financeiro/fluxo?caixa=${s.caixaId}`} className="painel block hover:border-couro">
              <p className="text-sm font-semibold text-texto-suave">{s.nome}</p>
              <p className={`mt-1 text-2xl font-bold ${s.saldoCentavos < 0 ? 'text-vermelho' : ''}`}>
                <Valor centavos={s.saldoCentavos} />
              </p>
              <p className="ajuda mt-1">Saldo realizado: só o que já foi pago ou recebido.</p>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="painel" aria-labelledby="custo">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="custo" className="text-xl font-bold">
              Custo do mês
            </h2>
            <SeletorMes mes={mes} caminho="/financeiro" />
          </div>
          <p className="mt-3 text-3xl font-bold">
            <Valor centavos={custo.totalCentavos} />
          </p>
          <p className="ajuda">Todas as despesas do mês, inclusive as compras no cartão. Pagamento de fatura não entra.</p>
          {custo.pendentesDeValor > 0 && (
            <p className="mt-2 text-sm font-semibold text-amarelo">
              {custo.pendentesDeValor === 1
                ? '1 despesa ainda sem valor não está somada.'
                : `${custo.pendentesDeValor} despesas ainda sem valor não estão somadas.`}{' '}
              <Link href={`/financeiro/lancamentos?mes=${mes.slice(0, 7)}&status=pendente_valor`} className="underline">
                Ver quais
              </Link>
            </p>
          )}
          {custo.porCategoria.length > 0 ? (
            <ul className="mt-4 divide-y divide-borda">
              {custo.porCategoria.map((c) => {
                const limite = orcamentos.find((o) => o.categoriaId === c.categoriaId);
                return (
                  <li key={c.categoriaId} className="flex items-baseline justify-between gap-3 py-2">
                    <span>
                      {c.nome}
                      {c.pendentes > 0 && <span className="ml-2 text-xs font-semibold text-amarelo">{c.pendentes} sem valor</span>}
                      {limite && (
                        <span className={`ml-2 text-xs font-semibold ${limite.atingido ? 'text-vermelho' : 'text-texto-suave'}`}>
                          {limite.percentual}% do orçamento
                        </span>
                      )}
                    </span>
                    <Valor centavos={c.totalCentavos} className="font-semibold" />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-4 text-texto-suave">Nenhuma despesa neste mês.</p>
          )}
        </section>

        <section className="painel" aria-labelledby="vencendo">
          <h2 id="vencendo" className="text-xl font-bold">
            Atrasadas e vencendo em 7 dias
          </h2>
          {aPagar.length ? (
            <ul className="mt-3 divide-y divide-borda">
              {aPagar.map((i) => (
                <li key={i.id} className="flex items-baseline justify-between gap-3 py-2">
                  <Link
                    href={i.tipo === 'fatura' ? '/financeiro/cartoes' : `/financeiro/lancamentos/${i.id}`}
                    className="min-w-0 hover:underline"
                  >
                    <span className={`mr-2 text-sm font-semibold ${i.vencimento < hoje ? 'text-vermelho' : 'text-texto-suave'}`}>
                      {i.vencimento < hoje ? `Atrasada · ${diaMes(i.vencimento)}` : diaMes(i.vencimento)}
                    </span>
                    {i.descricao}
                  </Link>
                  <Valor centavos={i.valorCentavos} className="font-semibold" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-texto-suave">Nada vencido nem vencendo nos próximos 7 dias.</p>
          )}
          {painel.receberAtrasadas.length > 0 && (
            <p className="mt-4 text-sm font-semibold text-vermelho">
              {painel.receberAtrasadas.length === 1 ? '1 recebimento atrasado.' : `${painel.receberAtrasadas.length} recebimentos atrasados.`}{' '}
              <Link href="/financeiro/lancamentos?mes=todos&tipo=receita&status=atrasado" className="underline">
                Ver
              </Link>
            </p>
          )}
        </section>
      </div>
    </>
  );
}
