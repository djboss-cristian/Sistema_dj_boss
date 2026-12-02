import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { faturasDoCartao, FORMAS_PAGAMENTO, hojeEmSaoPaulo, listarCaixas, listarCartoes, listarContas, NOMES_FORMA } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR, mesPorExtenso } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { pagarFaturaAcao } from '../acoes';
import { Valor } from '../componentes';

export const metadata: Metadata = { title: 'Cartões e faturas' };

export default async function PaginaCartoes() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const hoje = hojeEmSaoPaulo();
  const [cartoes, caixas, contas] = await Promise.all([
    listarCartoes(db(), acesso),
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
  ]);
  const faturas = await Promise.all(cartoes.map((c) => faturasDoCartao(db(), acesso, c.id)));
  const formas = FORMAS_PAGAMENTO.filter((f) => f !== 'cartao_credito').map((f) => ({ valor: f, texto: NOMES_FORMA[f] }));

  return (
    <>
      <CabecalhoPagina
        titulo="Cartões e faturas"
        ajuda="Cada compra já conta como despesa no mês em que foi feita. A fatura só tira o dinheiro do caixa quando é paga, e nunca vira despesa."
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
