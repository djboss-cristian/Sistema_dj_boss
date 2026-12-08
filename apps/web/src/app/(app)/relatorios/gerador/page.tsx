import type { Metadata } from 'next';
import { formatarReais, hojeEmSaoPaulo, mesDe } from '@djboss/financeiro';
import { gerarRelatorio, NOMES_GERADOR, PedidoInvalido, podeGerar, RELATORIOS_GERADOR, ultimoDiaDoMes, type RelatorioGerador, type Tabela } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirAlgumRelatorio } from '@/lib/sessao';
import { dataValida, primeiro } from '../partes';

export const metadata: Metadata = { title: 'Gerador de relatórios' };

const LIMITE_PREVIA = 200;
const CAIXAS = [
  { valor: 'pj', texto: 'Empresa (PJ)' },
  { valor: 'pf', texto: 'Pessoal (PF)' },
];

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
function celula(v: string | number | null, tipo: Tabela['colunas'][number]['tipo']): string {
  if (v == null || v === '') return '';
  if (typeof v === 'string') return tipo === 'data' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? dataBR(v) : v;
  if (tipo === 'reais') return formatarReais(v);
  if (tipo === 'percentual') return `${(v / 100).toFixed(1).replace('.', ',')}%`;
  return String(v);
}
const alinhaDireita = (tipo: string) => tipo === 'reais' || tipo === 'numero' || tipo === 'percentual';

export default async function PaginaGerador({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirAlgumRelatorio();
  const sp = await searchParams;
  const permitidos = RELATORIOS_GERADOR.filter((r) => podeGerar(acesso, r));
  const hoje = hojeEmSaoPaulo();
  const pedido = primeiro(sp.relatorio) as RelatorioGerador | undefined;
  const relatorio = pedido && permitidos.includes(pedido) ? pedido : permitidos[0];
  const escopoPedido = primeiro(sp.escopo);
  const escopo = escopoPedido === 'pj' || escopoPedido === 'pf' ? escopoPedido : await escopoAtual();
  const de = dataValida(primeiro(sp.de)) ?? mesDe(hoje);
  const ate = dataValida(primeiro(sp.ate)) ?? ultimoDiaDoMes(de);
  const financeiro = relatorio ? ['extrato', 'balanco', 'gastos_categoria', 'gastos_centro', 'dre'].includes(relatorio) : false;

  let erro = primeiro(sp.erro);
  let tabelas: Tabela[] | null = null;
  if (primeiro(sp.previa) && relatorio) {
    try {
      tabelas = await gerarRelatorio(db(), acesso, { relatorio, escopo, de, ate });
    } catch (e) {
      if (e instanceof PedidoInvalido) erro = e.message;
      else {
        console.error('Gerador de relatórios: falha na prévia.', e);
        erro = 'Não foi possível gerar a prévia. Tente de novo.';
      }
    }
  }
  const cortou = tabelas?.some((t) => t.linhas.length > LIMITE_PREVIA) ?? false;

  return (
    <>
      <CabecalhoPagina
        titulo="Gerador de relatórios"
        ajuda="Escolha o relatório, o período e o caixa. Veja a prévia na tela e baixe em PDF ou planilha. Os arquivos levam todas as linhas."
      />

      {erro && (
        <p role="alert" className="mb-4 rounded-2xl border-2 border-vermelho/60 bg-vermelho/10 p-4 font-semibold text-vermelho">
          {erro}
        </p>
      )}

      <form method="get" action="/relatorios/gerador" className="painel mb-6 grid content-start gap-3 lg:grid-cols-2">
        <Escolha rotulo="Relatório" nome="relatorio" defaultValue={relatorio} opcoes={permitidos.map((r) => ({ valor: r, texto: NOMES_GERADOR[r] }))} />
        <Escolha
          rotulo="Caixa"
          nome="escopo"
          defaultValue={escopo}
          opcoes={CAIXAS}
          ajuda="Vale para os relatórios financeiros. Vendas, funil, shows e comissões não separam por caixa."
        />
        <Campo rotulo="De" nome="de" type="date" defaultValue={de} required />
        <Campo rotulo="Até" nome="ate" type="date" defaultValue={ate} required />
        <div className="flex flex-wrap gap-3 lg:col-span-2">
          <button type="submit" name="previa" value="1" className="botao-principal">
            Ver prévia
          </button>
          <button type="submit" formAction="/relatorios/gerador/baixar" name="formato" value="pdf" className="botao-secundario">
            Baixar PDF
          </button>
          <button type="submit" formAction="/relatorios/gerador/baixar" name="formato" value="xlsx" className="botao-secundario">
            Baixar planilha
          </button>
        </div>
        {financeiro && <p className="ajuda lg:col-span-2">Extrato real e balanço usam o dinheiro que de fato entrou e saiu; o que está previsto aparece à parte.</p>}
      </form>

      {tabelas?.map((t) => (
        <section key={t.titulo} className="mb-6">
          <h2 className="text-xl font-bold">{t.titulo}</h2>
          {t.subtitulo && <p className="ajuda mb-2">{t.subtitulo}</p>}
          <div className="overflow-x-auto rounded-2xl border border-borda">
            <table className="w-full min-w-[40rem] text-sm">
              <caption className="sr-only">{t.titulo}</caption>
              <thead>
                <tr className="border-b border-borda text-left text-texto-suave">
                  {t.colunas.map((c) => (
                    <th key={c.titulo} scope="col" className={`px-3 py-3 font-semibold ${alinhaDireita(c.tipo) ? 'text-right' : ''}`}>
                      {c.titulo}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {t.linhas.length === 0 && (
                  <tr>
                    <td colSpan={t.colunas.length} className="px-3 py-3 text-texto-suave">
                      Nenhum dado no período.
                    </td>
                  </tr>
                )}
                {t.linhas.slice(0, LIMITE_PREVIA).map((l, i) => (
                  <tr key={i}>
                    {l.map((v, j) => (
                      <td key={j} className={`px-3 py-2 ${alinhaDireita(t.colunas[j]!.tipo) ? 'text-right tabular-nums' : ''}`}>
                        {celula(v, t.colunas[j]!.tipo)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {cortou && <p className="ajuda">Prévia com as primeiras 200 linhas.</p>}
    </>
  );
}
