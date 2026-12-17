import type { Metadata } from 'next';
import { listarArtistas } from '@djboss/core';
import { formatarReais, hojeEmSaoPaulo } from '@djboss/financeiro';
import { dreInvestidor, LINHAS_DRE_INVESTIDOR, PedidoInvalido, type ColunaDreInvestidor, type LinhaDeExibicao } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha } from '@/components/formulario';
import { db } from '@/lib/db';
import { artistaAtual, escopoAtual } from '@/lib/escopo';
import { exigirRelatorioFinanceiro } from '@/lib/sessao';
import { dataValida, primeiro } from '../partes';

export const metadata: Metadata = { title: 'DRE para investidor' };

const CAIXAS = [
  { valor: 'pj', texto: 'Empresa (PJ)' },
  { valor: 'pf', texto: 'Pessoal (PF)' },
];

const mostrar = (l: LinhaDeExibicao, c: ColunaDreInvestidor) => {
  const v = l.valor(c);
  if (v == null) return '–';
  return l.tipo === 'reais' ? formatarReais(v) : `${(v / 100).toFixed(1).replace('.', ',')}%`;
};

/** Variação do ano contra o ano passado, em palavras (só nas linhas em reais). */
function variacao(l: LinhaDeExibicao, atual: ColunaDreInvestidor, antes: ColunaDreInvestidor): string {
  if (l.tipo !== 'reais') return '';
  const a = l.valor(atual) ?? 0;
  const b = l.valor(antes) ?? 0;
  if (b === 0) return a === 0 ? 'sem movimento' : 'sem base de comparação';
  const pct = Math.round(((a - b) / Math.abs(b)) * 100);
  if (pct === 0) return 'igual';
  return `${pct > 0 ? 'subiu' : 'caiu'} ${Math.abs(pct)}%`;
}

function Tabela({ titulo, colunas, comVariacao = false }: { titulo: string; colunas: ColunaDreInvestidor[]; comVariacao?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-borda">
      <table className="w-full text-sm" style={{ minWidth: `${12 + colunas.length * 8}rem` }}>
        <caption className="sr-only">{titulo}</caption>
        <thead>
          <tr className="border-b border-borda text-left text-texto-suave">
            <th scope="col" className="px-3 py-3 font-semibold">
              Linha
            </th>
            {colunas.map((c) => (
              <th key={c.rotulo} scope="col" className="px-3 py-3 text-right font-semibold">
                {c.rotulo}
              </th>
            ))}
            {comVariacao && (
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Variação
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-borda">
          {LINHAS_DRE_INVESTIDOR.map((l) => (
            <tr key={l.nome} className={l.destaque ? 'bg-superficie-2 font-bold' : ''}>
              <th scope="row" className="px-3 py-2 text-left font-[inherit]">
                {l.nome}
              </th>
              {colunas.map((c) => (
                <td key={c.rotulo} className="px-3 py-2 text-right tabular-nums">
                  {mostrar(l, c)}
                </td>
              ))}
              {comVariacao && <td className="px-3 py-2 text-right text-texto-suave">{variacao(l, colunas[0]!, colunas[1]!)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function PaginaDreInvestidor({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirRelatorioFinanceiro();
  const sp = await searchParams;
  const escopoPedido = primeiro(sp.escopo);
  const escopo = escopoPedido === 'pj' || escopoPedido === 'pf' ? escopoPedido : await escopoAtual();
  const ate = dataValida(primeiro(sp.ate)) ?? hojeEmSaoPaulo();
  const artistaPedido = primeiro(sp.artista);
  const artistas = await listarArtistas(db(), acesso).catch(() => [] as { id: string; nome: string }[]);
  // Sem artista na URL, respeita o artista ativo escolhido no cabeçalho.
  const artistaBase = artistaPedido ?? (await artistaAtual());
  const artistaValido = artistaBase && artistas.some((a) => a.id === artistaBase) ? artistaBase : '';
  const artistaId = artistaValido || undefined;

  let erro = primeiro(sp.erro);
  let r: Awaited<ReturnType<typeof dreInvestidor>> | null = null;
  try {
    r = await dreInvestidor(db(), acesso, { escopo, ate, artistaId });
  } catch (e) {
    if (e instanceof PedidoInvalido) erro = e.message;
    else {
      console.error('DRE para investidor: falha ao montar a tela.', e);
      erro = 'Não foi possível montar o relatório. Tente de novo.';
    }
  }

  return (
    <>
      <CabecalhoPagina
        titulo="DRE para investidor"
        ajuda="Os 12 meses até a data escolhida e o comparativo do ano com o ano passado, por competência. É a mesma DRE do Financeiro, organizada em receita líquida, margem bruta, EBITDA e resultado."
      />

      {erro && (
        <p role="alert" className="mb-4 rounded-2xl border-2 border-vermelho/60 bg-vermelho/10 p-4 font-semibold text-vermelho">
          {erro}
        </p>
      )}

      <form method="get" action="/relatorios/dre-investidor" className="painel mb-6 grid content-start gap-3 lg:grid-cols-2">
        <Escolha rotulo="Caixa" nome="escopo" defaultValue={escopo} opcoes={CAIXAS} />
        <Campo rotulo="Até" nome="ate" type="date" defaultValue={ate} required ajuda="O mês dessa data é o último dos 12 meses." />
        <Escolha
          rotulo="Artista"
          nome="artista"
          defaultValue={artistaValido}
          opcoes={[{ valor: '', texto: 'Todos (agência)' }, ...artistas.map((a) => ({ valor: a.id, texto: a.nome }))]}
          ajuda="Vazio = agência inteira. Com artista: só shows desse artista."
        />
        <div className="flex flex-wrap gap-3 lg:col-span-2">
          <button type="submit" className="botao-principal">
            Atualizar
          </button>
          <button type="submit" formAction="/relatorios/dre-investidor/baixar" name="formato" value="pdf" className="botao-secundario">
            Baixar PDF
          </button>
          <button type="submit" formAction="/relatorios/dre-investidor/baixar" name="formato" value="xlsx" className="botao-secundario">
            Baixar planilha
          </button>
        </div>
        <p className="ajuda lg:col-span-2">
          Deduções: comissão da agência e impostos. Resultado financeiro: juros, multa e as categorias definidas na Configuração (DRE: categorias do resultado financeiro). A planilha traz os subtotais como fórmulas.
        </p>
      </form>

      {r && (
        <>
          <section className="mb-8">
            <h2 className="mb-2 text-xl font-bold">Últimos 12 meses</h2>
            <Tabela titulo="DRE dos últimos 12 meses" colunas={r.meses} />
          </section>
          <section className="mb-6">
            <h2 className="mb-2 text-xl font-bold">Este ano × ano passado</h2>
            <Tabela titulo="DRE deste ano e do ano passado" colunas={[r.esteAno, r.anoPassado]} comVariacao />
          </section>
        </>
      )}
    </>
  );
}
