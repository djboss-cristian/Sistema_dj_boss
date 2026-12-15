import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { tem } from '@djboss/core';
import { formatarReais, hojeEmSaoPaulo, listarCategorias, NOMES_AJUSTE, NOMES_FORMA, obterLancamento, TIPOS_AJUSTE } from '@djboss/financeiro';
import { BotaoApagar } from '@/components/apagar';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR, mesPorExtenso, valorParaCampo } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { cancelarAcao, criarEstornoAcao, duplicarAcao, editarAcao, editarDatasAcao, informarValorAcao, marcarComoPagoAcao } from '../../acoes';
import { pagarComJurosAcao, registrarAjusteAcao } from '../../acoes-ajustes';
import { NOMES_TIPO, NOMES_TIPO_DESPESA, SeloStatus, Valor } from '../../componentes';
import { EnviarComprovante } from './enviar-comprovante';
import { OrigemVinculos } from './componentes/OrigemVinculos';
import { HistoricoLancamento } from './componentes/HistoricoLancamento';

export const metadata: Metadata = { title: 'Lançamento' };

export default async function PaginaLancamento({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ juros?: string; editar?: string }>;
}) {
  const acesso = await exigirModulo('financeiro');
  const { id } = await params;
  // Vindo do botão "Pagar com juros" da lista: já abre o formulário.
  const busca = await searchParams;
  const aberturaJuros = busca.juros === '1';
  // Vindo do botão "Duplicar": já abre a edição da cópia.
  const aberturaEdicao = busca.editar === '1';
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const hoje = hojeEmSaoPaulo();
  const l = await obterLancamento(db(), acesso, id, hoje).catch(() => notFound());
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const aberto = l.status !== 'cancelado';
  const noCartao = l.cartaoId != null;
  // Datas: compra no cartão, pagamento de fatura, recebido antes do controle e previsto de show seguem outras regras.
  const podeMudarDatas =
    (l.tipo === 'receita' || l.tipo === 'despesa') &&
    !noCartao &&
    !l.antesDoControle &&
    !(l.status === 'pago' && l.datasTravadas) &&
    (l.status === 'pago' || !l.origemEvento) &&
    l.status !== 'cancelado';
  const categorias = podeEditar && aberto && (l.tipo === 'receita' || l.tipo === 'despesa') ? await listarCategorias(db(), acesso) : [];
  const doTipo = categorias.filter((c) => c.tipo === l.tipo);

  const dados: [string, React.ReactNode][] = [
    ['Tipo', l.tipoDespesa ? `${NOMES_TIPO[l.tipo]} · ${NOMES_TIPO_DESPESA[l.tipoDespesa]}` : NOMES_TIPO[l.tipo]],
    ['Categoria', l.categoriaNome ? [l.categoriaNome, l.subcategoriaNome].filter(Boolean).join(' › ') : '—'],
    ['Caixa', l.tipo === 'transferencia' ? `${l.caixaNome} → ${l.caixaDestinoNome}` : l.caixaNome],
    ['Forma de pagamento', l.formaPagamento ? NOMES_FORMA[l.formaPagamento] : '—'],
    ['Competência', mesPorExtenso(l.competencia)],
    [noCartao ? 'Vencimento da fatura' : 'Vencimento', dataBR(l.vencimento)],
  ];
  if (noCartao) {
    dados.push(['Cartão', l.cartaoApelido], ['Data da compra', dataBR(l.dataCompra)]);
  }
  if (l.parcelaTotal) dados.push(['Parcela', `${l.parcelaNumero} de ${l.parcelaTotal}`]);
  if (l.dataPagamento) dados.push(['Pago em', dataBR(l.dataPagamento)]);
  if (l.etiquetas.length) dados.push(['Etiquetas', l.etiquetas.join(', ')]);
  if (l.observacoes) dados.push(['Observações', l.observacoes]);
  if (l.status === 'cancelado') dados.push(['Motivo do cancelamento', l.motivoCancelamento]);
  if (l.ajusteDeId && l.tipoAjuste) {
    dados.push([
      'Ajuste da parcela',
      <Link key="origem" href={`/financeiro/lancamentos/${l.ajusteDeId}`} className="underline">
        {NOMES_AJUSTE[l.tipoAjuste]} · ver parcela de origem
      </Link>,
    ]);
  }
  // Parcela comum de despesa (não cartão, não ajuste): pode receber juros, multa e desconto.
  const recebeAjuste = l.tipo === 'despesa' && !noCartao && !l.ajusteDeId && aberto;

  return (
    <>
      <p className="mb-2">
        <Link href={`/financeiro/lancamentos?mes=${l.competencia.slice(0, 7)}`} className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ Lançamentos de {mesPorExtenso(l.competencia).toLowerCase()}
        </Link>
      </p>
      <CabecalhoPagina titulo={l.descricao} ajuda="Cada alteração fica registrada no histórico, com quem fez e quando." />

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <section className="painel" aria-label="Dados do lançamento">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-3xl font-bold">
              <Valor centavos={l.valorCentavos} />
            </p>
            <SeloStatus status={l.statusExibido} />
          </div>
          {noCartao && aberto && (
            <p className="ajuda mt-2">
              Compra no cartão: conta como despesa agora, mas o dinheiro só sai do caixa quando a fatura for paga.
            </p>
          )}
          {l.tipo === 'pagamento_fatura' && (
            <p className="ajuda mt-2">Pagamento de fatura: tira o dinheiro do caixa, mas não é despesa (as compras já contaram).</p>
          )}
          <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {dados.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt className="text-sm text-texto-suave">{rotulo}</dt>
                <dd className="font-semibold">{valor}</dd>
              </div>
            ))}
          </dl>

          {l.ajustes.length > 0 && (
            <>
              <h2 className="mt-6 text-lg font-bold">Ajustes e juros</h2>
              <p className="ajuda mt-1">O valor da parcela não muda; os ajustes somam no total pago e aparecem à parte no DRE.</p>
              <ul className="mt-2 divide-y divide-borda">
                {l.ajustes.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3 py-2">
                    <Link href={`/financeiro/lancamentos/${a.id}`} className="underline">
                      {NOMES_AJUSTE[a.tipoAjuste!]} · {dataBR(a.dataPagamento)}
                    </Link>
                    <Valor centavos={a.valorCentavos} className="font-semibold" />
                  </li>
                ))}
                <li className="flex justify-between gap-3 py-2 font-bold">
                  <span>Total pago</span>
                  <Valor centavos={l.totalPagoCentavos} />
                </li>
              </ul>
            </>
          )}

          {l.divisao.length > 0 && (
            <>
              <h2 className="mt-6 text-lg font-bold">Divisão</h2>
              <ul className="mt-2 divide-y divide-borda">
                {l.divisao.map((d) => (
                  <li key={d.id} className="flex justify-between gap-3 py-2">
                    <span>{d.integrante}</span>
                    <span className="font-semibold">
                      {d.percentualBp != null ? `${(d.percentualBp / 100).toLocaleString('pt-BR')}%` : formatarReais(d.valorCentavos!)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h2 className="mt-6 text-lg font-bold">Comprovantes</h2>
          {l.anexos.length || (l.cupomId && l.cupomCaminho) ? (
            <ul className="mt-2 grid gap-1">
              {l.anexos.map((a) => (
                <li key={a.id}>
                  <a href={`/financeiro/comprovante/${a.id}`} target="_blank" rel="noopener" className="font-semibold underline">
                    {a.nomeArquivo}
                  </a>{' '}
                  {/* Foto de cupom anexada na confirmação não guarda o tamanho. */}
                  {a.tamanhoBytes > 0 && <span className="text-sm text-texto-suave">({Math.ceil(a.tamanhoBytes / 1024)} KB)</span>}
                </li>
              ))}
              {/* Cupom juntado a um lançamento que já existia: a foto fica no cupom, não vira anexo. */}
              {l.cupomId && l.cupomCaminho && (
                <li>
                  <a href={`/financeiro/cupons/${l.cupomId}/foto`} target="_blank" rel="noopener" className="font-semibold underline">
                    Foto do cupom
                  </a>
                </li>
              )}
            </ul>
          ) : (
            <p className="ajuda mt-1">Nenhum comprovante anexado.</p>
          )}
          {podeEditar && aberto && (
            <div className="mt-3">
              <EnviarComprovante lancamentoId={l.id} />
            </div>
          )}

          <OrigemVinculos l={l} />
          <HistoricoLancamento l={l} />
        </section>

        {podeEditar && aberto && (
          <aside className="grid content-start gap-4">
            {l.statusExibido === 'pendente_valor' && (
              <section className="painel border-amarelo/60">
                <h2 className="text-lg font-bold">Informar valor</h2>
                <p className="ajuda mb-3 mt-1">Enquanto não tiver valor, este lançamento não entra nos totais.</p>
                <Formulario acao={informarValorAcao} rotulo="Salvar valor" limparAoSalvar={false}>
                  <input type="hidden" name="id" value={l.id} />
                  <Campo rotulo="Valor (R$)" nome="valor" inputMode="decimal" placeholder="0,00" required />
                </Formulario>
              </section>
            )}

            {l.status === 'previsto' && !noCartao && l.tipo !== 'transferencia' && (
              <section className="painel">
                <h2 className="text-lg font-bold">{l.tipo === 'receita' ? 'Marcar como recebido' : 'Marcar como pago'}</h2>
                <Formulario acao={marcarComoPagoAcao} rotulo={l.tipo === 'receita' ? 'Confirmar recebimento' : 'Confirmar pagamento'} limparAoSalvar={false} className="mt-3 grid gap-4">
                  <input type="hidden" name="id" value={l.id} />
                  <Campo rotulo="Data" nome="dataPagamento" type="date" defaultValue={hoje} required />
                  <Campo
                    rotulo="Valor pago (R$)"
                    nome="valor"
                    inputMode="decimal"
                    defaultValue={valorParaCampo(l.valorCentavos)}
                    required={l.valorCentavos == null}
                    ajuda="Mude só se o valor final foi diferente do previsto."
                  />
                </Formulario>
              </section>
            )}

            {recebeAjuste && l.status === 'previsto' && l.valorCentavos != null && (
              <details id="pagar-com-juros" className="painel" open={aberturaJuros}>
                <summary className="cursor-pointer text-lg font-bold">Pagar com juros</summary>
                <p className="ajuda mt-2">
                  Paga a parcela pelo valor de {formatarReais(l.valorCentavos)} e lança juros, multa ou desconto à parte (aba Ajustes e juros).
                </p>
                <Formulario acao={pagarComJurosAcao} rotulo="Pagar com juros" limparAoSalvar={false} className="mt-3 grid gap-4">
                  <input type="hidden" name="id" value={l.id} />
                  <Campo rotulo="Data do pagamento" nome="dataPagamento" type="date" defaultValue={hoje} required />
                  <Campo rotulo="Juros (R$)" nome="juros" inputMode="decimal" placeholder="0,00" />
                  <Campo rotulo="Multa (R$)" nome="multa" inputMode="decimal" placeholder="0,00" />
                  <Campo rotulo="Desconto (R$)" nome="desconto" inputMode="decimal" placeholder="0,00" />
                </Formulario>
              </details>
            )}

            {recebeAjuste && l.status === 'pago' && (
              <details id="pagar-com-juros" className="painel" open={aberturaJuros}>
                <summary className="cursor-pointer text-lg font-bold">Lançar juros, multa ou desconto</summary>
                <p className="ajuda mt-2">Se já houver um ajuste do mesmo tipo nesta parcela, ele é atualizado (não duplica).</p>
                <Formulario acao={registrarAjusteAcao} rotulo="Salvar ajuste" limparAoSalvar={false} className="mt-3 grid gap-4">
                  <input type="hidden" name="id" value={l.id} />
                  <Escolha rotulo="Tipo" nome="tipo" opcoes={TIPOS_AJUSTE.map((t) => ({ valor: t, texto: NOMES_AJUSTE[t] }))} />
                  <Campo rotulo="Valor (R$)" nome="valor" inputMode="decimal" placeholder="0,00" required />
                  <Campo rotulo="Data" nome="data" type="date" defaultValue={l.dataPagamento ?? hoje} required />
                </Formulario>
              </details>
            )}

            {podeMudarDatas && (
              <details className="painel">
                <summary className="cursor-pointer text-lg font-bold">Corrigir datas</summary>
                <p className="ajuda mt-2">
                  {l.status === 'pago'
                    ? 'Muda o dia em que o pagamento aconteceu. O vencimento fica como estava.'
                    : 'Muda o mês de competência e o dia de vencimento. O pagamento ainda não aconteceu.'}
                </p>
                <Formulario acao={editarDatasAcao} rotulo="Salvar datas" limparAoSalvar={false} className="mt-3 grid gap-4">
                  <input type="hidden" name="id" value={l.id} />
                  {l.status === 'pago' ? (
                    <Campo rotulo="Data do pagamento" nome="dataPagamento" type="date" defaultValue={l.dataPagamento ?? ''} required />
                  ) : (
                    <>
                      <Campo rotulo="Vencimento" nome="vencimento" type="date" defaultValue={l.vencimento} required />
                      {!l.despesaModeloId && (
                        <Campo rotulo="Competência (mês)" nome="competencia" type="date" defaultValue={l.competencia} required ajuda="Vale o mês; o dia é ignorado." />
                      )}
                    </>
                  )}
                </Formulario>
              </details>
            )}

            {(l.tipo === 'receita' || l.tipo === 'despesa') && !l.ajusteDeId && (
              <details className="painel" open={aberturaEdicao}>
                <summary className="cursor-pointer text-lg font-bold">Corrigir dados</summary>
                <Formulario acao={editarAcao} rotulo="Salvar alterações" limparAoSalvar={false} className="mt-3 grid gap-4">
                  <input type="hidden" name="id" value={l.id} />
                  <Campo rotulo="Descrição" nome="descricao" defaultValue={l.descricao} required />
                  <Escolha
                    rotulo="Categoria"
                    nome="categoriaId"
                    defaultValue={l.categoriaId ?? ''}
                    opcoes={doTipo.map((c) => ({ valor: c.id, texto: c.nome }))}
                  />
                  <Escolha
                    rotulo="Subcategoria"
                    nome="subcategoriaId"
                    defaultValue={l.subcategoriaId ?? ''}
                    opcoes={[
                      { valor: '', texto: 'Nenhuma' },
                      ...doTipo.flatMap((c) => c.subcategorias.map((s) => ({ valor: s.id, texto: `${c.nome} › ${s.nome}` }))),
                    ]}
                    ajuda="Precisa ser da mesma categoria."
                  />
                  {!noCartao && (
                    <>
                      <Campo
                        rotulo="Valor (R$)"
                        nome="valor"
                        inputMode="decimal"
                        defaultValue={valorParaCampo(l.valorCentavos)}
                        ajuda={l.tipo === 'despesa' && l.status !== 'pago' ? 'Deixe vazio se ainda não sabe o valor.' : undefined}
                      />
                    </>
                  )}
                  <label className="block">
                    <span className="rotulo">Observações</span>
                    <textarea name="observacoes" defaultValue={l.observacoes ?? ''} rows={3} className="campo py-2" />
                  </label>
                </Formulario>
              </details>
            )}

            <details className="painel">
              <summary className="cursor-pointer text-lg font-bold text-vermelho">Cancelar lançamento</summary>
              <p className="ajuda mt-2">
                Nada é apagado: o lançamento fica no histórico como cancelado e sai dos totais.
                {l.tipo === 'pagamento_fatura' && ' Cancelar este pagamento reabre a fatura.'}
              </p>
              <Formulario acao={cancelarAcao} rotulo="Cancelar lançamento" variante="perigo" limparAoSalvar={false} className="mt-3 grid gap-4">
                <input type="hidden" name="id" value={l.id} />
                <Campo rotulo="Motivo" nome="motivo" required placeholder="Ex.: lançado em duplicidade" />
              </Formulario>
            </details>
          </aside>
        )}
        {podeEditar && (
          <aside className="grid content-start gap-4 lg:col-start-2">
            {(l.tipo === 'receita' || l.tipo === 'despesa') && !l.ajusteDeId && (
              <section className="painel min-w-0">
                <h2 className="text-lg font-bold">Duplicar</h2>
                <p className="ajuda mb-3 mt-1">
                  Cria uma cópia prevista, com vencimento hoje, e abre a edição dela. A cópia não leva pagamento, comprovante, cupom nem reembolso.
                </p>
                <Formulario acao={duplicarAcao} rotulo="Duplicar" rotuloEnviando="Duplicando…" variante="secundario" limparAoSalvar={false} classeBotao="whitespace-normal">
                  <input type="hidden" name="id" value={l.id} />
                </Formulario>
              </section>
            )}
            <section className="painel">
              <h2 className="text-lg font-bold">Apagar lançamento</h2>
              <p className="ajuda mb-3 mt-1">
                Para o que foi lançado errado. Vai para a Lixeira e dá para desfazer. Para manter no histórico com motivo, use Cancelar.
              </p>
              <BotaoApagar tipo="lancamento" id={l.id} voltarPara={`/financeiro/lancamentos?mes=${l.competencia.slice(0, 7)}`} />
            </section>
            {(l.tipo === 'receita' || l.tipo === 'despesa') && l.status === 'pago' && l.valorCentavos != null && (
              <section className="painel">
                <h2 className="text-lg font-bold">Estorno</h2>
                <p className="ajuda mb-3 mt-1">
                  Cria um lançamento inverso (receita vira despesa, despesa vira receita) vinculado a este, para corrigir uma cobrança ou pagamento errado.
                </p>
                <Formulario acao={criarEstornoAcao} rotulo="Criar estorno" variante="secundario" limparAoSalvar={false}>
                  <input type="hidden" name="id" value={l.id} />
                  <Campo rotulo="Data (R$)" nome="data" type="date" defaultValue={hoje} required />
                  <label className="block">
                    <span className="rotulo">Observações</span>
                    <textarea name="observacoes" rows={2} className="campo py-2" />
                  </label>
                </Formulario>
              </section>
            )}
          </aside>
        )}
      </div>
    </>
  );
}
