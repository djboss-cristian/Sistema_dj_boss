import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { tem } from '@djboss/core';
import { contratanteDoShow, opcoesDeCliente } from '@djboss/crm';
import {
  ajudaVersusViagem,
  diasDeViagem,
  ehGastoDeViagem,
  equipeDoShow,
  gastosDoShow,
  listarParcelas,
  margemDoEvento,
  NOMES_DESLOCAMENTO,
  obterAcerto,
  obterEvento,
  opcoesDaEquipe,
  pessoasDoSistema,
  TIPOS_DESLOCAMENTO,
  veTodosOsShows,
  type ClasseMargem,
} from '@djboss/eventos';
import { hojeEmSaoPaulo, lerConfiguracao, listarCategorias, statusExibido } from '@djboss/financeiro';
import { podeVerFicha } from '@djboss/producao';
import { BotaoApagar } from '@/components/apagar';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR, valorParaCampo } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { SeloStatus, Valor } from '../../financeiro/componentes';
import {
  adicionarDeslocamentoAcao,
  adicionarEquipeAcao,
  cancelarEventoAcao,
  definirParcelasAcao,
  duplicarEventoAcao,
  editarEventoAcao,
  lancarDiariasAcao,
  lancarValorDaEquipeAcao,
  removerDeslocamentoAcao,
  removerEquipeAcao,
  salvarAcertoAcao,
} from '../acoes';
import { CamposPagamento } from '../../crm/negociacao/[id]/pagamento';
import { VendaDoShow } from '../../crm/venda-do-show';
import { CamposEquipe } from '../campos-equipe';
import { CamposEvento } from '../campos-evento';
import { horario, SeloEvento } from '../componentes';
import { RecibosDoShow } from './recibos-do-show';

const reaisCampo = (c: number) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const metadata: Metadata = { title: 'Show' };

const CLASSE: Record<ClasseMargem, { texto: string; cor: string }> = {
  vale: { texto: 'Vale a pena', cor: 'border-verde/60 bg-verde/10 text-verde' },
  ressalva: { texto: 'Com ressalva', cor: 'border-amarelo/60 bg-amarelo/10 text-amarelo' },
  nao_vale: { texto: 'Não vale', cor: 'border-vermelho/60 bg-vermelho/10 text-vermelho' },
};

const SELO_EQUIPE: Record<'previsto' | 'pago' | 'cancelado' | 'pendente', { texto: string; cor: string }> = {
  previsto: { texto: 'Previsto', cor: 'border-borda text-texto-suave' },
  pago: { texto: 'Pago', cor: 'border-verde/60 bg-verde/10 text-verde' },
  cancelado: { texto: 'Cancelado', cor: 'border-vermelho/60 bg-vermelho/10 text-vermelho' },
  pendente: { texto: 'Valor pendente', cor: 'border-amarelo/60 bg-amarelo/10 text-amarelo' },
};

