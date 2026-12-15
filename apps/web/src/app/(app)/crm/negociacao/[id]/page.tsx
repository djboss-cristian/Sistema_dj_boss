import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ehAdministrador } from '@djboss/core';
import { ETAPAS, ETAPAS_ABERTAS, obterNegociacao, ORIGENS, simulacaoDaNegociacao } from '@djboss/crm';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { BotaoApagar } from '@/components/apagar';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../../financeiro/componentes';
import { anotarAcao, criarHoldAcao, definirProximaAtividadeAcao, editarNegociacaoAcao, liberarHoldAcao, moverEtapaAcao } from '../../acoes';
import { fecharVendaAcao } from '../../acoes-venda';
import { VendaDoShow } from '../../venda-do-show';
import { FormNegociacao } from '../campos';
import { CamposPagamento } from './pagamento';

const reaisCampo = (c: number | null) => (c ? (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');

export const metadata: Metadata = { title: 'Negociação' };

const textoEtapa = (e: string | null) => ETAPAS.find((x) => x.valor === e)?.texto ?? e ?? '';
const quando = (d: Date) =>
  d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const SITUACAO_HOLD: Record<string, string> = { ativo: 'Segurada', liberado: 'Liberada', convertido: 'Virou show' };

export default async function PaginaNegociacao({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await exigirModulo('crm');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await obterNegociacao(db(), acesso, id).catch(() => notFound());
  const n = d.negociacao;
  const editar = d.podeEditar;
  const aberta = ETAPAS_ABERTAS.includes(n.etapa);
  const hoje = hojeEmSaoPaulo();
  const origem = ORIGENS.find((o) => o.valor === n.origem)?.texto ?? n.origem;
  const local = d.cliente.cidade ? `${d.cliente.cidade}${d.cliente.uf ? `/${d.cliente.uf}` : ''}` : null;
  // A ajuda de custo da simulação mais recente da casa vai junto ao fechar a venda (mesma conta do simulador).
  const simulada = !n.eventoId && editar ? await simulacaoDaNegociacao(db(), acesso, n.id).catch(() => null) : null;

  return (
    <>
      <p className="mb-2">
        <Link href="/crm/funil" className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ Funil
        </Link>
      </p>
      <CabecalhoPagina
        titulo={n.titulo}
        ajuda={[d.cliente.nome, local, `Origem: ${origem}`, ehAdministrador(acesso) ? `Carteira de ${d.carteiraNome}` : null].filter(Boolean).join(' · ')}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-4">
          <section className="painel" aria-labelledby="t-etapa">
            <h2 id="t-etapa" className="text-xl font-bold">
              Etapa: {textoEtapa(n.etapa)}
            </h2>
            <p className="text-sm text-texto-suave">Desde {quando(n.etapaDesde)}</p>
            {n.etapa === 'perdido' && n.motivoPerda && <p className="mt-2">Motivo da perda: {n.motivoPerda}</p>}
            {editar && (
              <div className="mt-3 grid gap-3">
                <div className="flex flex-wrap gap-2">
                  {/* "Fechado" é pelo formulário Fechar venda, que cria o show junto. */}
                  {ETAPAS.filter((e) => e.valor !== n.etapa && e.valor !== 'perdido' && e.valor !== 'fechado').map((e) => (
                    <Formulario key={e.valor} acao={moverEtapaAcao} rotulo={e.texto} rotuloEnviando="Movendo…" variante="secundario" className="grid">
                      <input type="hidden" name="id" value={n.id} />
                      <input type="hidden" name="etapa" value={e.valor} />
                    </Formulario>
                  ))}
                </div>
                {n.etapa !== 'perdido' && (
                  <details>
                    <summary className="cursor-pointer font-semibold text-vermelho">Marcar como perdida</summary>
                    <div className="mt-3">
                      <Formulario acao={moverEtapaAcao} rotulo="Marcar como perdida" rotuloEnviando="Salvando…" variante="perigo">
                        <input type="hidden" name="id" value={n.id} />
                        <input type="hidden" name="etapa" value="perdido" />
                        <Campo rotulo="Por que perdeu?" nome="motivo" required maxLength={500} placeholder="Ex.: fechou com outro artista, sem verba" />
                      </Formulario>
                    </div>
                  </details>
                )}
              </div>
            )}
          </section>

          {n.eventoId ? (
            <section className="painel" aria-labelledby="t-venda">
              <h2 id="t-venda" className="text-xl font-bold">
                Venda fechada
              </h2>
              <p className="ajuda">O show está na agenda e o cachê (ou as parcelas) já está no Financeiro, nos recebimentos de quarta.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/eventos/${n.eventoId}`} className="botao-principal min-h-11">
                  Ver o show
                </Link>
                <Link href={`/producao/${n.eventoId}`} className="botao-secundario min-h-11">
                  Ficha de produção
                </Link>
              </div>
            </section>
          ) : (
            editar &&
            n.etapa !== 'perdido' && (
              <section className="painel" aria-labelledby="t-fechar">
                <h2 id="t-fechar" className="text-xl font-bold">
                  Fechar venda
                </h2>
                <p className="ajuda">
                  Cria o show confirmado na agenda, lança o cachê no Financeiro, abre a ficha de produção e gera o contrato (se houver modelo).
                </p>
                <div className="mt-3">
                  <Formulario acao={fecharVendaAcao} rotulo="Fechar venda e criar o show" rotuloEnviando="Fechando…" limparAoSalvar={false}>
                    <input type="hidden" name="negociacaoId" value={n.id} />
                    <Campo rotulo="Nome do show" nome="nome" defaultValue={n.titulo} maxLength={150} />
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Campo rotulo="Data do show" nome="data" type="date" required defaultValue={d.holds.find((h) => h.situacao === 'ativo')?.data ?? n.dataDesejada ?? ''} />
                      <Campo rotulo="Início" nome="inicio" type="time" />
                      <Campo rotulo="Fim" nome="fim" type="time" />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-[1fr_6rem]">
                      <Campo rotulo="Cidade" nome="cidade" required defaultValue={d.cliente.cidade ?? ''} />
                      <Campo rotulo="UF" nome="uf" maxLength={2} defaultValue={d.cliente.uf ?? ''} />
                    </div>
                    <Campo rotulo="Local (opcional)" nome="local" placeholder="Ex.: salão principal" />
                    <CamposPagamento cacheInicial={reaisCampo(n.valorCentavos ?? simulada?.cacheCentavos ?? null)} dataInicial={n.dataDesejada ?? ''} />
                    <Campo
                      rotulo="Ajuda de custo (opcional)"
                      nome="ajuda"
                      inputMode="decimal"
                      placeholder="0,00"
                      defaultValue={reaisCampo(simulada?.ajudaCustoCentavos ?? null)}
                      ajuda={
                        simulada
                          ? `Dentro do valor total; a comissão não incide sobre ela. Veio da simulação “${simulada.titulo}”.`
                          : 'Dentro do valor total; a comissão não incide sobre ela.'
                      }
                    />
                  </Formulario>
                </div>
              </section>
            )
          )}

          <section className="painel" aria-labelledby="t-dados">
            <h2 id="t-dados" className="text-xl font-bold">
              Dados da negociação
            </h2>
            {editar ? (
              <div className="mt-3">
                <Formulario acao={editarNegociacaoAcao} rotulo="Salvar negociação" limparAoSalvar={false}>
                  <input type="hidden" name="id" value={n.id} />
                  <FormNegociacao origens={ORIGENS.map((o) => ({ valor: o.valor, texto: o.texto }))} valores={n} />
                </Formulario>
              </div>
            ) : (
              <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                <div>
                  <dt className="text-sm text-texto-suave">Data desejada</dt>
                  <dd className="font-semibold">{n.dataDesejada ? dataBR(n.dataDesejada) : 'Não informada'}</dd>
                </div>
                <div>
                  <dt className="text-sm text-texto-suave">Tipo de evento</dt>
                  <dd className="font-semibold">{n.tipoEvento ?? 'Não informado'}</dd>
                </div>
                <div>
                  <dt className="text-sm text-texto-suave">Valor proposto</dt>
                  <dd className="font-semibold">
                    <Valor centavos={n.valorCentavos} />
                  </dd>
                </div>
                {n.observacoes && (
                  <div className="sm:col-span-2">
                    <dt className="text-sm text-texto-suave">Observações</dt>
                    <dd>{n.observacoes}</dd>
                  </div>
                )}
              </dl>
            )}
          </section>

          {aberta && (
            <section className="painel" aria-labelledby="t-proximo">
              <h2 id="t-proximo" className="text-xl font-bold">
                Próxima atividade
              </h2>
              {editar ? (
                <div className="mt-3">
                  <Formulario acao={definirProximaAtividadeAcao} rotulo="Salvar próximo passo" rotuloEnviando="Salvando…" variante="secundario" limparAoSalvar={false}>
                    <input type="hidden" name="id" value={n.id} />
                    <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
                      <Campo rotulo="O que fazer" nome="texto" placeholder="Ex.: ligar para confirmar a data" maxLength={200} defaultValue={n.proximaAtividade ?? ''} />
                      <Campo rotulo="Quando" nome="data" type="date" defaultValue={n.proximaAtividadeEm ?? ''} />
                    </div>
                    <p className="ajuda">Em branco nos dois, o próximo passo é removido. Sem próximo passo, a negociação aparece destacada no funil.</p>
                  </Formulario>
                </div>
              ) : (
                <p className="mt-2 font-semibold">
                  {n.proximaAtividade ? (
                    <>
                      {n.proximaAtividade}
                      {n.proximaAtividadeEm && ` · ${dataBR(n.proximaAtividadeEm)}`}
                      {n.proximaAtividadeEm && n.proximaAtividadeEm < hoje && <span className="text-vermelho"> (em atraso)</span>}
                    </>
                  ) : (
                    <span className="text-amarelo">Sem próximo passo marcado.</span>
                  )}
                </p>
              )}
            </section>
          )}

          <section className="painel" aria-labelledby="t-historico">
            <h2 id="t-historico" className="text-xl font-bold">
              Histórico e anotações
            </h2>
            {editar && (
              <div className="mt-3">
                <Formulario acao={anotarAcao} rotulo="Registrar anotação" rotuloEnviando="Registrando…" variante="secundario">
                  <input type="hidden" name="id" value={n.id} />
                  <label className="block">
                    <span className="rotulo">Anotação</span>
                    <textarea name="texto" required rows={2} maxLength={2000} className="campo py-2" placeholder="Ex.: liguei, pediu retorno na sexta" />
                  </label>
                </Formulario>
              </div>
            )}
            <ol className="mt-3 grid gap-2">
              {[...d.historico].reverse().map((h, i) => (
                <li key={i} className="border-t border-borda pt-2">
                  <p className="text-sm text-texto-suave">
                    {quando(h.em)} · {h.usuario}
                  </p>
                  {h.tipo === 'etapa' ? (
                    <p className="font-semibold">
                      {h.de ? `${textoEtapa(h.de)} → ${textoEtapa(h.para)}` : `Aberta como ${textoEtapa(h.para)}`}
                      {h.texto && <span className="font-normal"> · {h.texto}</span>}
                    </p>
                  ) : (
                    <p className="whitespace-pre-line">{h.texto}</p>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="grid content-start gap-4">
          <section className="painel" aria-labelledby="t-cliente">
            <h2 id="t-cliente" className="text-lg font-bold">
              Cliente
            </h2>
            <p className="mt-1">
              <Link href={`/crm/${d.cliente.id}`} className="font-semibold underline">
                {d.cliente.nome}
              </Link>
            </p>
            {local && <p className="text-sm text-texto-suave">{local}</p>}
          </section>

          {n.eventoId && <VendaDoShow acesso={acesso} eventoId={n.eventoId} />}

          <section className="painel" aria-labelledby="t-holds">
            <h2 id="t-holds" className="text-lg font-bold">
              Datas seguradas (hold)
            </h2>
            <p className="ajuda">Hold só segura a data até a validade. Não é show: não aparece na agenda nem no financeiro.</p>
            {d.holds.length === 0 ? (
              <p className="mt-2 text-sm text-texto-suave">Nenhuma data segurada.</p>
            ) : (
              <ul className="mt-2 grid gap-3">
                {d.holds.map((h) => {
                  const vencido = h.situacao === 'ativo' && h.validade < hoje;
                  return (
                    <li key={h.id} className="rounded-xl border border-borda p-3">
                      <p className="font-semibold">Show em {dataBR(h.data)}</p>
                      <p className={`text-sm ${vencido ? 'font-semibold text-vermelho' : 'text-texto-suave'}`}>
                        {SITUACAO_HOLD[h.situacao]}
                        {h.situacao === 'ativo' && ` · ${vencido ? 'venceu em' : 'vale até'} ${dataBR(h.validade)}`}
                      </p>
                      {h.motivoLiberacao && <p className="text-sm">Motivo: {h.motivoLiberacao}</p>}
                      {editar && h.situacao === 'ativo' && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-sm font-semibold">Liberar data</summary>
                          <div className="mt-2">
                            <Formulario acao={liberarHoldAcao} rotulo="Liberar data" rotuloEnviando="Liberando…" variante="secundario">
                              <input type="hidden" name="id" value={h.id} />
                              <Campo rotulo="Motivo" nome="motivo" required maxLength={500} placeholder="Ex.: cliente desistiu" />
                            </Formulario>
                          </div>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {editar && aberta && (
              <details className="mt-3">
                <summary className="cursor-pointer font-semibold">Segurar uma data</summary>
                <div className="mt-3">
                  <Formulario acao={criarHoldAcao} rotulo="Segurar data" rotuloEnviando="Salvando…">
                    <input type="hidden" name="negociacaoId" value={n.id} />
                    <Campo rotulo="Data do show" nome="data" type="date" required min={hoje} defaultValue={n.dataDesejada ?? ''} />
                    <Campo rotulo="Segurada até" nome="validade" type="date" required min={hoje} ajuda="Alguns dias antes (Configuração) o hold aparece no Painel do dia; depois dessa data, como vencido." />
                  </Formulario>
                </div>
              </details>
            )}
          </section>

          {editar && (
            <section className="painel">
              <h2 className="text-lg font-bold">Apagar negociação</h2>
              <p className="ajuda mb-3 mt-1">Para a negociação lançada errada. Vai para a Lixeira e dá para desfazer.</p>
              <BotaoApagar tipo="negociacao" id={n.id} voltarPara={`/crm/${d.cliente.id}`} />
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
