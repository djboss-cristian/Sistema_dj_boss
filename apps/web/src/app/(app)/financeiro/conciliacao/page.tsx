import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { conciliacao, duvidas, hojeEmSaoPaulo, juntadosRecentes, periodoDaUrl } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { conciliarAcao, desfazerJuncaoAcao, juntarAcao, naoEhNenhumDestesAcao } from '../bancos/acoes';
import { FiltroPeriodo, nomeDoPeriodo, Valor } from '../componentes';

export const metadata: Metadata = { title: 'Conciliação' };

/** Botão com rótulo longo (descrição do lançamento): quebra linha no celular em vez de alargar a página. */
const QUEBRA_LINHA = 'h-auto whitespace-normal break-words rounded-2xl py-2 text-left';

export default async function PaginaConciliacao({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const periodo = periodoDaUrl(await searchParams, hoje);
  // O período vem em meses (primeiro dia de cada mês); a conciliação compara datas, então "até" vira o último dia do mês.
  const ultimoDia = (mes: string) => {
    const [a, m] = mes.split('-').map(Number);
    return new Date(Date.UTC(a!, m!, 0)).toISOString().slice(0, 10);
  };
  const de = periodo.de ?? '2000-01-01';
  const ate = periodo.ate ? ultimoDia(periodo.ate) : '2999-12-31';
  const c = await conciliacao(db(), acesso, { escopo, de, ate });
  const listaDuvidas = await duvidas(db(), acesso, { escopo, de, ate });
  const desde = new Date(Date.parse(`${hoje}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
  const juntados = await juntadosRecentes(db(), acesso, { escopo, desde });
  const tudoCerto = !c.movimentosSemLancamento.length && !c.lancamentosSemMovimento.length && !c.recebimentosSemMovimento.length;

  return (
    <>
      <CabecalhoPagina
        titulo={`Conciliação · ${escopo.toUpperCase()}`}
        ajuda={`Confere o extrato do caixa ${escopo === 'pj' ? 'da empresa (PJ)' : 'pessoal (PF)'} com o que está lançado. Pagamentos em dinheiro e compras no cartão não passam pela conta e ficam de fora.`}
      />
      <FiltroPeriodo caminho="/financeiro/conciliacao" periodo={periodo} hoje={hoje} />

      {tudoCerto && (
        <p role="status" className="painel max-w-3xl font-semibold text-pasto">
          Tudo conferido em {nomeDoPeriodo(periodo).toLowerCase()}: o banco e os lançamentos batem.
        </p>
      )}

      <div className="grid max-w-3xl gap-6">
        {listaDuvidas.length > 0 && (
          <section className="painel min-w-0" aria-labelledby="duv-titulo">
            <h2 id="duv-titulo" className="text-xl font-bold">
              Dúvidas ({listaDuvidas.length})
            </h2>
            <p className="mt-1 text-sm text-texto-suave">
              Movimentos com mais de um lançamento possível, ou com valor um pouco diferente. Escolha o certo ou diga que nenhum é.
            </p>
            <ul className="mt-2 divide-y divide-borda">
              {listaDuvidas.map((d) => (
                <li key={d.transacaoId} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0">
                      <span className="mr-2 text-sm text-texto-suave">{dataBR(d.data)}</span>
                      <span className="font-semibold">{d.descricao}</span>
                    </p>
                    <Valor centavos={Math.abs(d.valorCentavos)} className={`shrink-0 font-semibold ${d.valorCentavos > 0 ? 'text-verde' : ''}`} />
                  </div>
                  <ul className="mt-2 grid gap-2">
                    {d.candidatos.map((k) => (
                      <li key={k.lancamentoIds.join('-')} className="rounded-lg border border-borda p-2">
                        <p className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0">
                            <span className="mr-2 text-texto-suave">{dataBR(k.data)}</span>
                            {k.descricao}
                            {k.lancamentoIds.length > 1 && <span className="text-texto-suave"> ({k.lancamentoIds.length} lançamentos do mesmo cupom)</span>}
                          </span>
                          <Valor centavos={k.valorCentavos} className="shrink-0 font-semibold" />
                        </p>
                        {podeEditar && (
                          <Formulario acao={juntarAcao} rotulo="Juntar com este" variante="secundario" className="mt-1 text-sm">
                            <input type="hidden" name="id" value={d.transacaoId} />
                            {k.lancamentoIds.map((id) => (
                              <input key={id} type="hidden" name="lancamentoId" value={id} />
                            ))}
                          </Formulario>
                        )}
                      </li>
                    ))}
                  </ul>
                  {podeEditar && (
                    <Formulario acao={naoEhNenhumDestesAcao} rotulo="Não é nenhum destes" variante="secundario" className="mt-2 text-sm">
                      <input type="hidden" name="id" value={d.transacaoId} />
                    </Formulario>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {juntados.length > 0 && (
          <section className="painel min-w-0" aria-labelledby="jun-titulo">
            <h2 id="jun-titulo" className="text-xl font-bold">
              Junções recentes ({juntados.length})
            </h2>
            <p className="mt-1 text-sm text-texto-suave">Junções dos últimos 30 dias. Se alguma estiver errada, desfaça.</p>
            <ul className="mt-2 divide-y divide-borda">
              {juntados.map((j) => (
                <li key={j.juncaoId} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0">
                      <span className="mr-2 text-sm text-texto-suave">{dataBR(hojeEmSaoPaulo(new Date(j.criadoEm)))}</span>
                      <span className="font-semibold">{j.descricao}</span>
                    </p>
                    <Valor centavos={j.valorCentavos} className="shrink-0 font-semibold" />
                  </div>
                  {podeEditar && (
                    <Formulario acao={desfazerJuncaoAcao} rotulo="Desfazer junção" variante="secundario" className="mt-2 text-sm">
                      <input type="hidden" name="id" value={j.juncaoId} />
                    </Formulario>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {c.movimentosSemLancamento.length > 0 && (
          <section className="painel min-w-0" aria-labelledby="mov-titulo">
            <h2 id="mov-titulo" className="text-xl font-bold">
              No banco, sem lançamento ({c.movimentosSemLancamento.length})
            </h2>
            <p className="mt-1 text-sm text-texto-suave">
              Quando há um lançamento parecido (mesmo valor, data próxima), basta confirmar. Para lançar ou ignorar, use{' '}
              <Link href="/financeiro/bancos" className="font-semibold underline">
                Bancos
              </Link>
              .
            </p>
            <ul className="mt-2 divide-y divide-borda">
              {c.movimentosSemLancamento.map((t) => (
                <li key={t.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0">
                      <span className="mr-2 text-sm text-texto-suave">{dataBR(t.data)}</span>
                      <span className="font-semibold">{t.descricao}</span>
                    </p>
                    <Valor centavos={Math.abs(t.valorCentavos)} className={`shrink-0 font-semibold ${t.valorCentavos > 0 ? 'text-verde' : ''}`} />
                  </div>
                  {t.sugestao && podeEditar && (
                    <Formulario
                      acao={conciliarAcao}
                      rotulo={`É o lançamento "${t.sugestao.descricao}" (${dataBR(t.sugestao.vencimento)})`}
                      variante="secundario"
                      className="mt-2 min-w-0 text-sm"
                      classeBotao={QUEBRA_LINHA}
                    >
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="lancamentoId" value={t.sugestao.id} />
                    </Formulario>
                  )}
                  {!t.sugestao && (
                    <p className="mt-1 text-sm text-texto-suave">
                      Nenhum lançamento parecido.
                      {t.valorCentavos > 0 && escopo === 'pj' && (
                        <>
                          {' '}Se for depósito da agência, confirme em{' '}
                          <Link href="/financeiro/recebimentos" className="font-semibold underline">
                            Recebimentos
                          </Link>
                          .
                        </>
                      )}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {c.lancamentosSemMovimento.length > 0 && (
          <section className="painel min-w-0" aria-labelledby="lanc-titulo">
            <h2 id="lanc-titulo" className="text-xl font-bold">
              Pagos, sem movimento no banco ({c.lancamentosSemMovimento.length})
            </h2>
            <p className="mt-1 text-sm text-texto-suave">
              Marcados como pagos, mas o extrato ainda não mostrou. Pode ser que o banco não tenha sido buscado, que a data esteja errada ou que
              o pagamento não tenha saído.
            </p>
            <ul className="mt-2 divide-y divide-borda">
              {c.lancamentosSemMovimento.map((l) => (
                <li key={l.id} className="flex items-baseline justify-between gap-3 py-3">
                  <p className="min-w-0">
                    <span className="mr-2 text-sm text-texto-suave">{dataBR(l.dataPagamento)}</span>
                    <Link href={`/financeiro/lancamentos/${l.id}`} className="font-semibold underline">
                      {l.descricao}
                    </Link>
                  </p>
                  <Valor centavos={l.valorCentavos} className={`shrink-0 font-semibold ${l.tipo === 'receita' ? 'text-verde' : ''}`} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {c.recebimentosSemMovimento.length > 0 && (
          <section className="painel min-w-0" aria-labelledby="rec-titulo">
            <h2 id="rec-titulo" className="text-xl font-bold">
              Recebimentos de quarta sem crédito ligado ({c.recebimentosSemMovimento.length})
            </h2>
            <p className="mt-1 text-sm text-texto-suave">Registrados à mão, sem o crédito do banco. Confira em Recebimentos.</p>
            <ul className="mt-2 divide-y divide-borda">
              {c.recebimentosSemMovimento.map((r) => (
                <li key={r.id} className="flex items-baseline justify-between gap-3 py-3">
                  <p className="min-w-0">
                    <span className="mr-2 text-sm text-texto-suave">{dataBR(r.dataRecebimento)}</span>
                    <Link href="/financeiro/recebimentos" className="font-semibold underline">
                      Quarta {dataBR(r.quarta)}
                    </Link>
                  </p>
                  <Valor centavos={r.valorRecebidoCentavos} className="shrink-0 font-semibold text-verde" />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
