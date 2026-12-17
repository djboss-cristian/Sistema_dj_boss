import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { alertasDeRepasse, creditoParaQuarta, listarRepasses, parcelasParaQuarta, quartasDeRepasse } from '@djboss/eventos';
import { formatarReais, hojeEmSaoPaulo, listarCaixas, listarContas } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR, valorParaCampo } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';
import { cancelarRepasseAcao, registrarRepasseAcao } from './acoes';

export const metadata: Metadata = { title: 'Recebimentos de quarta' };

export default async function PaginaRecebimentos() {
  const acesso = await exigirModulo('financeiro');
  if ((await escopoAtual()) === 'pf') {
    return (
      <>
        <CabecalhoPagina
          titulo="Recebimentos · PF"
          ajuda="Os recebimentos de quarta são dos shows e entram no caixa da empresa (PJ)."
        />
        <div className="painel max-w-prose">
          <p>O caixa pessoal (PF) não recebe cachê de show. Troque para “Empresa (PJ)” no topo para ver e registrar os recebimentos.</p>
          <p className="ajuda mt-2">
            Dinheiro que vai da empresa para você (pró-labore, retirada) é uma transferência ou uma receita do PF em{' '}
            <Link href="/financeiro/novo?tipo=receita" className="underline">
              Novo lançamento
            </Link>
            .
          </p>
        </div>
      </>
    );
  }
  const hoje = hojeEmSaoPaulo();
  const editar = tem(acesso, 'financeiro', 'editar');
  const [quartas, historico, alertas, caixas, contas] = await Promise.all([
    quartasDeRepasse(db(), acesso),
    listarRepasses(db(), acesso),
    alertasDeRepasse(db(), acesso, hoje),
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
  ]);
  // Crédito do banco que parece ser o depósito de cada quarta (valor até 10% do esperado, data próxima).
  // As parcelas do CRM vencidas perto da quarta também entram como candidatas.
  const parcelas = await Promise.all(quartas.map((q) => parcelasParaQuarta(db(), acesso, q.quarta)));
  const creditos = await Promise.all(
    quartas.map((q, i) =>
      creditoParaQuarta(db(), acesso, q.quarta, [{ valorCentavos: q.esperadoCentavos }, ...parcelas[i]!.map((p) => ({ valorCentavos: p.valorCentavos }))]),
    ),
  );
  const pj = caixas.find((c) => c.tipo === 'operacional_pj');
  const contasPj = contas.filter((c) => c.caixaId === pj?.id);
  const diferencas = alertas.filter((a) => a.tipo === 'diferenca');

  return (
    <>
      <CabecalhoPagina
        titulo="Recebimentos de quarta · PJ"
        ajuda="A agência deposita na quarta seguinte ao show o cachê menos a comissão de 20%. Confira cada quarta e registre o que entrou."
      />

      {diferencas.length > 0 && (
        <div role="alert" className="mb-4 rounded-2xl border-2 border-vermelho/60 bg-vermelho/10 p-4">
          <p className="font-semibold text-vermelho">Recebimento com diferença</p>
          <ul className="mt-1 text-sm">
            {diferencas.map((a) => (
              <li key={a.repasseId}>
                Quarta {dataBR(a.quarta)}: {formatarReais(Math.abs(a.diferencaCentavos))} {a.diferencaCentavos > 0 ? 'a mais' : 'a menos'} que o esperado.
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-texto-suave">O sistema não cria ajuste sozinho: lance a diferença no financeiro, se for o caso.</p>
        </div>
      )}

      <h2 className="mb-3 text-xl font-bold">A receber</h2>
      {quartas.length === 0 ? (
        <p className="painel mb-6 text-texto-suave">Nenhum cachê esperando recebimento.</p>
      ) : (
        <div className="mb-8 grid gap-4">
          {quartas.map((q, i) => {
            const atrasada = q.quarta < hoje;
            const credito = creditos[i];
            const diferenca = credito ? credito.valorCentavos - credito.esperadoCentavos : 0;
            return (
              <section key={q.quarta} className={`painel ${atrasada ? 'border-2 border-vermelho/60' : ''}`} aria-label={`Quarta ${dataBR(q.quarta)}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold">
                    Quarta {dataBR(q.quarta)}
                    {atrasada && <span className="ml-2 text-sm font-semibold text-vermelho">Passou sem recebimento registrado</span>}
                    {q.quarta === hoje && <span className="ml-2 text-sm font-semibold text-texto-suave">Hoje</span>}
                  </h3>
                  <p className="font-semibold">
                    Esperado: <Valor centavos={q.esperadoCentavos} />
                  </p>
                </div>
                {credito && (
                  <div className="mt-3 rounded-xl border-2 border-pasto/50 bg-pasto/10 p-3">
                    <p className="font-semibold">O banco mostra um crédito que parece ser este depósito</p>
                    <p className="mt-1 text-sm">
                      {dataBR(credito.data)} · {credito.descricao} · <span className="font-semibold">{formatarReais(credito.valorCentavos)}</span>
                    </p>
                    <p className="mt-1 text-sm text-texto-suave">
                      Bate com {formatarReais(credito.esperadoCentavos)}
                      {credito.esperadoCentavos !== q.esperadoCentavos && ' (parcela do CRM, não o total dos shows desta quarta)'}.
                    </p>
                    {diferenca !== 0 && (
                      <p className="mt-1 text-sm font-semibold text-vermelho">
                        {formatarReais(Math.abs(diferenca))} {diferenca > 0 ? 'a mais' : 'a menos'} que o esperado
                      </p>
                    )}
                    {editar && (
                      <Formulario
                        acao={registrarRepasseAcao}
                        rotulo="Confirmar: é este o recebimento"
                        limparAoSalvar={false}
                        className="mt-2"
                      >
                        <input type="hidden" name="quarta" value={q.quarta} />
                        <input type="hidden" name="transacaoId" value={credito.transacaoId} />
                        <input type="hidden" name="valor" value={valorParaCampo(credito.valorCentavos)} />
                        <input type="hidden" name="dataRecebimento" value={credito.data} />
                        {q.shows.map((s) => (
                          <input key={s.eventoId} type="hidden" name="eventoIds" value={s.eventoId} />
                        ))}
                      </Formulario>
                    )}
                    <p className="mt-1 text-xs text-texto-suave">Confirmando, todos os shows desta quarta entram e o crédito fica ligado ao recebimento. Se não for, registre abaixo.</p>
                  </div>
                )}
                {editar ? (
                  <Formulario acao={registrarRepasseAcao} rotulo="Registrar recebimento" limparAoSalvar={false} className="mt-3 grid gap-4">
                    <input type="hidden" name="quarta" value={q.quarta} />
                    <fieldset>
                      <legend className="rotulo">Shows deste recebimento</legend>
                      <ul className="grid gap-1">
                        {q.shows.map((s) => (
                          <li key={s.eventoId}>
                            <label className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 hover:bg-superficie-2">
                              <input type="checkbox" name="eventoIds" value={s.eventoId} defaultChecked aria-label={s.rotulo} className="size-5 accent-couro" />
                              <span className="flex-1 font-semibold">{s.rotulo}</span>
                              <span className="text-sm text-texto-suave">
                                {formatarReais(s.cacheCentavos)}
                                {s.ajudaCentavos > 0 && ` (com ${formatarReais(s.ajudaCentavos)} de ajuda)`} − {formatarReais(s.comissaoCentavos)} ={' '}
                                <span className="font-semibold text-texto">{formatarReais(s.esperadoCentavos)}</span>
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </fieldset>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Campo rotulo="Valor recebido (R$)" nome="valor" inputMode="decimal" required defaultValue={valorParaCampo(q.esperadoCentavos)} />
                      <Campo rotulo="Data que entrou" nome="dataRecebimento" type="date" required defaultValue={q.quarta <= hoje ? q.quarta : hoje} />
                      <Escolha
                        rotulo="Conta"
                        nome="contaId"
                        defaultValue={contasPj[0]?.id ?? ''}
                        opcoes={[{ valor: '', texto: 'Não informar' }, ...contasPj.map((c) => ({ valor: c.id, texto: c.apelido }))]}
                      />
                    </div>
                    <Campo rotulo="Observações" nome="observacoes" />
                  </Formulario>
                ) : (
                  <ul className="mt-2 divide-y divide-borda">
                    {q.shows.map((s) => (
                      <li key={s.eventoId} className="flex justify-between gap-3 py-2">
                        <Link href={`/eventos/${s.eventoId}`} className="font-semibold hover:underline">{s.rotulo}</Link>
                        <Valor centavos={s.esperadoCentavos} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      <h2 className="mb-3 text-xl font-bold">Registrados</h2>
      {historico.length === 0 ? (
        <p className="painel text-texto-suave">Nenhum recebimento registrado ainda.</p>
      ) : (
        <ul className="grid gap-3">
          {historico.map((r) => (
            <li key={r.id} className={`painel ${r.cancelado ? 'opacity-70' : ''}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className={`font-bold ${r.cancelado ? 'line-through' : ''}`}>
                  Quarta {dataBR(r.quarta)} · recebido em {dataBR(r.dataRecebimento)}
                </p>
                <p className="font-semibold">
                  <Valor centavos={r.valorRecebidoCentavos} />
                </p>
              </div>
              <p className="text-sm text-texto-suave">
                Esperado {formatarReais(r.valorEsperadoCentavos)}
                {r.diferencaCentavos !== 0 && (
                  <span className="ml-2 font-semibold text-vermelho">
                    Diferença: {r.diferencaCentavos > 0 ? '+' : '−'} {formatarReais(Math.abs(r.diferencaCentavos))}
                  </span>
                )}
              </p>
              {r.shows.length > 0 && <p className="mt-1 text-sm">{r.shows.join(' · ')}</p>}
              {r.cancelado ? (
                <p className="mt-1 text-sm text-cinza">Cancelado: {r.motivoCancelamento}</p>
              ) : (
                editar && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-semibold text-vermelho">Cancelar este recebimento</summary>
                    <p className="ajuda mt-1">Os cachês e comissões voltam a previstos. Nada é apagado.</p>
                    <Formulario acao={cancelarRepasseAcao} rotulo="Cancelar recebimento" variante="perigo" limparAoSalvar={false} className="mt-2 grid gap-3">
                      <input type="hidden" name="id" value={r.id} />
                      <Campo rotulo="Motivo" nome="motivo" required placeholder="Ex.: valor lançado errado" />
                    </Formulario>
                  </details>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
