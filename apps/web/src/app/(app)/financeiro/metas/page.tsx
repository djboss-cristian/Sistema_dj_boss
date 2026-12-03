import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { formatarReais, ICONES_META, lerPreferencia, listarMetas, nomeDoEscopo, simboloDoIcone } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { BotaoSaldos, Saldo } from '@/components/saldos';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { valorParaCampo } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { PREF_QUADRO_METAS } from '../abas';
import { criarMetaAcao, editarMetaAcao, quadroMetasNoPainelAcao, removerMetaAcao } from '../acoes-gerais';
import { Valor } from '../componentes';
import { Comemoracao } from './comemoracao';
import { QuadroConquistas } from './quadro';

export const metadata: Metadata = { title: 'Metas' };

function EscolherIcone({ atual = 'alvo' }: { atual?: string }) {
  return (
    <fieldset>
      <legend className="rotulo">Ícone</legend>
      <div className="flex flex-wrap gap-2">
        {ICONES_META.map((i) => (
          <label key={i.valor} className="cursor-pointer" title={i.texto}>
            <input type="radio" name="icone" value={i.valor} defaultChecked={i.valor === atual} className="peer sr-only" />
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-borda text-2xl peer-checked:border-2 peer-checked:border-couro peer-checked:bg-superficie-2 peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-dourado">
              <span aria-hidden>{i.simbolo}</span>
              <span className="sr-only">{i.texto}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default async function PaginaMetas() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const escopo = await escopoAtual();
  const [abertas, concluidas, noPainel] = await Promise.all([
    listarMetas(db(), acesso, { escopo, concluidas: false }),
    listarMetas(db(), acesso, { concluidas: true }),
    lerPreferencia(db(), acesso.usuarioId, PREF_QUADRO_METAS, false),
  ]);
  const paraComemorar = abertas.filter((m) => m.comemorar);
  const emAndamento = abertas.filter((m) => !m.concluidaEm);

  return (
    <>
      <CabecalhoPagina
        titulo={`Centro de Metas · ${escopo.toUpperCase()}`}
        ajuda={`Metas do caixa ${nomeDoEscopo(escopo).toLowerCase()}. O progresso vem de um valor que você atualiza ou do saldo realizado do caixa. Quando chega a 100%, a meta vai para o quadro de concluídas.`}
        acao={<BotaoSaldos />}
      />

      {paraComemorar.length > 0 && (
        <Comemoracao
          metas={paraComemorar.map((m) => ({ id: m.id, nome: m.nome, icone: m.icone, alvo: formatarReais(m.valorAlvoCentavos) }))}
        />
      )}

      {emAndamento.length === 0 ? (
        <p className="painel mb-6 text-texto-suave">Nenhuma meta em andamento neste caixa. Crie a primeira abaixo.</p>
      ) : (
        <ul className="mb-8 grid gap-4 md:grid-cols-2">
          {emAndamento.map((m) => (
            <li key={m.id} className="painel">
              <div className="flex items-start gap-4">
                <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-superficie-2 text-3xl">
                  {simboloDoIcone(m.icone)}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-bold">{m.nome}</h2>
                  <p className="text-sm text-texto-suave">
                    {m.fonte === 'saldo_escopo' ? <Saldo centavos={m.valorAtualCentavos} /> : <Valor centavos={m.valorAtualCentavos} />} de{' '}
                    <Valor centavos={m.valorAlvoCentavos} className="font-semibold text-texto" />
                    {m.fonte === 'saldo_escopo' && ' · pelo saldo do caixa'}
                  </p>
                </div>
                <p className="text-2xl font-bold tabular-nums">{m.percentual}%</p>
              </div>
              <div
                className="mt-4 h-3 overflow-hidden rounded-full bg-superficie-2"
                role="progressbar"
                aria-valuenow={m.percentual}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${m.percentual}% de ${m.nome}`}
              >
                <div
                  className={`h-full rounded-full ${m.percentual >= 80 ? 'bg-dourado' : 'bg-couro'} transition-[width] duration-700`}
                  style={{ width: `${m.percentual}%` }}
                />
              </div>
              {podeEditar && (
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <details>
                    <summary className="cursor-pointer font-semibold underline">Editar</summary>
                    <Formulario acao={editarMetaAcao} rotulo="Salvar meta" limparAoSalvar={false} className="mt-3 grid gap-3">
                      <input type="hidden" name="id" value={m.id} />
                      <Campo rotulo="Nome" nome="nome" defaultValue={m.nome} required maxLength={80} />
                      <Campo rotulo="Valor-alvo (R$)" nome="alvo" inputMode="decimal" defaultValue={valorParaCampo(m.valorAlvoCentavos)} required />
                      {m.fonte === 'manual' && (
                        <Campo rotulo="Quanto já tem (R$)" nome="atual" inputMode="decimal" defaultValue={valorParaCampo(m.valorAtualCentavos)} />
                      )}
                      <EscolherIcone atual={m.icone} />
                    </Formulario>
                  </details>
                  <details>
                    <summary className="cursor-pointer font-semibold text-vermelho underline">Remover</summary>
                    <Formulario acao={removerMetaAcao} rotulo="Remover meta" variante="perigo" className="mt-3 grid gap-2">
                      <input type="hidden" name="id" value={m.id} />
                    </Formulario>
                  </details>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {podeEditar && (
        <section className="painel mb-8 max-w-2xl" aria-labelledby="nova-meta">
          <h2 id="nova-meta" className="text-xl font-bold">
            Nova meta
          </h2>
          <Formulario acao={criarMetaAcao} rotulo="Criar meta" className="mt-3 grid gap-4">
            <input type="hidden" name="escopo" value={escopo} />
            <Campo rotulo="Nome" nome="nome" required maxLength={80} placeholder="Ex.: Caixa operacional de R$ 50 mil" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Valor-alvo (R$)" nome="alvo" inputMode="decimal" required placeholder="50.000,00" />
              <Escolha
                rotulo="Como medir o progresso"
                nome="fonte"
                opcoes={[
                  { valor: 'manual', texto: 'Eu informo quanto já tenho' },
                  { valor: 'saldo_escopo', texto: `Saldo do caixa ${escopo.toUpperCase()}` },
                ]}
              />
            </div>
            <Campo rotulo="Quanto já tem (R$, opcional)" nome="atual" inputMode="decimal" ajuda="Só vale quando você informa o progresso." />
            <EscolherIcone />
          </Formulario>
        </section>
      )}

      <section aria-labelledby="concluidas-titulo">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="concluidas-titulo" className="text-xl font-bold">
            Metas concluídas ({concluidas.length})
          </h2>
          <form action={quadroMetasNoPainelAcao}>
            <input type="hidden" name="mostrar" value={noPainel ? 'nao' : 'sim'} />
            <button type="submit" className="botao-secundario min-h-10 text-sm" aria-pressed={noPainel}>
              {noPainel ? 'Tirar do painel principal' : 'Mostrar no painel principal'}
            </button>
          </form>
        </div>
        <details>
          <summary className="cursor-pointer font-semibold underline">Abrir o quadro de metas concluídas</summary>
          <div className="mt-3">
            <QuadroConquistas metas={concluidas} />
          </div>
        </details>
      </section>
    </>
  );
}
