import type { Metadata } from 'next';
import Link from 'next/link';
import { dataHora, tem } from '@djboss/core';
import {
  BANCOS_PLANEJADOS,
  cartoesNaoCadastrados,
  diasAvisoConsentimento,
  hojeEmSaoPaulo,
  listarCaixas,
  listarCartoes,
  listarCategorias,
  listarConexoes,
  listarContas,
  listarTransacoes,
  situacaoConsentimento,
  tiposDoEscopo,
  termoSugerido,
  type TransacaoParaConferir,
} from '@djboss/financeiro';
import { integracoesConfiguradas } from '@djboss/financeiro/bancos';
import { AutorizarBanco } from './autorizar-banco';
import { ExtratoCsv } from './extrato-csv';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';
import {
  conciliarAcao,
  criarConexaoAcao,
  desligarConexaoAcao,
  ignorarAcao,
  importarOfxAcao,
  lancarTransacaoAcao,
  ligarCartoesAcao,
  sempreUsarCategoriaAcao,
  sincronizarAcao,
  splitTransacaoAcao,
} from './acoes';

export const metadata: Metadata = { title: 'Bancos' };

const NOME_PROVEDOR = {
  pluggy: 'Open Finance (Pluggy)',
  sicredi_pj: 'API Sicredi PJ',
  inter_pj: 'API Inter Empresas',
  ofx: 'Arquivo OFX',
  csv: 'Arquivo CSV',
} as const;

