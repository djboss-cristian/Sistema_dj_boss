import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { tem } from '@djboss/core';
import { formatarReais, hojeEmSaoPaulo, listarCategorias, NOMES_FORMA, obterLancamento } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR, mesPorExtenso, valorParaCampo } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { cancelarAcao, editarAcao, informarValorAcao, marcarComoPagoAcao } from '../../acoes';
import { NOMES_TIPO, NOMES_TIPO_DESPESA, SeloStatus, Valor } from '../../componentes';
import { EnviarComprovante } from './enviar-comprovante';

export const metadata: Metadata = { title: 'Lançamento' };

export default async function PaginaLancamento({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await exigirModulo('financeiro');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const hoje = hojeEmSaoPaulo();
  const l = await obterLancamento(db(), acesso, id, hoje).catch(() => notFound());
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const aberto = l.status !== 'cancelado';
  const noCartao = l.cartaoId != null;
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
          {l.anexos.length ? (
            <ul className="mt-2 grid gap-1">
              {l.anexos.map((a) => (
                <li key={a.id}>
                  <a href={`/financeiro/comprovante/${a.id}`} target="_blank" rel="noopener" className="font-semibold underline">
                    {a.nomeArquivo}
                  </a>{' '}
                  <span className="text-sm text-texto-suave">({Math.ceil(a.tamanhoBytes / 1024)} KB)</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ajuda mt-1">Nenhum comprovante anexado.</p>
          )}
          {podeEditar && aberto && (
            <div className="mt-3">
              <EnviarComprovante lancamentoId={l.id} />
            </div>
          )}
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

            {(l.tipo === 'receita' || l.tipo === 'despesa') && (
              <details className="painel">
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
                      <Campo rotulo="Vencimento" nome="vencimento" type="date" defaultValue={l.vencimento} required />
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
      </div>
    </>
  );
}
