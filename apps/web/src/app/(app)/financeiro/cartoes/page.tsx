import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import {
  faturasDoCartao,
  FORMAS_PAGAMENTO,
  hojeEmSaoPaulo,
  listarCaixas,
  listarCartoes,
  listarContas,
  listarLancamentos,
  NOMES_FORMA,
  resumoFaturaAberta,
  tiposDoEscopo,
} from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR, mesPorExtenso } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { pagarFaturaAcao } from '../acoes';
import { Valor } from '../componentes';

export const metadata: Metadata = { title: 'Cartões e faturas' };

export default async function PaginaCartoes() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const [todosCartoes, caixas, contas] = await Promise.all([
    listarCartoes(db(), acesso),
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
  ]);
  const doEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const cartoes = todosCartoes.filter((c) => doEscopo.has(c.caixaId));
  const [faturas, resumos, despesas] = await Promise.all([
    Promise.all(cartoes.map((c) => faturasDoCartao(db(), acesso, c.id))),
    Promise.all(cartoes.map((c) => resumoFaturaAberta(db(), acesso, c.id, hoje))),
    cartoes.length ? listarLancamentos(db(), acesso, { escopo, tipo: 'despesa' }) : Promise.resolve([]),
  ]);
  // Compras agrupadas dentro de cada fatura (a fatura em si nunca é despesa).
  const comprasDa = new Map<string, typeof despesas>();
  for (const l of despesas) {
    if (!l.faturaId) continue;
    comprasDa.set(l.faturaId, [...(comprasDa.get(l.faturaId) ?? []), l]);
  }
  const formas = FORMAS_PAGAMENTO.filter((f) => f !== 'cartao_credito').map((f) => ({ valor: f, texto: NOMES_FORMA[f] }));

  return (
    <>
      <CabecalhoPagina
        titulo={`Cartões e faturas · ${escopo.toUpperCase()}`}
        ajuda="Cada compra já conta como despesa no mês em que foi feita e aparece dentro da fatura do cartão, pelo fechamento e vencimento combinados. A fatura só tira o dinheiro do caixa quando é paga, e nunca vira despesa."
      />

      {cartoes.length === 0 && (
        <p className="painel">
          Nenhum cartão cadastrado.{' '}
          <Link href="/financeiro/cadastros" className="font-semibold underline">
            Cadastrar cartão
          </Link>
        </p>
      )}

      <div className="grid gap-6">
        {cartoes.map((c, i) => {
          const lista = faturas[i]!;
          const r = resumos[i]!;
          const pct = r.usadoPct ?? 0;
          const corBarra = r.alerta ? (pct >= 100 ? 'bg-vermelho' : 'bg-amarelo') : 'bg-verde';
          const caixa = caixas.find((x) => x.id === c.caixaId);
          const contasDoCaixa = contas.filter((x) => x.caixaId === c.caixaId);
          return (
            <section key={c.id} className="painel" aria-labelledby={`cartao-${c.id}`}>
              <h2 id={`cartao-${c.id}`} className="text-xl font-bold">
                {c.apelido}
              </h2>
              <p className="text-sm text-texto-suave">
                {c.bandeira} · final {c.ultimosDigitos} · {caixa?.nome} · fecha dia {c.diaFechamento}, vence dia {c.diaVencimento}
              </p>

              <div className="mt-3 rounded-lg border border-borda p-3">
                <p className="text-sm font-semibold text-texto-suave">Fatura aberta agora</p>
                <p className="text-2xl font-bold">
                  <Valor centavos={r.totalCentavos} />
                </p>
                <p className="text-sm text-texto-suave">
                  Shows: <Valor centavos={r.deShowsCentavos} /> · Geral: <Valor centavos={r.geralCentavos} />
                </p>
                {r.limiteCentavos != null ? (
                  <>
                    <div
                      className="mt-2 h-2 overflow-hidden rounded-full bg-superficie-2"
                      role="progressbar"
                      aria-valuenow={Math.min(100, pct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${pct}% do limite de ${c.apelido}`}
                    >
                      <div className={`h-full ${corBarra}`} style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                    <p className={`mt-1 text-sm ${r.alerta ? 'font-semibold text-vermelho' : 'text-texto-suave'}`}>
                      {r.alerta ? `Atenção: ${pct}% do limite usado. ` : `${pct}% do limite usado. `}
                      <Valor centavos={r.usadoCentavos} /> de <Valor centavos={r.limiteCentavos} /> (com parcelas futuras).
                    </p>
                  </>
                ) : (
                  <p className="ajuda mt-1">
                    Sem limite definido.{' '}
                    <Link href="/financeiro/cadastros" className="underline">
                      Definir limite
                    </Link>
                  </p>
                )}
              </div>

              {lista.length === 0 ? (
                <p className="mt-3 text-texto-suave">Nenhuma compra lançada neste cartão.</p>
              ) : (
                <ul className="mt-3 divide-y divide-borda">
                  {lista.map((f) => {
                    const atrasada = !f.paga && f.vencimento < hoje;
                    return (
                      <li key={f.id} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-start">
                        <div>
                          <p className="font-semibold">
                            Fatura de {mesPorExtenso(f.mesReferencia).toLowerCase()}{' '}
                            <span className={`ml-1 text-sm ${f.paga ? 'text-verde' : atrasada ? 'text-vermelho' : 'text-texto-suave'}`}>
                              {f.paga ? `paga em ${dataBR(f.dataPagamento)}` : atrasada ? 'atrasada' : 'em aberto'}
                            </span>
                          </p>
                          <p className="text-sm text-texto-suave">
                            Fecha {dataBR(f.fechamento)} · vence {dataBR(f.vencimento)} ·{' '}
                            <Link
                              href={`/financeiro/lancamentos?mes=todos&fatura=${f.id}`}
                              className="underline"
                            >
                              {f.quantidadeCompras === 1 ? '1 compra' : `${f.quantidadeCompras} compras`}
                            </Link>
                            {f.pagamentoId && (
                              <>
                                {' · '}
                                <Link href={`/financeiro/lancamentos/${f.pagamentoId}`} className="underline">
                                  ver pagamento
                                </Link>
                              </>
                            )}
                          </p>
                          {(comprasDa.get(f.id)?.length ?? 0) > 0 && (
                            <details className="mt-2">
                              <summary className="cursor-pointer text-sm font-semibold underline">Ver as compras desta fatura</summary>
                              <ul className="mt-2 divide-y divide-borda rounded-lg border border-borda">
                                {comprasDa.get(f.id)!.map((l) => (
                                  <li key={l.id}>
                                    <Link
                                      href={`/financeiro/lancamentos/${l.id}`}
                                      className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm hover:bg-superficie-2"
                                    >
                                      <span className="min-w-0">
                                        <span className="mr-2 text-texto-suave">{dataBR(l.dataCompra)}</span>
                                        <span className={l.status === 'cancelado' ? 'text-cinza line-through' : ''}>{l.descricao}</span>
                                        {l.parcelaTotal && (
                                          <span className="ml-1 text-texto-suave">
                                            ({l.parcelaNumero}/{l.parcelaTotal})
                                          </span>
                                        )}
                                        <span className="block text-xs text-texto-suave">{l.categoriaNome}</span>
                                      </span>
                                      <Valor centavos={l.valorCentavos} className="font-semibold" />
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                        <div className="sm:text-right">
                          <p className="text-lg font-bold">
                            <Valor centavos={f.totalCentavos} />
                          </p>
                          {podeEditar && !f.paga && f.totalCentavos > 0 && (
                            <details className="mt-1 text-left">
                              <summary className="cursor-pointer text-sm font-semibold underline">Pagar fatura</summary>
                              <Formulario acao={pagarFaturaAcao} rotulo="Confirmar pagamento" className="mt-3 grid gap-3 sm:w-72">
                                <input type="hidden" name="faturaId" value={f.id} />
                                <Campo rotulo="Data do pagamento" nome="dataPagamento" type="date" defaultValue={hoje} required />
                                <Escolha rotulo="Forma" nome="formaPagamento" opcoes={formas} defaultValue="boleto" />
                                <Escolha
                                  rotulo="Conta"
                                  nome="contaId"
                                  opcoes={[{ valor: '', texto: 'Não informar' }, ...contasDoCaixa.map((x) => ({ valor: x.id, texto: x.apelido }))]}
                                />
                                <p className="ajuda">Paga o total da fatura. Uma fatura só pode ter um pagamento.</p>
                              </Formulario>
                            </details>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
