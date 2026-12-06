import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ehAdministrador, formatarTelefone, linkWaze, linkWhatsApp } from '@djboss/core';
import {
  DIAS_SEMANA,
  ETAPAS,
  faixaDeCapacidade,
  formatarCnpj,
  listarEtiquetas,
  negociacoesDoCliente,
  obterFicha,
  contratosDoCliente,
  posVendasDoCliente,
  pessoasComCarteira,
} from '@djboss/crm';
import { BotaoApagar } from '@/components/apagar';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { SeloEvento } from '../../eventos/componentes';
import {
  adicionarContatoAcao,
  consultarCnpjAcao,
  definirEtiquetasAcao,
  editarClienteAcao,
  removerContatoAcao,
  transferirCarteiraAcao,
} from '../acoes';
import { BarraCompletude, Etiqueta } from '../componentes';
import { marcarParceriaAcao } from '../acoes-venda';

export const metadata: Metadata = { title: 'Cliente' };

export default async function PaginaCliente({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await exigirModulo('crm');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const f = await obterFicha(db(), acesso, id).catch(() => notFound());
  const c = f.cliente;
  const admin = ehAdministrador(acesso);
  const editar = f.podeEditar;
  const [grupos, pessoas, negociacoes, contratos, posVendas] = await Promise.all([
    editar ? listarEtiquetas(db(), acesso) : Promise.resolve([]),
    admin ? pessoasComCarteira(db(), acesso) : Promise.resolve([]),
    negociacoesDoCliente(db(), acesso, id),
    contratosDoCliente(db(), acesso, id),
    posVendasDoCliente(db(), acesso, id),
  ]);
  const marcadas = new Set(f.etiquetas.map((e) => e.id));
  const local = [c.endereco, c.cidade && `${c.cidade}${c.uf ? `/${c.uf}` : ''}`].filter(Boolean).join(', ');
  const faixa = faixaDeCapacidade(c.capacidade);

  return (
    <>
      <p className="mb-2">
        <Link href="/crm" className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ CRM
        </Link>
      </p>
      <CabecalhoPagina
        titulo={c.nome}
        ajuda={[c.fantasia && c.fantasia !== c.nome ? c.fantasia : null, local || 'Sem endereço', admin ? `Carteira de ${f.carteiraNome}` : null]
          .filter(Boolean)
          .join(' · ')}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-4">
          {c.cadastroIncompleto && (
            <p className="rounded-xl border-2 border-amarelo/60 bg-amarelo/10 p-3 font-semibold">
              Cadastro incompleto (veio da importação). Ao salvar o cadastro abaixo, a marca sai.
            </p>
          )}

          <section className="painel" aria-labelledby="t-contatos">
            <h2 id="t-contatos" className="text-xl font-bold">
              Contatos
            </h2>
            {f.contatos.length === 0 ? (
              <p className="mt-2 text-texto-suave">Nenhum contato ainda.</p>
            ) : (
              <ul className="mt-3 grid gap-3">
                {f.contatos.map((ct) => (
                  <li key={ct.id} className="rounded-xl border border-borda p-3">
                    <p className="font-semibold">
                      {ct.responsavel ?? 'Sem nome'}
                      {ct.cargo && <span className="font-normal text-texto-suave"> · {ct.cargo}</span>}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {ct.whatsapp && (
                        <a href={linkWhatsApp(ct.whatsapp)} target="_blank" rel="noopener noreferrer" className="botao-principal">
                          WhatsApp {formatarTelefone(ct.whatsapp)}
                        </a>
                      )}
                      {ct.email && (
                        <a href={`mailto:${ct.email}`} className="botao-secundario">
                          {ct.email}
                        </a>
                      )}
                      {ct.instagram && (
                        <a href={`https://instagram.com/${encodeURIComponent(ct.instagram)}`} target="_blank" rel="noopener noreferrer" className="botao-secundario">
                          @{ct.instagram}
                        </a>
                      )}
                    </div>
                    {ct.outros && <p className="mt-2 text-sm text-texto-suave">{ct.outros}</p>}
                    {editar && (
                      <div className="mt-2">
                        <Formulario acao={removerContatoAcao} rotulo="Remover contato" rotuloEnviando="Removendo…" variante="secundario">
                          <input type="hidden" name="id" value={ct.id} />
                        </Formulario>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {editar && (
              <details className="mt-4">
                <summary className="cursor-pointer font-semibold">Adicionar contato</summary>
                <div className="mt-3">
                  <Formulario acao={adicionarContatoAcao} rotulo="Adicionar contato" rotuloEnviando="Adicionando…">
                    <input type="hidden" name="clienteId" value={c.id} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Campo rotulo="Responsável" nome="responsavel" />
                      <Campo rotulo="Cargo" nome="cargo" placeholder="Ex.: sócio, produtor" />
                      <Campo rotulo="WhatsApp" nome="whatsapp" inputMode="tel" placeholder="(11) 98765-4321" />
                      <Campo rotulo="E-mail" nome="email" type="email" />
                      <Campo rotulo="Instagram" nome="instagram" placeholder="@casaexemplo" />
                      <Campo rotulo="Outros contatos" nome="outros" />
                    </div>
                  </Formulario>
                </div>
              </details>
            )}
          </section>

          <section className="painel" aria-labelledby="t-cadastro">
            <h2 id="t-cadastro" className="text-xl font-bold">
              Cadastro
            </h2>
            {editar ? (
              <div className="mt-3">
                <Formulario acao={editarClienteAcao} rotulo="Salvar cadastro" limparAoSalvar={false}>
                  <input type="hidden" name="id" value={c.id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Campo rotulo="Nome" nome="nome" defaultValue={c.nome} required />
                    <Campo rotulo="Nome fantasia" nome="fantasia" defaultValue={c.fantasia ?? ''} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
                    <Escolha
                      rotulo="Tipo"
                      nome="tipoPessoa"
                      defaultValue={c.tipoPessoa ?? ''}
                      opcoes={[
                        { valor: '', texto: 'Não informado' },
                        { valor: 'pj', texto: 'Pessoa jurídica' },
                        { valor: 'pf', texto: 'Pessoa física' },
                      ]}
                    />
                    <Campo rotulo="CNPJ" nome="cnpj" defaultValue={c.cnpj ? formatarCnpj(c.cnpj) : ''} inputMode="numeric" placeholder="00.000.000/0000-00" />
                  </div>
                  <Campo rotulo="Razão social" nome="razaoSocial" defaultValue={c.razaoSocial ?? ''} />
                  <Campo rotulo="Endereço" nome="endereco" defaultValue={c.endereco ?? ''} placeholder="Rua, número, bairro" />
                  <div className="grid gap-4 sm:grid-cols-[1fr_6rem_10rem]">
                    <Campo rotulo="Cidade" nome="cidade" defaultValue={c.cidade ?? ''} />
                    <Campo rotulo="UF" nome="uf" defaultValue={c.uf ?? ''} maxLength={2} className="campo uppercase" />
                    <Campo
                      rotulo="Capacidade"
                      nome="capacidade"
                      defaultValue={c.capacidade?.toLocaleString('pt-BR') ?? ''}
                      inputMode="numeric"
                      ajuda={faixa ? `Faixa: ${faixa}` : 'Pessoas'}
                    />
                  </div>
                  <fieldset>
                    <legend className="rotulo">Dias de funcionamento</legend>
                    <div className="flex flex-wrap gap-2">
                      {DIAS_SEMANA.map((d) => (
                        <label key={d.valor} className="flex items-center gap-2 rounded-xl border border-borda px-3 py-2">
                          <input type="checkbox" name="dias" value={d.valor} defaultChecked={c.diasFuncionamento.includes(d.valor)} className="size-5" />
                          {d.texto}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="block">
                    <span className="rotulo">Observações</span>
                    <textarea name="observacoes" defaultValue={c.observacoes ?? ''} rows={3} className="campo py-2" />
                  </label>
                </Formulario>
              </div>
            ) : (
              <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {(
                  [
                    ['CNPJ', c.cnpj && formatarCnpj(c.cnpj)],
                    ['Razão social', c.razaoSocial],
                    ['Endereço', local],
                    ['Capacidade', c.capacidade && `${c.capacidade.toLocaleString('pt-BR')} (${faixa})`],
                    ['Funciona', DIAS_SEMANA.filter((d) => c.diasFuncionamento.includes(d.valor)).map((d) => d.texto).join(', ')],
                    ['Observações', c.observacoes],
                  ] as [string, string | null][]
                )
                  .filter(([, v]) => v)
                  .map(([r, v]) => (
                    <div key={r}>
                      <dt className="text-sm text-texto-suave">{r}</dt>
                      <dd className="font-semibold">{v}</dd>
                    </div>
                  ))}
              </dl>
            )}
          </section>

          <section className="painel" aria-labelledby="t-negociacoes">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="t-negociacoes" className="text-xl font-bold">
                Negociações
              </h2>
              {editar && (
                <Link href={`/crm/funil?cliente=${c.id}`} className="botao-secundario">
                  Nova negociação
                </Link>
              )}
            </div>
            {negociacoes.length === 0 ? (
              <p className="mt-2 text-texto-suave">Nenhuma negociação com este cliente.</p>
            ) : (
              <ul className="mt-3 divide-y divide-borda">
                {negociacoes.map((n) => (
                  <li key={n.id}>
                    <Link href={`/crm/negociacao/${n.id}`} className="grid gap-1 py-2 hover:underline sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
                      <span className="font-semibold">
                        {n.titulo}
                        {n.dataDesejada && <span className="font-normal text-texto-suave"> · {dataBR(n.dataDesejada)}</span>}
                      </span>
                      <span className="text-sm">{ETAPAS.find((e) => e.valor === n.etapa)?.texto}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="painel" aria-labelledby="t-shows">
            <h2 id="t-shows" className="text-xl font-bold">
              Histórico de shows
            </h2>
            {f.shows.length === 0 ? (
              <p className="mt-2 text-texto-suave">Nenhum show com este cliente ainda. Escolha o cliente no campo “Contratante” do show.</p>
            ) : (
              <ul className="mt-3 divide-y divide-borda">
                {f.shows.map((s) => (
                  <li key={s.id}>
                    <Link href={`/eventos/${s.id}`} className="grid gap-1 py-2 hover:underline sm:grid-cols-[6rem_1fr_auto] sm:items-center sm:gap-4">
                      <span className="text-sm text-texto-suave">{dataBR(s.data)}</span>
                      <span className="font-semibold">
                        {s.nome} <span className="font-normal text-texto-suave">· {s.cidade}</span>
                      </span>
                      <span className="flex items-center gap-3">
                        {s.cacheCentavos != null && <Valor centavos={s.cacheCentavos} className="font-semibold" />}
                        <SeloEvento status={s.status} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-4">
          <section className="painel" aria-labelledby="t-completude">
            <h2 id="t-completude" className="text-lg font-bold">
              Cadastro {f.completude.percentual}% completo
            </h2>
            <div className="mt-2">
              <BarraCompletude percentual={f.completude.percentual} />
            </div>
            {f.completude.faltam.length > 0 && (
              <>
                <p className="mt-3 text-sm font-semibold">Falta:</p>
                <ul className="mt-1 list-disc pl-5 text-sm text-texto-suave">
                  {f.completude.faltam.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </>
            )}
            {f.ultimoShow && <p className="mt-3 text-sm">Último show confirmado: {dataBR(f.ultimoShow)}</p>}
          </section>

          <section className="painel" aria-labelledby="t-parceria">
            <h2 id="t-parceria" className="text-lg font-bold">
              Parceria
            </h2>
            <p className="ajuda">Casa parceira: meta de três datas por ano, com 2 a 3 meses entre elas. Aparece em CRM › Reativação.</p>
            <p className="mt-2 font-semibold">{c.parceria ? 'É parceria' : 'Não é parceria'}</p>
            {editar && (
              <Formulario
                acao={marcarParceriaAcao}
                rotulo={c.parceria ? 'Deixar de ser parceria' : 'Marcar como parceria'}
                rotuloEnviando="Salvando…"
                variante="secundario"
                limparAoSalvar={false}
                className="mt-2 grid gap-2"
              >
                <input type="hidden" name="clienteId" value={c.id} />
                <input type="hidden" name="parceria" value={c.parceria ? 'nao' : 'sim'} />
              </Formulario>
            )}
          </section>

          <section className="painel" aria-labelledby="t-contratos">
            <h2 id="t-contratos" className="text-lg font-bold">
              Contratos
            </h2>
            {contratos.length === 0 ? (
              <p className="mt-1 text-sm text-texto-suave">Nenhum contrato gerado.</p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {contratos.map((k) => (
                  <li key={k.id} className="border-t border-borda pt-2">
                    <a href={`/crm/contrato/${k.id}`} className="font-semibold underline">
                      {k.showNome} · versão {k.versao}
                    </a>
                    <span className="block text-sm text-texto-suave">Show em {dataBR(k.showData)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {posVendas.length > 0 && (
            <section className="painel" aria-labelledby="t-retornos">
              <h2 id="t-retornos" className="text-lg font-bold">
                Pós-venda
              </h2>
              <ul className="mt-2 grid gap-2">
                {posVendas.map((p) => (
                  <li key={p.id} className="border-t border-borda pt-2">
                    <Link href={`/eventos/${p.eventoId}`} className="font-semibold underline">
                      {p.showNome} · {dataBR(p.showData)}
                    </Link>
                    {p.nota != null && <span className="block text-sm">Nota {p.nota} de 5</span>}
                    <p className="text-sm">{p.feedback}</p>
                    {p.proximaDataSugerida && <p className="text-sm text-texto-suave">Próxima data sugerida: {dataBR(p.proximaDataSugerida)}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {local && (
            <section className="painel" aria-label="Como chegar">
              <a href={linkWaze(local)} target="_blank" rel="noopener noreferrer" className="botao-secundario w-full">
                Abrir no Waze
              </a>
            </section>
          )}

          <section className="painel" aria-labelledby="t-receita">
            <h2 id="t-receita" className="text-lg font-bold">
              Dados da Receita
            </h2>
            {c.consultaCnpjEm ? (
              <dl className="mt-2 grid gap-2 text-sm">
                {(
                  [
                    ['Situação', c.situacaoCadastral],
                    ['Atividade principal', c.atividadePrincipal],
                    ['Abertura', c.dataAbertura && dataBR(c.dataAbertura)],
                    ['Consultado em', c.consultaCnpjEm.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })],
                  ] as [string, string | null][]
                )
                  .filter(([, v]) => v)
                  .map(([r, v]) => (
                    <div key={r}>
                      <dt className="text-texto-suave">{r}</dt>
                      <dd className={`font-semibold ${r === 'Situação' && v !== 'ATIVA' ? 'text-vermelho' : ''}`}>{v}</dd>
                    </div>
                  ))}
              </dl>
            ) : (
              <p className="mt-2 text-sm text-texto-suave">
                {c.cnpj ? 'Ainda não consultado.' : 'Informe o CNPJ no cadastro para consultar.'}
              </p>
            )}
            {editar && c.cnpj && (
              <div className="mt-3">
                <Formulario acao={consultarCnpjAcao} rotulo="Consultar CNPJ na Receita" rotuloEnviando="Consultando…" variante="secundario">
                  <input type="hidden" name="id" value={c.id} />
                </Formulario>
                <p className="ajuda">Só o CNPJ é enviado (BrasilAPI). Endereço e cidade só são preenchidos se estiverem vazios.</p>
              </div>
            )}
          </section>

          <section className="painel" aria-labelledby="t-etiquetas">
            <h2 id="t-etiquetas" className="text-lg font-bold">
              Etiquetas
            </h2>
            {f.etiquetas.length > 0 ? (
              <p className="mt-2 flex flex-wrap gap-1">
                {f.etiquetas.map((e) => (
                  <Etiqueta key={e.id} nome={e.nome} cor={e.cor} />
                ))}
              </p>
            ) : (
              <p className="mt-2 text-sm text-texto-suave">Nenhuma etiqueta.</p>
            )}
            {editar && (
              <details className="mt-3">
                <summary className="cursor-pointer font-semibold">Escolher etiquetas</summary>
                <div className="mt-3">
                  <Formulario acao={definirEtiquetasAcao} rotulo="Salvar etiquetas" limparAoSalvar={false}>
                    <input type="hidden" name="clienteId" value={c.id} />
                    {grupos
                      .filter((g) => g.etiquetas.length)
                      .map((g) => (
                        <fieldset key={g.grupo}>
                          <legend className="rotulo">{g.titulo}</legend>
                          <div className="flex flex-wrap gap-2">
                            {g.etiquetas.map((e) => (
                              <label key={e.id} className="flex items-center gap-2 text-sm">
                                <input type="checkbox" name="etiquetas" value={e.id} defaultChecked={marcadas.has(e.id)} className="size-5" />
                                <Etiqueta nome={e.nome} cor={e.cor} />
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ))}
                  </Formulario>
                  <p className="ajuda">
                    Falta alguma? Crie em <Link href="/crm/etiquetas" className="underline">Etiquetas</Link>.
                  </p>
                </div>
              </details>
            )}
          </section>

          {admin && (
            <section className="painel" aria-labelledby="t-carteira">
              <h2 id="t-carteira" className="text-lg font-bold">
                Carteira
              </h2>
              <p className="mt-1 text-sm">
                Hoje com <strong>{f.carteiraNome}</strong>.
              </p>
              <div className="mt-3">
                <Formulario acao={transferirCarteiraAcao} rotulo="Transferir cliente" rotuloEnviando="Transferindo…" variante="secundario">
                  <input type="hidden" name="clienteId" value={c.id} />
                  <Escolha
                    rotulo="Para"
                    nome="para"
                    required
                    defaultValue=""
                    opcoes={[{ valor: '', texto: 'Escolha a pessoa' }, ...pessoas.filter((p) => p.id !== c.carteiraVendedorId).map((p) => ({ valor: p.id, texto: p.nome }))]}
                  />
                  <Campo rotulo="Motivo" nome="motivo" required placeholder="Ex.: vendedor saiu da agência" />
                </Formulario>
              </div>
              {f.transferencias.length > 0 && (
                <ul className="mt-3 grid gap-2 text-sm">
                  {f.transferencias.map((t, i) => (
                    <li key={i} className="border-t border-borda pt-2">
                      {t.em.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}: de {t.de} para {t.para}, por {t.por}. Motivo: {t.motivo}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {editar && (
            <section className="painel" aria-labelledby="t-apagar">
              <h2 id="t-apagar" className="text-lg font-bold">
                Apagar cliente
              </h2>
              <p className="ajuda mb-3 mt-1">Para o cadastro feito errado ou duplicado. Vai para a Lixeira e dá para desfazer.</p>
              <BotaoApagar
                tipo="cliente"
                id={c.id}
                voltarPara="/crm"
                confirmar={{
                  titulo: 'Apagar este cliente?',
                  texto: (
                    <p>
                      <strong>{c.nome}</strong> vai para a Lixeira junto com as negociações dele
                      {negociacoes.length > 0 && ` (${negociacoes.length})`}. Cliente com show na agenda não pode ser apagado.
                    </p>
                  ),
                }}
              />
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
