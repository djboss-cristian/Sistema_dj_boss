import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import {
  encaixeNoCaixa,
  LIMITE_ATENCAO,
  LIMITE_CABE,
  listarSimulacoesConsorcio,
  MESES_SOBRA,
  simularConsorcio,
  sobraMediaDoPj,
  type ResultadoConsorcio,
} from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR, mesCurto } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { removerSimulacaoAcao, salvarSimulacaoAcao } from '../acoes';
import { Bloco, primeiro } from '../partes';
import { CAMPOS, enderecoDaSimulacao, parametrosDoFormulario } from './formulario';

export const metadata: Metadata = { title: 'Simulador de consórcio' };

const ENCAIXE = {
  cabe: { texto: 'Cabe no caixa', icone: '✓', classe: 'border-verde/50 bg-verde/10' },
  atencao: { texto: 'Atenção: aperta o caixa', icone: '!', classe: 'border-amarelo/60 bg-amarelo/10' },
  nao_cabe: { texto: 'Não cabe no caixa', icone: '✕', classe: 'border-vermelho/50 bg-vermelho/10' },
} as const;

function Comparacao({ r }: { r: ResultadoConsorcio }) {
  const linhas = [
    { nome: 'Consórcio', parcela: r.parcelaInicialCentavos, total: r.custoTotalCentavos, alem: r.custoAlemDaCartaCentavos, nota: 'recebe a carta quando for contemplado' },
    {
      nome: `Financiamento (${String(r.parametros.jurosFinanciamentoMensal).replace('.', ',')}% ao mês)`,
      parcela: r.financiamento.parcelaCentavos,
      total: r.financiamento.custoTotalCentavos,
      alem: r.financiamento.custoAlemDaCartaCentavos,
      nota: 'recebe a van na hora',
    },
    {
      nome: 'Juntar na Reserva',
      parcela: r.reserva.depositoMensalCentavos,
      total: r.reserva.totalDepositadoCentavos,
      alem: -r.reserva.rendimentoCentavos,
      nota: 'compra só no fim do prazo',
    },
  ];

  const renderLinha = (l: typeof linhas[0]) => (
    <>
      <p className="font-semibold">{l.nome}</p>
      <p className="text-xs text-texto-suave">{l.nota}</p>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-texto-suave">Por mês</dt><dd className="font-semibold"><Valor centavos={l.parcela} /></dd></div>
        <div><dt className="text-texto-suave">Total pago</dt><dd className="font-semibold"><Valor centavos={l.total} /></dd></div>
        <div><dt className="text-texto-suave">Além do valor da van</dt><dd className="font-semibold">{l.alem < 0 ? <> <Valor centavos={-l.alem} /> <span className="font-normal text-texto-suave">de rendimento</span> </> : <Valor centavos={l.alem} />}</dd></div>
      </dl>
    </>
  );

  return (
    <>
      {/* Mobile: cards */}
      <ul className="grid gap-3 sm:hidden" aria-label="Comparação no mesmo prazo">
        {linhas.map((l) => (
          <li key={l.nome} className="painel border-t border-borda pt-2">
            {renderLinha(l)}
          </li>
        ))}
      </ul>

      {/* Desktop: tabela */}
      <section className="hidden painel overflow-x-auto p-0 sm:block">
        <table className="w-full min-w-[38rem] text-sm">
          <caption className="px-4 pt-4 text-left text-lg font-bold">Comparação no mesmo prazo</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="px-4 py-3 font-semibold">Opção</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Por mês</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Total pago</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Além do valor da van</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {linhas.map((l) => (
              <tr key={l.nome}>
                <th scope="row" className="px-4 py-3 text-left">
                  <span className="font-semibold">{l.nome}</span>
                  <span className="block text-xs font-normal text-texto-suave">{l.nota}</span>
                </th>
                <td className="px-3 py-3 text-right"><Valor centavos={l.parcela} /></td>
                <td className="px-3 py-3 text-right"><Valor centavos={l.total} /></td>
                <td className="px-4 py-3 text-right font-semibold">
                  {l.alem < 0 ? (
                    <> <Valor centavos={-l.alem} /> <span className="font-normal text-texto-suave">de rendimento</span> </>
                  ) : (
                    <Valor centavos={l.alem} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

export default async function PaginaConsorcio({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  await exigirModulo('relatorios');
  const sp = await searchParams;
  const valores = Object.fromEntries(CAMPOS.map((c) => [c, primeiro(sp[c]) ?? '']));
  const hoje = hojeEmSaoPaulo();
  const [sobra, salvas] = await Promise.all([sobraMediaDoPj(db(), acesso, hoje), listarSimulacoesConsorcio(db(), acesso)]);
  const podeSalvar = tem(acesso, 'financeiro', 'editar');

  let resultado: ResultadoConsorcio | null = null;
  let erro: string | null = null;
  if (valores.carta) {
    try {
      resultado = simularConsorcio(parametrosDoFormulario(new URLSearchParams(valores)));
    } catch (e) {
      erro = e instanceof Error ? e.message : 'Confira os dados da simulação.';
    }
  }
  const encaixe = resultado ? encaixeNoCaixa(resultado.parcelaInicialCentavos, sobra.mediaCentavos) : null;

  return (
    <>
      <CabecalhoPagina
        titulo="Simulador de consórcio"
        ajuda="Para a van: informe a carta, o prazo e as taxas. Só cálculo: nada é lançado no Financeiro."
      />

      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <section className="painel self-start" aria-labelledby="t-dados">
          <h2 id="t-dados" className="text-lg font-bold">
            Dados do consórcio
          </h2>
          <form method="get" className="mt-3 grid gap-3">
            <Campo rotulo="Carta de crédito (R$)" nome="carta" inputMode="decimal" required defaultValue={valores.carta} placeholder="200.000,00" />
            <Campo rotulo="Prazo (meses)" nome="prazo" inputMode="numeric" required defaultValue={valores.prazo} placeholder="60" />
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Taxa de administração (%)" nome="adm" inputMode="decimal" defaultValue={valores.adm} placeholder="15" ajuda="No prazo todo." />
              <Campo rotulo="Fundo de reserva (%)" nome="reserva" inputMode="decimal" defaultValue={valores.reserva} placeholder="2" ajuda="No prazo todo." />
              <Campo rotulo="Seguro (% ao mês)" nome="seguro" inputMode="decimal" defaultValue={valores.seguro} placeholder="0,05" ajuda="Sobre a carta." />
              <Campo rotulo="Reajuste anual (%)" nome="reajuste" inputMode="decimal" defaultValue={valores.reajuste} placeholder="5" />
            </div>
            <Campo rotulo="Lance (R$)" nome="lance" inputMode="decimal" defaultValue={valores.lance} placeholder="opcional" ajuda="Pago à vista; reduz as parcelas." />
            <h3 className="mt-2 font-semibold">Para comparar</h3>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Juros do financiamento (% ao mês)" nome="juros" inputMode="decimal" defaultValue={valores.juros} placeholder="1,5" />
              <Campo rotulo="Rendimento da Reserva (% ao mês)" nome="rendimento" inputMode="decimal" defaultValue={valores.rendimento} placeholder="0,8" />
            </div>
            <button type="submit" className="botao-principal">
              Simular
            </button>
          </form>
        </section>

        <div className="grid content-start gap-6">
          {erro && (
            <p role="alert" className="rounded-lg border border-vermelho/50 bg-vermelho/10 px-4 py-3 text-sm font-semibold">
              {erro}
            </p>
          )}
          {!resultado && !erro && (
            <p className="painel text-sm text-texto-suave">Preencha a carta e o prazo e toque em Simular. A parcela, o custo total e quanto ela ocupa do caixa PJ aparecem aqui.</p>
          )}

          {resultado && encaixe && (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Bloco rotulo="Parcela" valor={<Valor centavos={resultado.parcelaInicialCentavos} />} destaque>
                  {resultado.parcelaFinalCentavos !== resultado.parcelaInicialCentavos && (
                    <p className="text-sm text-texto-suave">
                      chega a <Valor centavos={resultado.parcelaFinalCentavos} /> no último ano
                    </p>
                  )}
                </Bloco>
                <Bloco rotulo="Custo total" valor={<Valor centavos={resultado.custoTotalCentavos} />}>
                  <p className="text-sm text-texto-suave">lance + todas as parcelas</p>
                </Bloco>
                <Bloco rotulo="Além do valor da carta" valor={<Valor centavos={resultado.custoAlemDaCartaCentavos} />} />
              </div>

              <section className={`painel ${ENCAIXE[encaixe.encaixe].classe}`} aria-labelledby="t-caixa">
                <h2 id="t-caixa" className="text-lg font-bold">
                  <span aria-hidden>{ENCAIXE[encaixe.encaixe].icone} </span>
                  {ENCAIXE[encaixe.encaixe].texto}
                </h2>
                <p className="mt-1 text-sm">
                  Sobra média do caixa PJ nos últimos {MESES_SOBRA} meses: <Valor centavos={sobra.mediaCentavos} className="font-semibold" />.{' '}
                  {encaixe.percentual == null
                    ? 'Sem sobra no período, a parcela não cabe.'
                    : `A parcela ocupa ${String(encaixe.percentual).replace('.', ',')}% dela`}
                  {encaixe.percentual != null &&
                    (encaixe.folgaCentavos >= 0 ? (
                      <>
                        {' '}e sobram <Valor centavos={encaixe.folgaCentavos} className="font-semibold" /> por mês.
                      </>
                    ) : (
                      <>
                        {' '}e faltariam <Valor centavos={-encaixe.folgaCentavos} className="font-semibold" /> por mês.
                      </>
                    ))}
                </p>
                <p className="ajuda mt-1">
                  Cabe até {LIMITE_CABE}% da sobra; de {LIMITE_CABE}% a {LIMITE_ATENCAO}%, atenção; acima disso, não cabe. Sobra = recebido menos pago no PJ, em cada mês fechado.
                </p>
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer font-semibold underline">Ver a sobra mês a mês</summary>
                  <ul className="mt-1">
                    {sobra.meses.map((m) => (
                      <li key={m.mes} className="flex justify-between gap-2 py-0.5">
                        <span>{mesCurto(m.mes)}</span>
                        <Valor centavos={m.resultadoCentavos} />
                      </li>
                    ))}
                  </ul>
                </details>
              </section>

              {resultado.porAno.length > 1 && resultado.parametros.reajusteAnual > 0 && (
                <section className="painel">
                  <h2 className="text-lg font-bold">Parcela com o reajuste de cada ano</h2>
                  <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                    {resultado.porAno.map((a) => (
                      <li key={a.ano} className="flex justify-between gap-2">
                        <span>
                          Ano {a.ano} <span className="text-texto-suave">({a.meses} meses)</span>
                        </span>
                        <Valor centavos={a.parcelaCentavos} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <Comparacao r={resultado} />

              {podeSalvar && (
                <section className="painel max-w-md">
                  <h2 className="text-lg font-bold">Salvar esta simulação</h2>
                  <Formulario acao={salvarSimulacaoAcao} rotulo="Salvar simulação" variante="secundario">
                    {CAMPOS.map((c) => (
                      <input key={c} type="hidden" name={c} value={valores[c]} />
                    ))}
                    <Campo rotulo="Nome" nome="nome" required maxLength={80} placeholder="Van 60 meses com lance" />
                  </Formulario>
                </section>
              )}
            </>
          )}

          <section className="painel" aria-labelledby="t-salvas">
            <h2 id="t-salvas" className="text-lg font-bold">
              Simulações salvas
            </h2>
            {salvas.length === 0 ? (
              <p className="mt-1 text-sm text-texto-suave">Nenhuma simulação salva.</p>
            ) : (
              <ul className="mt-2 divide-y divide-borda">
                {salvas.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <Link href={enderecoDaSimulacao(s)} className="font-semibold underline">
                        {s.nome}
                      </Link>
                      <span className="block text-xs text-texto-suave">
                        {s.criadoPorNome} · {dataBR(s.criadoEm.toISOString().slice(0, 10))}
                      </span>
                    </span>
                    {podeSalvar && (
                      <Formulario acao={removerSimulacaoAcao} rotulo="Remover" variante="secundario">
                        <input type="hidden" name="id" value={s.id} />
                      </Formulario>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
