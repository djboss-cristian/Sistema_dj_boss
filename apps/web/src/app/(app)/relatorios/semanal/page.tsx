import type { Metadata } from 'next';
import { formatarReais, hojeEmSaoPaulo } from '@djboss/financeiro';
import { LIMITES_SEMANAL, PedidoInvalido, relatorioSemanal, textoViagem } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirRelatorioFinanceiro } from '@/lib/sessao';
import { dataValida, primeiro } from '../partes';

export const metadata: Metadata = { title: 'Relatório semanal' };

const CAIXAS = [
  { valor: 'pj', texto: 'Empresa (PJ)' },
  { valor: 'pf', texto: 'Pessoal (PF)' },
];

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export default async function PaginaSemanal({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirRelatorioFinanceiro();
  const sp = await searchParams;
  const escopoPedido = primeiro(sp.escopo);
  const escopo = escopoPedido === 'pj' || escopoPedido === 'pf' ? escopoPedido : await escopoAtual();
  const referencia = dataValida(primeiro(sp.referencia)) ?? hojeEmSaoPaulo();

  let erro = primeiro(sp.erro);
  let r: Awaited<ReturnType<typeof relatorioSemanal>> | null = null;
  try {
    r = await relatorioSemanal(db(), acesso, { escopo, referencia });
  } catch (e) {
    if (e instanceof PedidoInvalido) erro = e.message;
    else {
      console.error('Relatório semanal: falha ao montar a tela.', e);
      erro = 'Não foi possível montar o relatório. Tente de novo.';
    }
  }

  return (
    <>
      <CabecalhoPagina
        titulo="Relatório semanal"
        ajuda="A semana de segunda a domingo que contém a data escolhida: números dos shows, ajuda de custo contra viagem, equipe, maiores despesas e a próxima semana. O PDF cabe em uma página."
      />

      {erro && (
        <p role="alert" className="mb-4 rounded-2xl border-2 border-vermelho/60 bg-vermelho/10 p-4 font-semibold text-vermelho">
          {erro}
        </p>
      )}

      <form method="get" action="/relatorios/semanal" className="painel mb-6 grid content-start gap-3 lg:grid-cols-2">
        <Escolha rotulo="Caixa" nome="escopo" defaultValue={escopo} opcoes={CAIXAS} />
        <Campo rotulo="Semana de" nome="referencia" type="date" defaultValue={referencia} required ajuda="Qualquer dia da semana serve." />
        <div className="flex flex-wrap gap-3 lg:col-span-2">
          <button type="submit" className="botao-principal">
            Atualizar
          </button>
          <button type="submit" formAction="/relatorios/semanal/pdf" className="botao-secundario">
            Baixar PDF
          </button>
        </div>
      </form>

      {r && (
        <div className="grid gap-6">
          <p className="text-texto-suave">
            Semana de {dm(r.semana.de)} a {dm(r.semana.ate)}
          </p>

          <section aria-label="Números da semana" className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Total dos shows', r.numeros.totalCentavos],
              ['Comissão da agência', r.numeros.comissaoAgenciaCentavos],
              ['Despesas dos shows', r.numeros.despesasCentavos],
              ['Resultado', r.numeros.resultadoCentavos],
            ].map(([rotulo, v]) => (
              <div key={rotulo} className="painel">
                <p className="text-sm text-texto-suave">{rotulo}</p>
                <p className={`text-xl font-bold tabular-nums ${rotulo === 'Resultado' && Number(v) < 0 ? 'text-vermelho' : ''}`}>{formatarReais(Number(v))}</p>
              </div>
            ))}
          </section>

          <section className="min-w-0">
            <h2 className="mb-2 text-xl font-bold">Shows da semana</h2>
            {r.shows.length === 0 ? (
              <p className="text-texto-suave">Nenhum show nesta semana.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-borda">
                <table className="w-full min-w-[40rem] text-sm">
                  <caption className="sr-only">Shows da semana</caption>
                  <thead>
                    <tr className="border-b border-borda text-left text-texto-suave">
                      {['Show', 'Data', 'Total', 'Ajuda de custo', 'Cachê', 'Comissão', 'Despesas', 'Resultado'].map((t, i) => (
                        <th key={t} scope="col" className={`px-3 py-3 font-semibold ${i > 1 ? 'text-right' : ''}`}>
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-borda">
                    {r.shows.map((s) => (
                      <tr key={`${s.data}-${s.nome}`}>
                        <th scope="row" className="px-3 py-2 text-left font-[inherit]">
                          {s.nome}
                        </th>
                        <td className="px-3 py-2">{dm(s.data)}</td>
                        {[s.totalCentavos, s.ajudaCentavos, s.cacheCentavos, s.comissaoCentavos, s.despesasCentavos, s.resultadoCentavos].map((v, i) => (
                          <td key={i} className="px-3 py-2 text-right tabular-nums">
                            {formatarReais(v)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="min-w-0">
            <h2 className="mb-2 text-xl font-bold">Ajuda de custo × viagem</h2>
            <p>{r.shows.length === 0 ? 'Sem shows nesta semana.' : textoViagem(r.viagem)}</p>
          </section>

          <section className="min-w-0">
            <h2 className="mb-2 text-xl font-bold">Equipe</h2>
            {r.equipe.length === 0 ? (
              <p className="text-texto-suave">Nenhum valor de equipe nesta semana.</p>
            ) : (
              <ul className="divide-y divide-borda rounded-2xl border border-borda">
                {r.equipe.map((m) => (
                  <li key={m.nome} className="flex justify-between gap-3 px-3 py-2">
                    <span>{m.nome}</span>
                    <span className="tabular-nums">{formatarReais(m.valorCentavos)}</span>
                  </li>
                ))}
              </ul>
            )}
            {r.equipe.length > LIMITES_SEMANAL.equipe && <p className="ajuda mt-1">No PDF, aparecem as {LIMITES_SEMANAL.equipe} primeiras pessoas e o restante vira "+N".</p>}
          </section>

          <section className="min-w-0">
            <h2 className="mb-2 text-xl font-bold">Maiores despesas</h2>
            {r.maioresDespesas.length === 0 ? (
              <p className="text-texto-suave">Nenhuma despesa nesta semana.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-borda">
                <table className="w-full text-sm">
                  <caption className="sr-only">Maiores despesas da semana</caption>
                  <thead>
                    <tr className="border-b border-borda text-left text-texto-suave">
                      <th scope="col" className="px-3 py-3 font-semibold">Categoria</th>
                      <th scope="col" className="px-3 py-3 text-right font-semibold">Esta semana</th>
                      <th scope="col" className="px-3 py-3 text-right font-semibold">Semana anterior</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-borda">
                    {r.maioresDespesas.map((d) => (
                      <tr key={d.categoria}>
                        <th scope="row" className="px-3 py-2 text-left font-[inherit]">{d.categoria}</th>
                        <td className="px-3 py-2 text-right tabular-nums">{formatarReais(d.estaSemanaCentavos)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatarReais(d.semanaAnteriorCentavos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="min-w-0">
            <h2 className="mb-2 text-xl font-bold">Próxima semana</h2>
            {r.proximaSemana.shows.length === 0 ? (
              <p className="text-texto-suave">Nenhum show na próxima semana.</p>
            ) : (
              <ul className="text-sm">
                {r.proximaSemana.shows.map((s) => (
                  <li key={`${s.data}-${s.nome}`}>
                    {dm(s.data)} - {s.nome} <span className="text-texto-suave">· {s.cidade}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-sm">Contas a pagar na próxima semana: <strong>{formatarReais(r.proximaSemana.contasAPagarCentavos)}</strong></p>
            {r.proximaSemana.quarta && (
              <p className="text-sm">
                Quarta {dm(r.proximaSemana.quarta.data)}: <strong>{formatarReais(r.proximaSemana.quarta.esperadoCentavos)}</strong> esperados da agência
              </p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
