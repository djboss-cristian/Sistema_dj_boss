import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { podeVerRelatorioFinanceiro } from '@djboss/core';
import { formatarReais, hojeEmSaoPaulo, nomeDoEscopo } from '@djboss/financeiro';
import { deslocar, relatorioDoPeriodo, rotuloCurto, rotuloDoIntervalo, type Granularidade } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirAlgumRelatorio } from '@/lib/sessao';
import { Valor } from '../financeiro/componentes';
import { abasDeRelatorios } from './abas';
import { Bloco, dataValida, EscolhaEscopo, Pilulas, primeiro, Variacao } from './partes';

export const metadata: Metadata = { title: 'Relatórios' };

const NOMES: Record<Granularidade, { texto: string; anterior: string; anoPassado: string }> = {
  dia: { texto: 'Dia', anterior: 'Ontem', anoPassado: 'Mesmo dia da semana, ano passado' },
  semana: { texto: 'Semana', anterior: 'Semana anterior', anoPassado: 'Mesma semana do ano passado' },
  mes: { texto: 'Mês', anterior: 'Mês anterior', anoPassado: 'Mesmo mês do ano passado' },
};

export default async function PaginaRelatorios({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirAlgumRelatorio();
  if (!podeVerRelatorioFinanceiro(acesso)) {
    const [primeira] = abasDeRelatorios(acesso);
    if (primeira && primeira.href !== '/relatorios') redirect(primeira.href);
    return (
      <>
        <CabecalhoPagina titulo="Relatórios" ajuda="Resumos do dia, da semana e do mês." />
        <p className="painel max-w-prose">Nenhum relatório liberado para você ainda. Peça ao administrador.</p>
      </>
    );
  }
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const g = (['dia', 'semana', 'mes'] as const).find((x) => x === primeiro(sp.g)) ?? 'semana';
  const ref = dataValida(primeiro(sp.ref)) ?? hoje;
  const escopo = await escopoAtual();
  const r = await relatorioDoPeriodo(db(), acesso, { escopo, granularidade: g, referencia: ref });
  const link = (gg: Granularidade, rr: string) => `/relatorios?${new URLSearchParams({ g: gg, ref: rr })}`;
  const nomes = NOMES[g];
  const ehAtual = hoje >= r.intervalo.de && hoje <= r.intervalo.ate;
  const receitas = r.categorias.filter((c) => c.tipo === 'receita');
  const despesas = r.categorias.filter((c) => c.tipo === 'despesa');

  return (
    <>
      <CabecalhoPagina
        titulo={`Resumo do período · ${escopo.toUpperCase()}`}
        ajuda="Entradas, saídas e resultado, comparados com o período anterior e com o mesmo período do ano passado. Compra no cartão conta na data da compra; pagamento de fatura e transferência não entram."
      />
      <EscolhaEscopo escopo={escopo} />

      <div className="mb-6 grid gap-3">
        <Pilulas atual={g} opcoes={(['dia', 'semana', 'mes'] as const).map((x) => ({ valor: x, texto: NOMES[x].texto, href: link(x, ref) }))} />
        <div className="flex flex-wrap items-center gap-2">
          <Link href={link(g, deslocar(g, ref, -1))} className="botao-secundario min-h-10 min-w-0 px-3" aria-label="Período anterior">
            ‹ Anterior
          </Link>
          <p className="min-w-52 text-center font-semibold" aria-live="polite">
            {rotuloDoIntervalo(g, ref)}
          </p>
          <Link href={link(g, deslocar(g, ref, 1))} className="botao-secundario min-h-10 min-w-0 px-3" aria-label="Próximo período">
            Próximo ›
          </Link>
          {!ehAtual && (
            <Link href={link(g, hoje)} className="inline-flex min-h-10 items-center rounded-full border border-borda px-3 text-sm font-semibold hover:bg-superficie-2">
              Voltar para hoje
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Bloco rotulo="Entradas" valor={<Valor centavos={r.atual.entradasCentavos} />}>
          {r.atual.entradasPrevistasCentavos > 0 && (
            <p className="text-sm text-texto-suave">
              <Valor centavos={r.atual.entradasPrevistasCentavos} /> ainda a receber
            </p>
          )}
          <Variacao rotulo={nomes.anterior} atual={r.atual.entradasCentavos} antes={r.anterior.entradasCentavos} />
          <Variacao rotulo={nomes.anoPassado} atual={r.atual.entradasCentavos} antes={r.anoPassado.entradasCentavos} />
        </Bloco>
        <Bloco rotulo="Saídas" valor={<Valor centavos={r.atual.saidasCentavos} />}>
          {r.atual.saidasPrevistasCentavos > 0 && (
            <p className="text-sm text-texto-suave">
              <Valor centavos={r.atual.saidasPrevistasCentavos} /> ainda a pagar
            </p>
          )}
          <Variacao rotulo={nomes.anterior} atual={r.atual.saidasCentavos} antes={r.anterior.saidasCentavos} subirEhBom={false} />
          <Variacao rotulo={nomes.anoPassado} atual={r.atual.saidasCentavos} antes={r.anoPassado.saidasCentavos} subirEhBom={false} />
        </Bloco>
        <Bloco
          rotulo="Resultado"
          destaque
          valor={
            <span className={r.atual.resultadoCentavos < 0 ? 'text-vermelho' : ''}>
              {r.atual.resultadoCentavos < 0 ? '− ' : ''}
              {formatarReais(Math.abs(r.atual.resultadoCentavos))}
            </span>
          }
        >
          <p className="text-sm text-texto-suave">
            {nomes.anterior}: {formatarReais(r.anterior.resultadoCentavos)}
          </p>
          <p className="text-sm text-texto-suave">
            {nomes.anoPassado}: {formatarReais(r.anoPassado.resultadoCentavos)}
          </p>
        </Bloco>
      </div>

      {r.semValor > 0 && (
        <p className="mt-4 rounded-lg border border-amarelo/60 bg-amarelo/10 px-4 py-3 text-sm">
          {r.semValor === 1 ? '1 despesa sem valor ficou' : `${r.semValor} despesas sem valor ficaram`} fora da conta.{' '}
          <Link href="/financeiro/lancamentos" className="font-semibold underline">
            Informar valor
          </Link>
        </p>
      )}

      {/* Mobile: cards */}
      <div className="mt-6 grid gap-3 sm:hidden" aria-label={`Por categoria · ${nomeDoEscopo(escopo)}`}>
        {[
          { titulo: 'Entradas', linhas: receitas },
          { titulo: 'Saídas', linhas: despesas },
        ].map((grupo) => (
          <section key={grupo.titulo} className="painel">
            <h2 className="text-lg font-bold">{grupo.titulo}</h2>
            {grupo.linhas.length === 0 ? (
              <p className="text-sm text-texto-suave">Nada nos três períodos.</p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {grupo.linhas.map((c) => (
                  <li key={c.categoriaId} className="border-t border-borda pt-2">
                    <p className="font-semibold">{c.nome}</p>
                    <dl className="grid grid-cols-3 gap-2 text-sm">
                      <div><dt className="text-texto-suave">{rotuloCurto(r.intervalo)}</dt><dd className="font-semibold"><Valor centavos={c.atualCentavos} /></dd></div>
                      <div><dt className="text-texto-suave">{nomes.anterior}</dt><dd className="text-texto-suave"><Valor centavos={c.anteriorCentavos} /></dd></div>
                      <div><dt className="text-texto-suave">Ano passado</dt><dd className="text-texto-suave"><Valor centavos={c.anoPassadoCentavos} /></dd></div>
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {/* Desktop: tabela */}
      <section className="painel mt-6 hidden overflow-x-auto p-0 sm:block">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="px-4 pt-4 text-left text-lg font-bold">Por categoria · {nomeDoEscopo(escopo)}</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="px-4 py-3 font-semibold">Categoria</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">{rotuloCurto(r.intervalo)}</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">{nomes.anterior}</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Ano passado</th>
            </tr>
          </thead>
          {[
            { titulo: 'Entradas', linhas: receitas },
            { titulo: 'Saídas', linhas: despesas },
          ].map((grupo) => (
            <tbody key={grupo.titulo} className="divide-y divide-borda">
              <tr className="bg-superficie-2">
                <th scope="rowgroup" colSpan={4} className="px-4 py-2 text-left font-semibold">{grupo.titulo}</th>
              </tr>
              {grupo.linhas.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-3 text-texto-suave">Nada nos três períodos.</td></tr>
              )}
              {grupo.linhas.map((c) => (
                <tr key={c.categoriaId}>
                  <th scope="row" className="px-4 py-3 text-left font-normal">{c.nome}</th>
                  <td className="px-3 py-3 text-right font-semibold"><Valor centavos={c.atualCentavos} /></td>
                  <td className="px-3 py-3 text-right text-texto-suave"><Valor centavos={c.anteriorCentavos} /></td>
                  <td className="px-4 py-3 text-right text-texto-suave"><Valor centavos={c.anoPassadoCentavos} /></td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </section>
      <p className="ajuda mt-3">
        Comparações: {nomes.anterior.toLowerCase()} ({rotuloCurto(r.intervalo.anterior)}) e {nomes.anoPassado.toLowerCase()} ({rotuloCurto(r.intervalo.anoPassado)}).
      </p>
    </>
  );
}