export default async function PaginaBancos() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const escopo = await escopoAtual();
  const configuradas = integracoesConfiguradas();
  const hoje = hojeEmSaoPaulo();
  const sandbox = process.env.PLUGGY_SANDBOX === '1';
  const [conexoes, pendentes, cartoesVistos, caixas, todasContas, todosCartoes, categorias, diasAviso] = await Promise.all([
    listarConexoes(db(), acesso, escopo),
    listarTransacoes(db(), acesso, { escopo, classe: 'todas' }),
    cartoesNaoCadastrados(db(), acesso, escopo),
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
    listarCartoes(db(), acesso),
    listarCategorias(db(), acesso, escopo),
    diasAvisoConsentimento(db()),
  ]);
  const consentimento = (c: (typeof conexoes)[number]) => situacaoConsentimento(c.consentimentoExpiraEm, hoje, diasAviso);
  const alertasConsentimento = conexoes.filter((c) => ['vencendo', 'vencido'].includes(consentimento(c).situacao));
  const doEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const contas = todasContas.filter((c) => doEscopo.has(c.caixaId));
  const cartoes = todosCartoes.filter((c) => doEscopo.has(c.caixaId));
  const planejados = BANCOS_PLANEJADOS.filter((b) => b.escopo === escopo);

  const aConferir = pendentes.filter((t) => !t.lancamentoId && !t.repasseId && (t.classe === 'pendente' || t.classe === 'compra_cartao'));
  const automaticos = pendentes.filter((t) => !t.lancamentoId && !t.repasseId && (t.classe === 'pagamento_fatura' || t.classe === 'ignorada'));
  const resolvidos = pendentes.filter((t) => t.lancamentoId || t.repasseId).slice(0, 30);

  // Compras de cartão agrupadas por cartão (cada uma vai para a fatura certa ao lançar).
  const comprasPorCartao = new Map<string, TransacaoParaConferir[]>();
  const contaCorrente: TransacaoParaConferir[] = [];
  for (const t of aConferir) {
    if (t.classe === 'compra_cartao') {
      const chave = t.cartaoApelido ?? (t.finalCartao ? `Cartão final ${t.finalCartao} (não cadastrado)` : 'Cartão não identificado');
      comprasPorCartao.set(chave, [...(comprasPorCartao.get(chave) ?? []), t]);
    } else contaCorrente.push(t);
  }

  const opcoesCategoria = (receita: boolean) => [
    { valor: '', texto: 'Escolha a categoria' },
    ...categorias.filter((c) => c.tipo === (receita ? 'receita' : 'despesa')).map((c) => ({ valor: c.id, texto: c.nome })),
  ];

  function Movimento({ t }: { t: TransacaoParaConferir }) {
    const receita = t.valorCentavos > 0 && t.classe !== 'compra_cartao';
    return (
      <li className="py-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0">
            <span className="mr-2 text-sm text-texto-suave">{dataBR(t.data)}</span>
            <span className="font-semibold">{t.descricao}</span>
            {t.parcelaNumero && <span className="text-sm text-texto-suave"> · parcela {t.parcelaNumero}/{t.parcelaTotal}</span>}
          </p>
          <Valor centavos={Math.abs(t.valorCentavos)} className={`shrink-0 font-semibold ${receita ? 'text-verde' : ''}`} />
        </div>
        {podeEditar && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {t.sugestao && (
              <Formulario acao={conciliarAcao} rotulo={`É o lançamento "${t.sugestao.descricao}" (${dataBR(t.sugestao.vencimento)})`} variante="secundario" className="contents">
                <input type="hidden" name="id" value={t.id} />
                <input type="hidden" name="lancamentoId" value={t.sugestao.id} />
              </Formulario>
            )}
            <details className="w-full sm:w-auto">
              <summary className="cursor-pointer font-semibold underline">{t.sugestao ? 'É outro: lançar' : 'Lançar'}</summary>
              <Formulario acao={lancarTransacaoAcao} rotulo={t.classe === 'compra_cartao' ? 'Lançar na fatura' : 'Lançar como pago'} className="mt-2 grid max-w-md gap-3">
                <input type="hidden" name="id" value={t.id} />
                {t.regra && (
                  <>
                    <input type="hidden" name="regraCategoriaId" value={t.regra.categoriaId} />
                    <input type="hidden" name="regraSubcategoriaId" value={t.regra.subcategoriaId ?? ''} />
                  </>
                )}
                <Escolha
                  rotulo="Categoria"
                  nome="categoriaId"
                  opcoes={opcoesCategoria(receita)}
                  defaultValue={t.regra?.categoriaId ?? ''}
                  ajuda={t.regra ? 'Escolhida por uma regra sua (aba Regras).' : undefined}
                  required
                />
                {t.classe === 'compra_cartao' && !t.cartaoId && (
                  <Escolha
                    rotulo="Cartão"
                    nome="cartaoId"
                    required
                    opcoes={[{ valor: '', texto: 'Escolha o cartão' }, ...cartoes.map((k) => ({ valor: k.id, texto: k.apelido }))]}
                  />
                )}
                <Campo rotulo="Descrição (opcional)" nome="descricao" defaultValue={t.descricao} maxLength={200} />
                {termoSugerido(t.descricao) && (
                  <div className="grid min-w-0 gap-2 rounded-xl border border-borda p-3">
                    <label className="flex min-w-0 items-start gap-2">
                      <input type="checkbox" name="sempreUsar" className="mt-1 size-5 shrink-0" />
                      <span className="min-w-0 break-words font-semibold">Sempre usar esta categoria</span>
                    </label>
                    <Campo
                      rotulo="Quando a descrição tiver o texto"
                      nome="textoRegra"
                      defaultValue={termoSugerido(t.descricao)}
                      maxLength={100}
                      ajuda="Só vale se a caixa acima estiver marcada. Sem diferença de maiúsculas e acentos."
                    />
                  </div>
                )}
              </Formulario>
            </details>
            <Formulario acao={ignorarAcao} rotulo="Ignorar" variante="secundario" className="contents">
              <input type="hidden" name="id" value={t.id} />
            </Formulario>
            <details className="w-full">
              <summary className="cursor-pointer font-semibold underline">Dividir em partes</summary>
              <Formulario acao={splitTransacaoAcao} rotulo="Confirmar divisão" className="mt-2 grid gap-3 max-w-xl">
                <input type="hidden" name="id" value={t.id} />
                <p className="text-xs text-texto-suave">Parte 1</p>
                <Campo rotulo="Valor (R$)" nome="valor" defaultValue={(Math.abs(t.valorCentavos) / 2 / 100).toFixed(2)} required />
                <Escolha rotulo="Categoria" nome="categoriaId" opcoes={opcoesCategoria(receita)} required />
                <p className="text-xs text-texto-suave">Parte 2</p>
                <Campo rotulo="Valor (R$)" nome="valor" defaultValue={(Math.abs(t.valorCentavos) / 2 / 100).toFixed(2)} required />
                <Escolha rotulo="Categoria" nome="categoriaId" opcoes={opcoesCategoria(receita)} required />
              </Formulario>
            </details>
          </div>
        )}
      </li>
    );
  }

  return (
    <>
      <CabecalhoPagina
        titulo={`Bancos e cartões · ${escopo.toUpperCase()}`}
        ajuda="Os movimentos dos bancos entram aqui para você conferir: nada vira lançamento sem a sua confirmação. Compras no cartão vão para a fatura do cartão; o pagamento da fatura nunca entra como despesa. O app não guarda senha de banco."
      />

      {alertasConsentimento.length > 0 && (
        <div role="status" className="mb-6 grid gap-2 rounded-2xl border-2 border-amarelo/70 bg-amarelo/10 p-4">
          {alertasConsentimento.map((c) => {
            const s = consentimento(c);
            return (
              <p key={c.id} className={s.situacao === 'vencido' ? 'font-semibold text-vermelho' : 'font-semibold'}>
                {s.situacao === 'vencido'
                  ? `${c.nome}: autorização vencida em ${dataBR(c.consentimentoExpiraEm!)}. A busca está pausada; os movimentos já importados continuam aqui. Renove abaixo.`
                  : `${c.nome}: a autorização vence ${s.dias === 0 ? 'hoje' : `em ${s.dias} dia${s.dias === 1 ? '' : 's'}`} (${dataBR(c.consentimentoExpiraEm!)}). Renove abaixo para a busca não parar.`}
              </p>
            );
          })}
        </div>
      )}

      <section className="mb-8 grid gap-4 lg:grid-cols-2" aria-label="Conexões">
        <div className="painel">
          <h2 className="text-xl font-bold">Bancos deste caixa</h2>
          <ul className="mt-2 divide-y divide-borda">
            {planejados.map((b) => {
              const pronto = configuradas[b.provedor];
              return (
                <li key={b.banco} className="flex items-baseline justify-between gap-3 py-2">
                  <span>
                    <span className="font-semibold">{b.banco}</span>
                    <span className="block text-sm text-texto-suave">{b.como}</span>
                  </span>
                  <span className={`shrink-0 text-sm font-semibold ${pronto ? 'text-verde' : 'text-amarelo'}`}>
                    {b.provedor === 'ofx' ? 'Pronto' : pronto ? 'Chaves configuradas' : 'Falta configurar'}
                  </span>
                </li>
              );
            })}
          </ul>
          {conexoes.length > 0 && (
            <>
              <h3 className="mt-4 font-bold">Conexões ativas</h3>
              <ul className="mt-1 divide-y divide-borda">
                {conexoes.map((c) => {
                  const s = consentimento(c);
                  return (
                    <li key={c.id} className="py-2">
                      <p className="font-semibold">
                        {c.nome} <span className="text-sm font-normal text-texto-suave">· {NOME_PROVEDOR[c.provedor]}</span>
                      </p>
                      <p className="text-sm text-texto-suave">
                        {c.ultimaSincronizacao ? `Última busca: ${dataHora(c.ultimaSincronizacao)}` : 'Ainda não buscou movimentos.'}
                        {c.provedor === 'pluggy' && (
                          <span
                            className={`block ${s.situacao === 'vencido' ? 'font-semibold text-vermelho' : s.situacao === 'vencendo' ? 'font-semibold text-amarelo' : ''}`}
                          >
                            {s.situacao === 'sem_validade'
                              ? 'Autorização sem data de validade.'
                              : s.situacao === 'vencido'
                                ? `Autorização vencida em ${dataBR(c.consentimentoExpiraEm!)}: busca pausada.`
                                : `Autorização válida até ${dataBR(c.consentimentoExpiraEm!)}.`}
                          </span>
                        )}
                      </p>
                      {c.ultimoErro && <p className="text-sm text-vermelho">Erro na última busca: {c.ultimoErro}</p>}
                      {podeEditar && (
                        <div className="mt-2 flex flex-wrap items-start gap-3">
                          {s.situacao !== 'vencido' && (
                            <Formulario acao={sincronizarAcao} rotulo="Buscar movimentos agora" variante="secundario" limparAoSalvar={false}>
                              <input type="hidden" name="id" value={c.id} />
                            </Formulario>
                          )}
                          {c.provedor === 'pluggy' && c.idExterno && (s.situacao === 'vencido' || s.situacao === 'vencendo') && (
                            <AutorizarBanco
                              itemId={c.idExterno}
                              rotulo="Renovar autorização"
                              diasAviso={diasAviso}
                              sandbox={sandbox}
                              configurada={configuradas.pluggy}
                            />
                          )}
                          <Formulario
                            acao={desligarConexaoAcao}
                            rotulo={c.provedor === 'pluggy' ? 'Desligar e revogar' : 'Desligar'}
                            variante="perigo"
                          >
                            <input type="hidden" name="id" value={c.id} />
                          </Formulario>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-texto-suave">
                A busca automática roda uma vez por dia, desde a última busca, quando a rotina diária estiver agendada no servidor.
              </p>
            </>
          )}
        </div>

        {podeEditar && (
          <div className="grid content-start gap-4">
            <div className="painel">
              <h2 className="text-xl font-bold">Importar arquivo OFX</h2>
              <p className="ajuda">No internet banking, exporte o extrato da conta ou a fatura do cartão em OFX e envie aqui. Pode enviar o mesmo período de novo: o que já entrou não duplica.</p>
              <Formulario acao={importarOfxAcao} rotulo="Ler arquivo" className="mt-3 grid gap-3">
                <label className="block">
                  <span className="rotulo">Arquivo OFX</span>
                  <input type="file" name="arquivo" accept=".ofx,.OFX,application/x-ofx,text/plain" required className="campo py-2" />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Escolha
                    rotulo="Conta (se for extrato)"
                    nome="contaId"
                    opcoes={[{ valor: '', texto: 'Não informar' }, ...contas.map((c) => ({ valor: c.id, texto: c.apelido }))]}
                  />
                  <Escolha
                    rotulo="Cartão (se for fatura)"
                    nome="cartaoId"
                    ajuda="Sem escolher, o app identifica pelo final do cartão."
                    opcoes={[{ valor: '', texto: 'Identificar pelo final' }, ...cartoes.map((c) => ({ valor: c.id, texto: c.apelido }))]}
                  />
                </div>
              </Formulario>
            </div>

            <div className="painel">
              <h2 className="text-xl font-bold">Autorizar banco (Open Finance)</h2>
              <p className="ajuda">
                {escopo === 'pf' ? 'Sicredi, Nubank e Inter da pessoa física.' : 'Bancos da empresa que entram pelo Open Finance.'} Você autoriza no
                ambiente do próprio banco; o app recebe só a permissão de leitura.
              </p>
              <div className="mt-3">
                <AutorizarBanco rotulo="Autorizar banco" diasAviso={diasAviso} sandbox={sandbox} configurada={configuradas.pluggy} />
              </div>
            </div>

            <details className="painel">
              <summary className="cursor-pointer text-xl font-bold">Extrato em CSV ou planilha</summary>
              <p className="ajuda mt-2">Para banco que não conecta nem exporta OFX. Você escolhe as colunas e vê a prévia antes de importar. O que já entrou não duplica.</p>
              <div className="mt-3">
                <ExtratoCsv contas={contas.map((c) => ({ id: c.id, apelido: c.apelido }))} />
              </div>
            </details>

            {escopo === 'pj' && (
              <details className="painel">
                <summary className="cursor-pointer text-xl font-bold">Nova conexão por API do banco (PJ)</summary>
                <Formulario acao={criarConexaoAcao} rotulo="Salvar conexão" className="mt-3 grid gap-3">
                  <Escolha
                    rotulo="Tipo"
                    nome="provedor"
                    opcoes={[
                      { valor: 'inter_pj', texto: 'API Inter Empresas' },
                      { valor: 'sicredi_pj', texto: 'API Sicredi PJ' },
                    ]}
                  />
                  <Campo rotulo="Nome" nome="nome" required maxLength={80} placeholder="Ex.: Inter Empresas" />
                  <Escolha
                    rotulo="Conta do app que recebe os movimentos"
                    nome="contaId"
                    opcoes={[{ valor: '', texto: 'Não informar' }, ...contas.map((c) => ({ valor: c.id, texto: c.apelido }))]}
                  />
                  <p className="ajuda">As chaves de acesso (Inter, Sicredi) ficam só nas variáveis de ambiente do servidor, nunca nesta tela.</p>
                </Formulario>
              </details>
            )}
          </div>
        )}
      </section>

      {cartoesVistos.length > 0 && (
        <div role="status" className="mb-6 rounded-2xl border-2 border-amarelo/70 bg-amarelo/10 p-4">
          <p className="font-semibold">Cartões encontrados nos extratos e ainda não cadastrados</p>
          <p className="text-sm text-texto-suave">
            {cartoesVistos.map((c) => `final ${c.final} (${c.compras} compra${c.compras === 1 ? '' : 's'})`).join(', ')}. Cadastre em{' '}
            <Link href="/financeiro/cadastros" className="font-semibold underline">
              Contas e cartões
            </Link>{' '}
            com o fechamento e o vencimento, e depois ligue as compras.
          </p>
          {podeEditar && cartoes.length > 0 && (
            <Formulario acao={ligarCartoesAcao} rotulo="Ligar compras aos cartões cadastrados" variante="secundario" className="mt-3">
              {cartoes.map((k) => (
                <input key={k.id} type="hidden" name="cartaoId" value={k.id} />
              ))}
            </Formulario>
          )}
        </div>
      )}

      <section aria-labelledby="conferir" className="mb-8">
        <h2 id="conferir" className="mb-3 text-2xl font-bold">
          Para conferir ({aConferir.length})
        </h2>
        {aConferir.length === 0 ? (
          <p className="painel text-texto-suave">Nada para conferir. Importe um arquivo ou busque os movimentos de uma conexão.</p>
        ) : (
          <div className="grid gap-4">
            {[...comprasPorCartao.entries()].map(([nome, lista]) => (
              <div key={nome} className="painel">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-lg font-bold">{nome}</h3>
                  <Valor centavos={lista.reduce((s, t) => s + Math.abs(t.valorCentavos), 0)} className="font-semibold" />
                </div>
                <p className="ajuda">Compras: ao lançar, cada uma entra na fatura deste cartão pelo fechamento cadastrado.</p>
                <ul className="divide-y divide-borda">
                  {lista.map((t) => (
                    <Movimento key={t.id} t={t} />
                  ))}
                </ul>
              </div>
            ))}
            {contaCorrente.length > 0 && (
              <div className="painel">
                <h3 className="text-lg font-bold">Conta corrente</h3>
                <ul className="divide-y divide-borda">
                  {contaCorrente.map((t) => (
                    <Movimento key={t.id} t={t} />
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {(automaticos.length > 0 || resolvidos.length > 0) && (
        <details className="painel">
          <summary className="cursor-pointer font-semibold">Separados automaticamente e já resolvidos</summary>
          <ul className="mt-2 divide-y divide-borda text-sm">
            {[...automaticos, ...resolvidos].map((t) => (
              <li key={t.id} className="flex flex-wrap items-baseline justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="mr-2 text-texto-suave">{dataBR(t.data)}</span>
                  {t.descricao}
                  <span className="block text-texto-suave">
                    {t.repasseId
                      ? 'Recebimento de quarta'
                      : t.lancamentoId
                      ? 'Lançado'
                      : t.classe === 'pagamento_fatura'
                        ? 'Pagamento de fatura: não entra como despesa'
                        : 'Ignorado'}
                  </span>
                </span>
                <Valor centavos={Math.abs(t.valorCentavos)} className="shrink-0" />
                {podeEditar && t.lancamentoId && !t.repasseId && termoSugerido(t.descricao) && (
                  <details className="mt-1 w-full">
                    <summary className="cursor-pointer font-semibold underline">Sempre usar esta categoria</summary>
                    <Formulario acao={sempreUsarCategoriaAcao} rotulo="Sempre usar esta categoria" classeBotao="whitespace-normal" className="mt-2 grid max-w-md min-w-0 gap-3">
                      <input type="hidden" name="id" value={t.id} />
                      <Campo
                        rotulo="Quando a descrição tiver o texto"
                        nome="texto"
                        defaultValue={termoSugerido(t.descricao)}
                        maxLength={100}
                        required
                        ajuda="Sem diferença de maiúsculas e acentos. Vale para os próximos movimentos, pedidos de cupom e lançamentos novos."
                      />
                    </Formulario>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
