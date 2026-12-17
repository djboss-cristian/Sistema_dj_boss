import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import {
  acoesDoPlano,
  calcularEvolucao,
  faixaDoScore,
  formatarReais,
  historicoSaude,
  hojeEmSaoPaulo,
  listarPlanos,
  listarScores,
  mediaMensal,
  nomeDoEscopo,
  registrarRetratoSaude,
  saudeDoCaixa,
} from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';
import { registrarScoreAcao, decidirAcaoSimples } from './acoes';

export const metadata: Metadata = { title: 'Saúde financeira e score' };
export const dynamic = 'force-dynamic';

const TENDENCIA = {
  melhorou: { texto: 'Melhorou', classe: 'text-verde' },
  piorou: { texto: 'Caiu', classe: 'text-vermelho' },
  estavel: { texto: 'Estável', classe: 'text-texto-suave' },
  semHistorico: { texto: 'Primeira consulta', classe: 'text-texto-suave' },
} as const;

/** Barra simples da evolução do score (sem biblioteca de gráfico). */
function Evolucao({ pontos, minima, maxima }: { pontos: { dataConsulta: string; pontuacao: number }[]; minima: number | null; maxima: number | null }) {
  const ordenados = [...pontos].sort((a, b) => a.dataConsulta.localeCompare(b.dataConsulta)).slice(-24);
  const lo = minima ?? Math.min(...ordenados.map((p) => p.pontuacao));
  const hi = maxima ?? Math.max(...ordenados.map((p) => p.pontuacao));
  const altura = (v: number) => (hi === lo ? 50 : 8 + ((v - lo) / (hi - lo)) * 92);
  return (
    <div className="mt-3 flex h-28 items-end gap-1" role="img" aria-label={`Evolução: ${ordenados.map((p) => `${dataBR(p.dataConsulta)} ${p.pontuacao}`).join('; ')}`}>
      {ordenados.map((p) => (
        <div key={p.dataConsulta} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${dataBR(p.dataConsulta)}: ${p.pontuacao}`}>
          <div className="w-full rounded-t bg-couro" style={{ height: `${altura(p.pontuacao)}%` }} />
          <span className="truncate text-[0.6rem] text-texto-suave">{p.dataConsulta.slice(5, 7)}/{p.dataConsulta.slice(2, 4)}</span>
        </div>
      ))}
    </div>
  );
}

function ScoreDoEscopo({
  escopo,
  scores,
  podeEditar,
}: {
  escopo: 'pj' | 'pf';
  scores: Awaited<ReturnType<typeof listarScores>>;
  podeEditar: boolean;
}) {
  const evo = calcularEvolucao(scores.map((s) => ({ dataConsulta: s.dataConsulta, pontuacao: s.pontuacao })));
  const ultimo = scores[0];
  const t = TENDENCIA[evo.tendencia];
  return (
    <section className="painel" aria-labelledby={`t-score-${escopo}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`t-score-${escopo}`} className="text-xl font-bold">
          Meu Score {escopo.toUpperCase()}
        </h2>
        {ultimo && <p className="text-sm text-texto-suave">Atualizado em {dataBR(ultimo.dataConsulta)}</p>}
      </div>
      {ultimo ? (
        <>
          <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-2">
            <p className="text-4xl font-bold tabular-nums">{ultimo.pontuacao}</p>
            <p className={`font-semibold ${t.classe}`}>
              {t.texto}
              {evo.variacao != null && (
                <span className="ml-1 font-normal text-texto-suave">
                  ({evo.variacao > 0 ? '+' : ''}
                  {evo.variacao} desde {dataBR(evo.anterior ? scores[1]!.dataConsulta : ultimo.dataConsulta)})
                </span>
              )}
            </p>
            <p className="text-sm text-texto-suave">
              Faixa: <strong className="text-texto">{faixaDoScore(ultimo.pontuacao, ultimo.escalaMinima, ultimo.escalaMaxima)}</strong>
              {ultimo.escalaMaxima != null && ` · escala ${ultimo.escalaMinima ?? 0}–${ultimo.escalaMaxima}`}
            </p>
          </div>
          <Evolucao pontos={scores.map((s) => ({ dataConsulta: s.dataConsulta, pontuacao: s.pontuacao }))} minima={ultimo.escalaMinima} maxima={ultimo.escalaMaxima} />
          <p className="mt-2 text-sm text-texto-suave">
            Menor {evo.menor} · maior {evo.maior} · {scores.length} consulta{scores.length === 1 ? '' : 's'} registrada{scores.length === 1 ? '' : 's'}.
          </p>
          {ultimo.informacoesOficiais && (
            <details className="mt-3">
              <summary className="cursor-pointer font-semibold underline">Informações da Serasa nesta consulta</summary>
              <p className="mt-2 whitespace-pre-line text-sm text-texto-suave">{ultimo.informacoesOficiais}</p>
            </details>
          )}
        </>
      ) : (
        <p className="mt-2 text-texto-suave">Nenhum score registrado. Consulte no canal oficial da Serasa e registre abaixo o número que aparecer.</p>
      )}

      {scores.length > 1 && (
        <details className="mt-3">
          <summary className="cursor-pointer font-semibold underline">Histórico ({scores.length})</summary>
          <ul className="mt-2 divide-y divide-borda text-sm">
            {scores.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {dataBR(s.dataConsulta)} · <strong>{s.pontuacao}</strong> · {s.fonte === 'integracao_oficial' ? 'integração oficial' : s.fonte === 'documento' ? 'documento' : 'manual'}
                  {s.fonteDetalhe ? ` (${s.fonteDetalhe})` : ''}
                </span>
                {s.observacoes && <span className="text-texto-suave">{s.observacoes}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {podeEditar && (
        <details className="mt-4 border-t border-borda pt-4">
          <summary className="cursor-pointer font-semibold underline">Registrar consulta {escopo.toUpperCase()}</summary>
          <p className="ajuda mt-1">O número vem da consulta oficial (app ou site da Serasa, com o seu login). O sistema guarda só o que você digitar: nunca senha nem acesso à sua conta.</p>
          <Formulario acao={registrarScoreAcao} rotulo="Salvar score" limparAoSalvar className="mt-3 grid gap-3">
            <input type="hidden" name="escopo" value={escopo} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo={escopo === 'pf' ? 'CPF' : 'CNPJ'} nome="documento" inputMode="numeric" required placeholder={escopo === 'pf' ? '123.456.789-01' : '12.345.678/0001-90'} />
              <Campo rotulo="Pontuação (0 a 1000)" nome="pontuacao" inputMode="numeric" required placeholder="Ex.: 745" />
              <Campo rotulo="Data da consulta" nome="dataConsulta" type="date" required defaultValue={hojeEmSaoPaulo()} />
              <Escolha
                rotulo="Como obteve"
                nome="fonte"
                opcoes={[
                  { valor: 'manual', texto: 'Digitei do app/site da Serasa' },
                  { valor: 'documento', texto: 'Veio de um documento oficial' },
                  { valor: 'integracao_oficial', texto: 'Integração oficial' },
                ]}
              />
              <Campo rotulo="Escala mínima (opcional)" nome="escalaMinima" inputMode="numeric" placeholder="0" />
              <Campo rotulo="Escala máxima (opcional)" nome="escalaMaxima" inputMode="numeric" placeholder="1000" />
            </div>
            <Campo rotulo="Canal (opcional)" nome="fonteDetalhe" placeholder="Ex.: App Serasa Experian" maxLength={120} />
            <label className="block">
              <span className="rotulo">O que a Serasa informou (opcional)</span>
              <textarea name="informacoesOficiais" rows={3} maxLength={4000} className="campo py-2" placeholder="Resumo do que a consulta mostrou (fatores positivos/negativos)." />
            </label>
            <Campo rotulo="Observações (opcional)" nome="observacoes" maxLength={4000} />
          </Formulario>
        </details>
      )}
    </section>
  );
}

export default async function PaginaSaudeFinanceira() {
  const acesso = await exigirModulo('financeiro');
  const escopo = await escopoAtual();
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const hoje = hojeEmSaoPaulo();
  const [scoresPf, scoresPj, saude, planos] = await Promise.all([
    listarScores(db(), acesso, 'pf'),
    listarScores(db(), acesso, 'pj'),
    saudeDoCaixa(db(), acesso, escopo, hoje),
    listarPlanos(db(), acesso, escopo),
  ]);
  // Guarda o retrato do mês (só atualiza o mês atual; meses passados ficam intactos).
  if (podeEditar) {
    await registrarRetratoSaude(db(), acesso, escopo, {
      competencia: `${hoje.slice(0, 7)}-01`,
      saldoCentavos: saude.dados.saldoCentavos,
      gastoMedioCentavos: saude.dados.gastoMedioCentavos,
      folegoDecimos: saude.mesesDeFolego == null ? null : Math.round(saude.mesesDeFolego * 10),
      nivel: saude.nivel,
    }).catch((e) => console.error('Falha ao guardar o retrato da saúde', e));
  }
  const historico = await historicoSaude(db(), acesso, escopo);
  const acoesPorPlano = new Map(await Promise.all(planos.slice(0, 5).map(async (p) => [p.id, await acoesDoPlano(db(), acesso, p.id)] as const)));
  const mediaCalculada = mediaMensal(historico.map((h) => ({ saldoCentavos: h.saldoCentavos, gastoMedioCentavos: h.gastoMedioCentavos })));

  return (
    <>
      <CabecalhoPagina
        titulo={`Saúde financeira e score · ${escopo.toUpperCase()}`}
        ajuda={`Seus scores PF e PJ, a evolução dos indicadores do caixa ${nomeDoEscopo(escopo).toLowerCase()} e os planos de melhoria. O número do score é registrado por você, a partir da consulta oficial; nada é previsto pela IA.`}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <ScoreDoEscopo escopo="pf" scores={scoresPf} podeEditar={podeEditar} />
        <ScoreDoEscopo escopo="pj" scores={scoresPj} podeEditar={podeEditar} />
      </div>

      <section className="painel mt-4" aria-labelledby="t-indicadores">
        <h2 id="t-indicadores" className="text-xl font-bold">
          Indicadores do caixa {escopo.toUpperCase()}
        </h2>
        <p className="ajuda mt-1">Retrato mensal do Saúde do caixa. A meta de cada mês é guardada ao abrir esta tela.</p>
        <dl className="mt-3 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-texto-suave">Saldo realizado</dt>
            <dd className="text-xl font-bold">
              <Valor centavos={saude.dados.saldoCentavos} />
            </dd>
          </div>
          <div>
            <dt className="text-sm text-texto-suave">Gasto médio por mês</dt>
            <dd className="text-xl font-bold">
              <Valor centavos={saude.dados.gastoMedioCentavos} />
            </dd>
          </div>
          <div>
            <dt className="text-sm text-texto-suave">Fôlego</dt>
            <dd className="text-xl font-bold">{saude.mesesDeFolego == null ? '—' : `${saude.mesesDeFolego.toLocaleString('pt-BR')} meses`}</dd>
          </div>
        </dl>
        {mediaCalculada && (
          <p className="ajuda mt-2">
            Média dos meses guardados: saldo <strong>{formatarReais(mediaCalculada.saldoCentavos)}</strong> e gasto <strong>{formatarReais(mediaCalculada.gastoMedioCentavos)}</strong>.
          </p>
        )}
        {historico.length > 0 && (
          <ul className="mt-3 divide-y divide-borda text-sm">
            {historico.map((h) => (
              <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-semibold">{dataBR(h.competencia)}</span>
                <span>Saldo {formatarReais(h.saldoCentavos)} · gasto {formatarReais(h.gastoMedioCentavos)} · {h.nivel}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm">
          <Link href="/financeiro/saude" className="underline">
            Ver as recomendações do Saúde do caixa
          </Link>{' '}
          ·{' '}
          <Link href="/financeiro/metas" className="underline">
            Metas financeiras
          </Link>
        </p>
      </section>

      <section className="painel mt-4" aria-labelledby="t-planos">
        <h2 id="t-planos" className="text-xl font-bold">
          Planos de melhoria ({escopo.toUpperCase()})
        </h2>
        <p className="ajuda mt-1">
          Sugestões do consultor Cloud para 30, 60 ou 90 dias. Cada ação pode ser marcada como feita ou descartada; o sistema não executa pagamento, empréstimo nem renegociação.
        </p>
        {planos.length === 0 ? (
          <p className="mt-2 text-texto-suave">Nenhum plano salvo neste caixa. Peça uma análise ao Cloud no chat e salve o plano que ele sugerir.</p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {planos.slice(0, 5).map((p) => (
              <li key={p.id} className="rounded-xl border border-borda p-3">
                <p className="font-semibold">
                  {p.titulo} <span className="font-normal text-texto-suave">· {p.dias} dias · desde {dataBR(p.inicio)}</span>
                </p>
                <ul className="mt-2 grid gap-2">
                  {(acoesPorPlano.get(p.id) ?? []).map((x) => (
                    <li key={x.id} className={`rounded-lg border border-borda p-2 text-sm ${x.situacao === 'feita' ? 'opacity-60' : ''}`}>
                      <p className={`font-semibold ${x.situacao === 'feita' ? 'line-through' : ''}`}>
                        [{x.prioridade}] {x.problema}
                      </p>
                      <p className="text-texto-suave">Ação: {x.acao}</p>
                      <p className="text-texto-suave">Evidência: {x.evidencia} · Impacto: {x.impacto}</p>
                      <p className="text-texto-suave">Acompanhar: {x.acompanhamento}{x.prazoSugerido ? ` · prazo ${dataBR(x.prazoSugerido)}` : ''}</p>
                      {podeEditar && x.situacao !== 'feita' && (
                        <div className="mt-1 flex flex-wrap gap-3">
                          <form action={decidirAcaoSimples}>
                            <input type="hidden" name="id" value={x.id} />
                            <input type="hidden" name="decisao" value="feita" />
                            <button type="submit" className="text-xs font-semibold text-verde underline">Marcar feita</button>
                          </form>
                          <form action={decidirAcaoSimples}>
                            <input type="hidden" name="id" value={x.id} />
                            <input type="hidden" name="decisao" value="descartada" />
                            <button type="submit" className="text-xs font-semibold text-vermelho underline">Descartar</button>
                          </form>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="painel mt-4" aria-labelledby="t-cloud">
        <h2 id="t-cloud" className="text-xl font-bold">
          Consultor financeiro Cloud
        </h2>
        <p className="ajuda mt-1">Peça uma análise no Assistente (menu lateral). Exemplos:</p>
        <ul className="mt-2 grid list-disc gap-1 pl-5 text-sm text-texto-suave">
          <li>Analise minha saúde financeira e o que posso melhorar para fortalecer meu perfil de crédito.</li>
          <li>Compare minha situação dos últimos seis meses e crie um plano de 90 dias.</li>
          <li>Minha empresa está financeiramente organizada? O que prejudica o CNPJ?</li>
        </ul>
        <p className="mt-2 text-sm text-texto-suave">
          O Cloud analisa só os dados deste sistema e diz o que é verificado e o que é estimado. Ele não prevê nem reproduz a fórmula do Serasa Score: melhorar a organização financeira não garante mudar o score.
        </p>
      </section>
    </>
  );
}