function SeloEquipe({ status }: { status: keyof typeof SELO_EQUIPE }) {
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${SELO_EQUIPE[status].cor}`}>{SELO_EQUIPE[status].texto}</span>;
}

const porcentagem = (bp: number) => `${(bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const dataHoraBR = (ts: string) => `${dataBR(ts.slice(0, 10))} ${ts.slice(11, 16)}`;

export default async function PaginaShow({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await obterAcesso();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const e = await obterEvento(db(), acesso, id).catch(() => notFound());
  const hoje = hojeEmSaoPaulo();
  const editar = e.podeEditar;
  const aberto = e.status !== 'cinza';
  const margem = e.financeiro && aberto ? await margemDoEvento(db(), acesso, id) : null;
  const gastos = e.financeiro ? await gastosDoShow(db(), acesso, id) : [];
  const totalGastos = gastos.reduce((s, g) => s + (g.valorCentavos ?? 0), 0);
  const viagem = e.financeiro && (e.ajudaCustoCentavos ?? 0) > 0 ? await ajudaVersusViagem(db(), acesso, id) : null;
  // "Acerto do show": só show verde com data de hoje ou passada, para quem vê o Financeiro do show.
  const acerto = e.financeiro && e.status === 'verde' && !e.semFinanceiro && e.data <= hoje ? await obterAcerto(db(), acesso, id) : null;
  const pessoas = editar || veTodosOsShows(acesso) ? await pessoasDoSistema(db(), acesso) : [];
  const { listarArtistas } = await import('@djboss/core');
  const artistas = await listarArtistas(db(), acesso);
  const equipe = await equipeDoShow(db(), acesso, id);
  const opcoesEquipe = editar ? await opcoesDaEquipe(db(), acesso) : null;
  const lancaFinanceiro = tem(acesso, 'financeiro', 'editar');
  // "Lançar diárias": quem lança no Financeiro, com pessoas de equipe escaladas.
  const podeLancarDiarias = lancaFinanceiro && aberto && equipe.some((p) => p.origem === 'equipe');
  const diaria = podeLancarDiarias
    ? await (async () => {
        const valor = await lerConfiguracao(db(), 'diaria_equipe_centavos');
        const categorias = (await listarCategorias(db(), acesso, 'pj')).filter((c) => c.tipo === 'despesa');
        return {
          valorCentavos: typeof valor === 'number' && valor > 0 ? valor : null,
          categorias,
          padrao: categorias.find((c) => c.nome === 'Logística')?.id ?? categorias[0]?.id,
          dias: diasDeViagem(e.deslocamentos, e.data),
        };
      })()
    : null;
  const vendedor = pessoas.find((p) => p.id === e.vendedorId)?.nome;
  const verCache = e.cacheCentavos != null || veTodosOsShows(acesso) || e.vendedorId === acesso.usuarioId;
  const verFicha = await podeVerFicha(db(), acesso, id);
  const contratante = await contratanteDoShow(db(), acesso, e.clienteId);
  const parcelas = await listarParcelas(db(), acesso, id);
  let clientes = editar && tem(acesso, 'crm', 'ver') ? await opcoesDeCliente(db(), acesso) : undefined;
  // Cliente de outra carteira já ligado ao show: continua na lista para não ser apagado ao salvar.
  if (clientes && e.clienteId && contratante && !clientes.some((c) => c.id === e.clienteId)) {
    clientes = [{ id: e.clienteId, nome: contratante.nome, cidade: null }, ...clientes];
  }

  const dados: [string, React.ReactNode][] = [
    ['Data', dataBR(e.data)],
    ['Horário', horario(e)],
    ['Cidade', `${e.cidade}${e.uf ? `/${e.uf}` : ''}`],
  ];
  if (e.local) dados.push(['Casa / local', e.local]);
  if (contratante) {
    dados.push([
      'Contratante',
      contratante.podeAbrir ? (
        <Link key="ct" href={`/crm/${e.clienteId}`} className="font-semibold underline">
          {contratante.nome}
        </Link>
      ) : (
        contratante.nome
      ),
    ]);
  } else if (e.contratante) dados.push(['Contratante', e.contratante]);
  if (e.cacheCentavos != null) dados.push(['Valor total', <Valor key="c" centavos={e.cacheCentavos} />]);
  if (e.cacheCentavos != null && e.ajudaCustoCentavos) dados.push(['Ajuda de custo', <Valor key="a" centavos={e.ajudaCustoCentavos} />]);
  if (parcelas.length) dados.push(['Pagamento', `Parcelado em ${parcelas.length} vezes`]);
  if (e.origem === 'crm') dados.push(['Origem', 'Venda fechada no CRM']);
  if (e.origem === 'importacao') {
    dados.push(['Origem', e.semFinanceiro ? 'Importado do System One (histórico, sem lançamento no financeiro)' : 'Importado do System One']);
  }
  if (vendedor) dados.push(['Quem fechou', vendedor]);
  if (e.status === 'amarelo' && e.prazoReserva) {
    dados.push(['Prazo da reserva', <span key="p" className={e.prazoReserva < hoje ? 'text-vermelho' : ''}>{dataBR(e.prazoReserva)}{e.prazoReserva < hoje ? ' (vencido)' : ''}</span>]);
  }
  if (e.status === 'cinza') dados.push(['Motivo do cancelamento', e.motivoCancelamento]);
  if (e.observacoes) dados.push(['Observações', e.observacoes]);

  return (
    <>
      <p className="mb-2">
        <Link href={`/eventos?vista=mes&data=${e.data}`} className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ Agenda
        </Link>
      </p>
      <CabecalhoPagina
        titulo={e.rotulo}
        ajuda="Dados do show, equipe, deslocamentos e, para o financeiro, comissão, recebimento e margem."
        acao={
          verFicha || e.financeiro ? (
            <div className="flex flex-wrap gap-2">
              {verFicha && (
                <Link href={`/producao/${id}`} className="botao-secundario w-full sm:w-auto">
                  Ficha de produção
                </Link>
              )}
              {e.financeiro && (
                <a href={`/eventos/${id}/recibo`} target="_blank" rel="noopener" className="botao-secundario w-full sm:w-auto">
                  Recibo do cachê
                </a>
              )}
              {/* Roteiro do dia: link ou PDF sem login (produção). */}
              {verFicha || e.financeiro ? (
                <p className="ajuda mt-3">
                  <Link href={`/producao/${id}`} className="text-sm font-semibold underline">
                    Gerar ou copiar o link do roteiro do dia
                  </Link>
                </p>
              ) : undefined}
            </div>
          ) : undefined
        }
      />

      {e.financeiro && (
        <section className="mb-4">
          <h2 className="text-lg font-bold">Recibos emitidos</h2>
          <RecibosDoShow eventoId={id} />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-4">
          <section className="painel" aria-label="Dados do show">
            <div className="flex flex-wrap items-center gap-2">
              <SeloEvento status={e.status} />
              {e.dobra && <span className="inline-flex rounded-full border border-dourado/60 px-2 py-0.5 text-xs font-semibold">Dobra</span>}
            </div>
            {e.alertas.map((a, i) => (
              <p key={i} role="alert" className="mt-3 rounded-xl border-2 border-vermelho/60 bg-vermelho/10 p-3 font-semibold text-vermelho">
                {a.mensagem}
              </p>
            ))}
            {e.dobra && e.alertas.length === 0 && (
              <p className="ajuda mt-2">Há outro show neste dia, sem conflito de horário ou deslocamento.</p>
            )}
            <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {dados.map(([rotulo, valor]) => (
                <div key={rotulo}>
                  <dt className="text-sm text-texto-suave">{rotulo}</dt>
                  <dd className="font-semibold">{valor}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="painel" aria-label="Equipe">
            <h2 className="text-lg font-bold">Equipe</h2>
            {equipe.length === 0 ? (
              <p className="ajuda mt-1">Ninguém escalado ainda.</p>
            ) : (
              <ul className="mt-2 divide-y divide-borda">
                {equipe.map((p) => (
                  <li key={p.id ?? `fin-${p.lancamentoId}`} className="grid gap-2 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="font-semibold">{p.nome}</span> <span className="text-texto-suave">· {p.funcao}</span>
                        {p.origem === 'equipe' && !p.usuarioId && !p.pessoaId && (
                          <span className="ml-1 text-xs text-texto-suave">(sem acesso ao sistema)</span>
                        )}
                        {p.origem === 'financeiro' && <span className="ml-1 text-xs text-texto-suave">(lançado no financeiro)</span>}
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        {p.valorCentavos != null && <Valor centavos={p.valorCentavos} sinal="-" className="font-semibold" />}
                        {p.status && <SeloEquipe status={p.status} />}
                        {p.origem === 'financeiro' && p.lancamentoId && (
                          <Link href={`/financeiro/lancamentos/${p.lancamentoId}`} className="text-sm font-semibold underline">
                            Abrir
                          </Link>
                        )}
                        {editar && p.id && (
                          <Formulario acao={removerEquipeAcao} rotulo="Remover" rotuloEnviando="Removendo…" variante="secundario" limparAoSalvar={false} className="flex items-center gap-2">
                            <input type="hidden" name="id" value={p.id} />
                          </Formulario>
                        )}
                      </span>
                    </div>
                    {lancaFinanceiro && p.id && (p.status === 'pendente' || p.status === 'cancelado') && (
                      <Formulario acao={lancarValorDaEquipeAcao} rotulo="Lançar despesa" limparAoSalvar={false} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <Campo rotulo="Valor (R$)" nome="valor" required inputMode="decimal" defaultValue={valorParaCampo(p.valorSugeridoCentavos)} />
                      </Formulario>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {e.financeiro && equipe.some((p) => p.status === 'pendente') && (
              <p className="ajuda mt-2">Valor pendente: a pessoa está na equipe, mas a despesa ainda não foi lançada no financeiro.</p>
            )}
            {diaria && diaria.valorCentavos == null && (
              <p role="alert" className="mt-3 text-sm font-semibold text-amarelo">
                Falta configurar o valor da diária em Configurações. Você pode informar o valor em "Lançar diárias" só desta vez.
              </p>
            )}
            {diaria && (
              <details className="mt-3">
                <summary className="cursor-pointer font-semibold">Lançar diárias</summary>
                <Formulario acao={lancarDiariasAcao} rotulo="Lançar diárias" rotuloEnviando="Lançando…" limparAoSalvar={false} className="mt-3 grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
                  <input type="hidden" name="eventoId" value={e.id} />
                  <Campo rotulo="Dias" nome="dias" type="number" min={1} max={60} step={1} defaultValue={diaria.dias} required ajuda="Do dia da saída ao dia da chegada, contando os dois." />
                  <Campo rotulo="Valor por dia (R$)" nome="valorDia" inputMode="decimal" defaultValue={valorParaCampo(diaria.valorCentavos)} placeholder="0,00" required />
                  <Escolha rotulo="Categoria" nome="categoriaId" defaultValue={diaria.padrao} opcoes={diaria.categorias.map((c) => ({ valor: c.id, texto: c.nome }))} />
                </Formulario>
                <p className="ajuda mt-2">Uma despesa prevista por pessoa da equipe, com vencimento na data do show. Quem já tem diária neste show não ganha outra.</p>
              </details>
            )}
            {editar && opcoesEquipe && (
              <details className="mt-3">
                <summary className="cursor-pointer font-semibold">Escalar alguém</summary>
                <Formulario acao={adicionarEquipeAcao} rotulo="Escalar" className="mt-3 grid gap-4 sm:grid-cols-2">
                  <input type="hidden" name="eventoId" value={e.id} />
                  <CamposEquipe usuarios={pessoas} pessoas={opcoesEquipe.pessoas} funcoes={opcoesEquipe.funcoes} mostrarValor={lancaFinanceiro} />
                </Formulario>
                {!lancaFinanceiro && <p className="ajuda mt-2">O valor de quem você escalar é combinado pelo financeiro.</p>}
              </details>
            )}
          </section>

          <section className="painel" aria-label="Deslocamentos">
            <h2 className="text-lg font-bold">Deslocamentos</h2>
            {e.deslocamentos.length === 0 ? (
              <p className="ajuda mt-1">Nenhum deslocamento registrado.</p>
            ) : (
              <ul className="mt-2 divide-y divide-borda">
                {e.deslocamentos.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-semibold">
                        {NOMES_DESLOCAMENTO[d.tipo as keyof typeof NOMES_DESLOCAMENTO] ?? d.tipo}: {d.origem} → {d.destino}
                      </span>
                      <span className="block text-sm text-texto-suave">
                        Sai {dataHoraBR(d.saida)} · chega {dataHoraBR(d.chegada)}
                      </span>
                    </span>
                    {editar && (
                      <Formulario acao={removerDeslocamentoAcao} rotulo="Remover" rotuloEnviando="Removendo…" variante="secundario" limparAoSalvar={false} className="flex items-center gap-2">
                        <input type="hidden" name="id" value={d.id} />
                      </Formulario>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {editar && (
              <details className="mt-3">
                <summary className="cursor-pointer font-semibold">Adicionar deslocamento</summary>
                <Formulario acao={adicionarDeslocamentoAcao} rotulo="Adicionar" className="mt-3 grid gap-4 sm:grid-cols-2">
                  <input type="hidden" name="eventoId" value={e.id} />
                  <Escolha rotulo="Tipo" nome="tipo" opcoes={TIPOS_DESLOCAMENTO.map((t) => ({ valor: t, texto: NOMES_DESLOCAMENTO[t] }))} />
                  <span className="hidden sm:block" />
                  <Campo rotulo="Origem" nome="origem" required />
                  <Campo rotulo="Destino" nome="destino" required defaultValue={e.cidade} />
                  <Campo rotulo="Saída" nome="saida" type="datetime-local" required defaultValue={`${e.data}T14:00`} />
                  <Campo rotulo="Chegada" nome="chegada" type="datetime-local" required defaultValue={`${e.data}T18:00`} />
                </Formulario>
              </details>
            )}
          </section>

          {e.financeiro && (
            <section className="painel" aria-label="Financeiro do show">
              <h2 className="text-lg font-bold">Financeiro do show</h2>
              {e.semFinanceiro && (
                <p className="ajuda mt-1">Show de histórico, importado do System One: não gera cachê nem comissão no financeiro.</p>
              )}
              {e.cacheCentavos == null ? (
                <p className="ajuda mt-1">Sem cachê informado.</p>
              ) : (
                <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-sm text-texto-suave">Valor total</dt>
                    <dd className="font-semibold"><Valor centavos={e.cacheCentavos} /></dd>
                  </div>
                  <div>
                    <dt className="text-sm text-texto-suave">Ajuda de custo</dt>
                    <dd className="font-semibold"><Valor centavos={e.ajudaCustoCentavos ?? 0} /></dd>
                  </div>
                  <div>
                    <dt className="text-sm text-texto-suave">Cachê artístico</dt>
                    <dd className="font-semibold"><Valor centavos={e.financeiro.cacheArtisticoCentavos} /></dd>
                  </div>
                  <div>
                    <dt className="text-sm text-texto-suave">Comissão</dt>
                    <dd className="font-semibold">
                      <Valor centavos={e.financeiro.comissaoCentavos} sinal="-" />{' '}
                      <span className="text-sm font-normal text-texto-suave">({porcentagem(e.comissaoBp)} do cachê artístico)</span>
                    </dd>
                  </div>
                  {!e.semFinanceiro && (
                    <div>
                      <dt className="text-sm text-texto-suave">Repasse esperado</dt>
                      <dd className="font-semibold">
                        <Valor centavos={e.financeiro.esperadoCentavos} />
                        {parcelas.length > 0 && <span className="text-sm font-normal text-texto-suave"> (todas as parcelas)</span>}
                      </dd>
                    </div>
                  )}
                  {!parcelas.length && !e.semFinanceiro && (
                    <div>
                      <dt className="text-sm text-texto-suave">Quarta do recebimento</dt>
                      <dd className="font-semibold">{dataBR(e.financeiro.quartaRepasse)}</dd>
                    </div>
                  )}
                </dl>
              )}
              {parcelas.length > 0 && (
                <>
                  <h3 className="mt-5 text-base font-bold">Parcelas do cachê</h3>
                  <p className="ajuda">
                    Cada parcela entra no recebimento da quarta seguinte ao vencimento, com a comissão proporcional.
                    {e.ajudaCustoCentavos ? ' A ajuda de custo vem inteira na última parcela.' : ''}
                  </p>
                  <ol className="mt-2 divide-y divide-borda">
                    {parcelas.map((p) => (
                      <li key={p.numero} className="flex flex-wrap justify-between gap-2 py-2">
                        <span>
                          {p.numero}ª de {p.total} · vence {dataBR(p.vencimento)}
                        </span>
                        <Valor centavos={p.valorCentavos} className="font-semibold" />
                      </li>
                    ))}
                  </ol>
                </>
              )}
              {tem(acesso, 'financeiro', 'editar') && aberto && e.cacheCentavos != null && !e.semFinanceiro && (
                <details className="mt-3">
                  <summary className="cursor-pointer font-semibold">Forma de pagamento do cachê</summary>
                  <p className="ajuda mt-2">
                    Para mudar o valor de um show parcelado, volte para à vista, corrija o valor e divida de novo. Parcela já recebida não muda.
                    {e.ajudaCustoCentavos ? ' A última parcela precisa ser maior que a ajuda de custo.' : ''}
                  </p>
                  <Formulario acao={definirParcelasAcao} rotulo="Salvar forma de pagamento" limparAoSalvar={false} className="mt-3 grid gap-4">
                    <input type="hidden" name="eventoId" value={e.id} />
                    <CamposPagamento
                      cacheFixo
                      cacheInicial={reaisCampo(e.cacheCentavos)}
                      dataInicial={e.data}
                      parcelasIniciais={parcelas.map((p) => ({ vencimento: p.vencimento, valor: reaisCampo(p.valorCentavos) }))}
                    />
                  </Formulario>
                </details>
              )}
              {e.status === 'amarelo' && <p className="ajuda mt-2">Reserva não gera receita: o cachê entra no financeiro quando o show for confirmado.</p>}

              {margem && (
                <div className="mt-5 rounded-xl border border-borda p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold">Margem do show</h3>
                    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-sm font-bold ${CLASSE[margem.classe].cor}`}>
                      {porcentagem(margem.margemBp)} · {CLASSE[margem.classe].texto}
                    </span>
                  </div>
                  <dl className="mt-3 grid gap-1 text-sm">
                    {(
                      [
                        ['Valor total', margem.cacheCentavos, undefined],
                        ['Comissão', margem.comissaoCentavos, '-'],
                        ['Custos do show', margem.custosCentavos, '-'],
                        ...(margem.aliquotaImpostoBp != null
                          ? [[`Imposto estimado (${porcentagem(margem.aliquotaImpostoBp)})`, margem.impostoCentavos, '-']]
                          : []),
                        [`Rateio do custo fixo (${margem.showsNoMes} ${margem.showsNoMes === 1 ? 'show' : 'shows'} no mês)`, margem.rateioCentavos ?? 0, '-'],
                      ] as [string, number, '-' | undefined][]
                    ).map(([r, v, s]) => (
                      <div key={r} className="flex justify-between gap-3">
                        <dt className="text-texto-suave">{r}</dt>
                        <dd><Valor centavos={v} sinal={s} /></dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-3 border-t border-borda pt-1 font-bold">
                      <dt>Resultado</dt>
                      <dd><Valor centavos={margem.resultadoCentavos} /></dd>
                    </div>
                  </dl>
                  {margem.rateioIncompleto && (
                    <p className="mt-2 text-sm font-semibold text-amarelo">
                      Há despesa fixa sem valor neste mês: o rateio está menor do que o real.
                    </p>
                  )}
                  <p className="ajuda mt-2">
                    Custo fixo do mês: <Valor centavos={margem.custoFixoCentavos} />.{' '}
                    {margem.aliquotaImpostoBp == null
                      ? 'Imposto não calculado: a alíquota não foi definida na Configuração.'
                      : 'Imposto estimado pela alíquota da Configuração.'}
                  </p>
                </div>
              )}

              {viagem && (
                <div className="mt-5 rounded-xl border border-borda p-4" aria-label="Ajuda recebida × gasto de viagem">
                  <h3 className="text-base font-bold">Ajuda recebida × gasto de viagem</h3>
                  <dl className="mt-2 grid gap-1 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-texto-suave">Ajuda de custo {viagem.ajudaRecebida ? '(recebida)' : '(a receber)'}</dt>
                      <dd><Valor centavos={viagem.ajudaCentavos} /></dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-texto-suave">Gasto de viagem</dt>
                      <dd><Valor centavos={viagem.gastoViagemCentavos} sinal="-" /></dd>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-borda pt-1 font-bold">
                      <dt>{viagem.sobraCentavos >= 0 ? 'Sobra da ajuda' : 'Viagem acima da ajuda'}</dt>
                      <dd className={viagem.sobraCentavos < 0 ? 'text-vermelho' : undefined}><Valor centavos={Math.abs(viagem.sobraCentavos)} /></dd>
                    </div>
                  </dl>
                  <p className="ajuda mt-2">Conta combustível, alimentação, hospedagem, pedágio e estacionamento do show, com a parte dele nos gastos divididos.</p>
                  {viagem.semValor > 0 && <p className="mt-1 text-sm font-semibold text-amarelo">Há gasto de viagem sem valor: o total está menor do que o real.</p>}
                </div>
              )}

              <h3 className="mt-5 text-base font-bold">Gastos do show</h3>
              {gastos.length === 0 ? (
                <p className="ajuda mt-1">Nenhum gasto neste show ainda.</p>
              ) : (
                <>
                  <p className="ajuda">Os lançados direto no show e a parte dele nos gastos divididos entre shows.</p>
                  <ul className="mt-2 divide-y divide-borda">
                    {gastos.map((g) => (
                      <li key={`${g.origem}-${g.lancamentoId}`}>
                        <Link href={`/financeiro/lancamentos/${g.lancamentoId}`} className="flex flex-wrap items-center justify-between gap-2 py-2 hover:underline">
                          <span className="min-w-0">
                            <span className="block">{g.descricao}</span>
                            <span className="block text-sm text-texto-suave">
                              {g.categoria ? `${g.categoria}${g.subcategoria ? ` › ${g.subcategoria}` : ''} · ` : ''}
                              {e.ajudaCustoCentavos && ehGastoDeViagem(g) ? 'Viagem · ' : ''}
                              {g.origem === 'rateio' ? 'Parte do gasto dividido' : 'Direto no show'}
                            </span>
                          </span>
                          {g.valorCentavos == null ? (
                            <span className="text-sm font-semibold text-amarelo">Sem valor</span>
                          ) : (
                            <Valor centavos={g.valorCentavos} sinal="-" className="font-semibold" />
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 flex justify-between gap-3 border-t border-borda pt-2 font-bold">
                    <span>Total dos gastos</span>
                    <Valor centavos={totalGastos} sinal="-" />
                  </p>
                </>
              )}

              <h3 className="mt-5 text-base font-bold">Lançamentos ligados</h3>
              {e.financeiro.lancamentos.length === 0 ? (
                <p className="ajuda mt-1">Nenhum lançamento ligado a este show.</p>
              ) : (
                <ul className="mt-2 divide-y divide-borda">
                  {e.financeiro.lancamentos.map((l) => (
                    <li key={l.id}>
                      <Link href={`/financeiro/lancamentos/${l.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 hover:underline">
                        <span className="min-w-0">{l.descricao}</span>
                        <span className="flex items-center gap-2">
                          <Valor centavos={l.valorCentavos} sinal={l.tipo === 'despesa' ? '-' : undefined} className="font-semibold" />
                          <SeloStatus status={statusExibido(l, hoje)} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {tem(acesso, 'financeiro', 'editar') && aberto && (
                <Link href={`/financeiro/novo?evento=${e.id}&repeticao=por_evento`} className="botao-secundario mt-3 w-full sm:w-auto">
                  Lançar custo deste show
                </Link>
              )}
            </section>
          )}

          {acerto && (
            <section className="painel" aria-label="Acerto do show">
              <h2 className="text-lg font-bold">Acerto do show</h2>
              <p className="ajuda mt-1">
                Extras e reembolso viram receita prevista; descontos viram despesa prevista, todos com vencimento na data do show. A comissão do escritório não muda.
              </p>
              <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0">
                <div>
                  <dt className="text-sm text-texto-suave">Cachê combinado</dt>
                  <dd className="font-semibold"><Valor centavos={acerto.cacheCombinadoCentavos} /></dd>
                </div>
                <div>
                  <dt className="text-sm text-texto-suave">Extras</dt>
                  <dd className="font-semibold"><Valor centavos={acerto.extrasCentavos} /></dd>
                </div>
                <div>
                  <dt className="text-sm text-texto-suave">Descontos</dt>
                  <dd className="font-semibold"><Valor centavos={acerto.descontosCentavos} sinal="-" /></dd>
                </div>
                <div>
                  <dt className="text-sm text-texto-suave">Reembolso do contratante</dt>
                  <dd className="font-semibold"><Valor centavos={acerto.reembolsoCentavos} /></dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-sm text-texto-suave">Total do show</dt>
                  <dd className="text-lg font-bold"><Valor centavos={acerto.totalCentavos} /></dd>
                </div>
              </dl>
              {acerto.observacao && <p className="mt-2 min-w-0 break-words text-sm">{acerto.observacao}</p>}
              {lancaFinanceiro && (
                <details className="mt-3">
                  <summary className="cursor-pointer font-semibold">Acerto do show</summary>
                  <Formulario acao={salvarAcertoAcao} rotulo="Salvar acerto" rotuloEnviando="Salvando…" limparAoSalvar={false} className="mt-3 grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
                    <input type="hidden" name="eventoId" value={e.id} />
                    <Campo rotulo="Extras (R$)" nome="extras" inputMode="decimal" defaultValue={valorParaCampo(acerto.extrasCentavos)} placeholder="0,00" />
                    <Campo rotulo="Descontos (R$)" nome="descontos" inputMode="decimal" defaultValue={valorParaCampo(acerto.descontosCentavos)} placeholder="0,00" />
                    <Campo rotulo="Reembolso do contratante (R$)" nome="reembolso" inputMode="decimal" defaultValue={valorParaCampo(acerto.reembolsoCentavos)} placeholder="0,00" />
                    <div className="sm:col-span-3">
                      <Campo rotulo="Observação" nome="observacao" defaultValue={acerto.observacao ?? ''} maxLength={2000} />
                    </div>
                  </Formulario>
                  <p className="ajuda mt-2">Valor zero tira o lançamento. O que já foi pago ou recebido não muda de valor.</p>
                </details>
              )}
            </section>
          )}

          <VendaDoShow acesso={acesso} eventoId={e.id} />
        </div>

        {editar && (
          <aside className="grid content-start gap-4">
            <details className="painel" open={false}>
              <summary className="cursor-pointer text-lg font-bold">{aberto ? 'Corrigir dados' : 'Reativar show'}</summary>
              <Formulario acao={editarEventoAcao} rotulo="Salvar alterações" limparAoSalvar={false} className="mt-3 grid gap-4">
                <input type="hidden" name="id" value={e.id} />
                <p className="ajuda">
                  Mudar a data do show move a competência e a quarta do repasse do cachê, da ajuda de custo e da comissão que ainda não foram recebidos. Parcelas mantêm o próprio vencimento.
                </p>
                <CamposEvento e={e} mostrarCache={verCache} mostrarComissao={e.financeiro != null} vendedores={veTodosOsShows(acesso) ? pessoas : undefined} artistas={artistas} clientes={clientes} hoje={hoje} />
              </Formulario>
            </details>

            <details className="painel">
              <summary className="cursor-pointer text-lg font-bold">Duplicar show</summary>
              <p className="ajuda mt-2">
                Cria uma reserva (amarelo) com os mesmos dados, o valor e a equipe, com prazo de 7 dias. Parcelas, ficha de produção e lançamentos não vêm.
                {lancaFinanceiro ? ' O valor da equipe fica pendente para lançar.' : ' O valor da equipe é combinado pelo financeiro.'}
              </p>
              <Formulario acao={duplicarEventoAcao} rotulo="Duplicar" rotuloEnviando="Duplicando…" limparAoSalvar={false} className="mt-3 grid gap-4">
                <input type="hidden" name="id" value={e.id} />
                <Campo rotulo="Data do novo show" nome="novaData" type="date" required min={hoje} />
              </Formulario>
            </details>

            {aberto && (
              <details className="painel">
                <summary className="cursor-pointer text-lg font-bold text-vermelho">Cancelar show</summary>
                <p className="ajuda mt-2">
                  O show fica cinza na agenda, com o motivo. Cachê e comissão previstos são cancelados no financeiro. Nada é apagado.
                </p>
                <Formulario acao={cancelarEventoAcao} rotulo="Cancelar show" variante="perigo" limparAoSalvar={false} className="mt-3 grid gap-4">
                  <input type="hidden" name="id" value={e.id} />
                  <Campo rotulo="Motivo" nome="motivo" required placeholder="Ex.: contratante desistiu" />
                </Formulario>
              </details>
            )}

            <section className="painel">
              <h2 className="text-lg font-bold">Apagar show</h2>
              <p className="ajuda mb-3 mt-1">
                Para o show lançado errado. Para um show que não vai mais acontecer, use Cancelar show: ele fica no histórico.
              </p>
              <BotaoApagar
                tipo="evento"
                id={e.id}
                voltarPara="/eventos"
                confirmar={{
                  titulo: 'Apagar este show?',
                  texto: (
                    <p>
                      <strong>{e.nome}</strong> ({dataBR(e.data)}) vai para a Lixeira junto com o cachê e a comissão previstos, as parcelas, a
                      equipe, os deslocamentos e a ficha de produção.
                    </p>
                  ),
                }}
              />
            </section>
          </aside>
        )}
      </div>
    </>
  );
}
