import type { Metadata } from 'next';
import Link from 'next/link';
import { dataHora, tem } from '@djboss/core';
import {
  BANCOS_PLANEJADOS,
  cartoesNaoCadastrados,
  listarCaixas,
  listarCartoes,
  listarCategorias,
  listarConexoes,
  listarContas,
  listarTransacoes,
  tiposDoEscopo,
  type TransacaoParaConferir,
} from '@djboss/financeiro';
import { integracoesConfiguradas } from '@djboss/financeiro/bancos';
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
  sincronizarAcao,
} from './acoes';

export const metadata: Metadata = { title: 'Bancos' };

const NOME_PROVEDOR = { pluggy: 'Open Finance (Pluggy)', sicredi_pj: 'API Sicredi PJ', inter_pj: 'API Inter Empresas', ofx: 'Arquivo OFX' } as const;

export default async function PaginaBancos() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const escopo = await escopoAtual();
  const configuradas = integracoesConfiguradas();
  const [conexoes, pendentes, cartoesVistos, caixas, todasContas, todosCartoes, categorias] = await Promise.all([
    listarConexoes(db(), acesso, escopo),
    listarTransacoes(db(), acesso, { escopo, classe: 'todas' }),
    cartoesNaoCadastrados(db(), acesso, escopo),
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
    listarCartoes(db(), acesso),
    listarCategorias(db(), acesso, escopo),
  ]);
  const doEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const contas = todasContas.filter((c) => doEscopo.has(c.caixaId));
  const cartoes = todosCartoes.filter((c) => doEscopo.has(c.caixaId));
  const planejados = BANCOS_PLANEJADOS.filter((b) => b.escopo === escopo);

  const aConferir = pendentes.filter((t) => !t.lancamentoId && (t.classe === 'pendente' || t.classe === 'compra_cartao'));
  const automaticos = pendentes.filter((t) => !t.lancamentoId && (t.classe === 'pagamento_fatura' || t.classe === 'ignorada'));
  const resolvidos = pendentes.filter((t) => t.lancamentoId).slice(0, 30);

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
                <Escolha rotulo="Categoria" nome="categoriaId" opcoes={opcoesCategoria(receita)} required />
                {t.classe === 'compra_cartao' && !t.cartaoId && (
                  <Escolha
                    rotulo="Cartão"
                    nome="cartaoId"
                    required
                    opcoes={[{ valor: '', texto: 'Escolha o cartão' }, ...cartoes.map((k) => ({ valor: k.id, texto: k.apelido }))]}
                  />
                )}
                <Campo rotulo="Descrição (opcional)" nome="descricao" defaultValue={t.descricao} maxLength={200} />
              </Formulario>
            </details>
            <Formulario acao={ignorarAcao} rotulo="Ignorar" variante="secundario" className="contents">
              <input type="hidden" name="id" value={t.id} />
            </Formulario>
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
                {conexoes.map((c) => (
                  <li key={c.id} className="py-2">
                    <p className="font-semibold">
                      {c.nome} <span className="text-sm font-normal text-texto-suave">· {NOME_PROVEDOR[c.provedor]}</span>
                    </p>
                    <p className="text-sm text-texto-suave">
                      {c.ultimaSincronizacao ? `Última busca: ${dataHora(c.ultimaSincronizacao)}` : 'Ainda não buscou movimentos.'}
                    </p>
                    {c.ultimoErro && <p className="text-sm text-vermelho">Erro na última busca: {c.ultimoErro}</p>}
                    {podeEditar && (
                      <div className="mt-2 flex flex-wrap gap-3">
                        <Formulario acao={sincronizarAcao} rotulo="Buscar movimentos (90 dias)" variante="secundario" limparAoSalvar={false}>
                          <input type="hidden" name="id" value={c.id} />
                        </Formulario>
                        <Formulario acao={desligarConexaoAcao} rotulo="Desligar" variante="perigo">
                          <input type="hidden" name="id" value={c.id} />
                        </Formulario>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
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

            <details className="painel">
              <summary className="cursor-pointer text-xl font-bold">Nova conexão automática</summary>
              <Formulario acao={criarConexaoAcao} rotulo="Salvar conexão" className="mt-3 grid gap-3">
                <Escolha
                  rotulo="Tipo"
                  nome="provedor"
                  opcoes={
                    escopo === 'pf'
                      ? [{ valor: 'pluggy', texto: 'Open Finance (Pluggy): Sicredi, Nubank, Inter' }]
                      : [
                          { valor: 'inter_pj', texto: 'API Inter Empresas' },
                          { valor: 'sicredi_pj', texto: 'API Sicredi PJ' },
                          { valor: 'pluggy', texto: 'Open Finance (Pluggy)' },
                        ]
                  }
                />
                <Campo rotulo="Nome" nome="nome" required maxLength={80} placeholder={escopo === 'pf' ? 'Ex.: Nubank pessoal' : 'Ex.: Inter Empresas'} />
                <Campo
                  rotulo="Id do item na Pluggy (só para Open Finance)"
                  nome="idExterno"
                  maxLength={200}
                  ajuda="Aparece depois que você autoriza o banco no Pluggy Connect. Não é senha."
                />
                <Escolha
                  rotulo="Conta do app que recebe os movimentos"
                  nome="contaId"
                  opcoes={[{ valor: '', texto: 'Não informar' }, ...contas.map((c) => ({ valor: c.id, texto: c.apelido }))]}
                />
                <p className="ajuda">As chaves de acesso (Pluggy, Inter, Sicredi) ficam só nas variáveis de ambiente do servidor, nunca nesta tela.</p>
              </Formulario>
            </details>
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
              <li key={t.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="mr-2 text-texto-suave">{dataBR(t.data)}</span>
                  {t.descricao}
                  <span className="block text-texto-suave">
                    {t.lancamentoId
                      ? 'Lançado'
                      : t.classe === 'pagamento_fatura'
                        ? 'Pagamento de fatura: não entra como despesa'
                        : 'Ignorado'}
                  </span>
                </span>
                <Valor centavos={Math.abs(t.valorCentavos)} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
