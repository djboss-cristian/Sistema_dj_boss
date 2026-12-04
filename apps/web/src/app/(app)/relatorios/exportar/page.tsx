import type { Metadata } from 'next';
import { ehAdministrador, podeVerRelatorioFinanceiro, tem } from '@djboss/core';
import { podeVerAgenda } from '@djboss/eventos';
import { hojeEmSaoPaulo, mesDe } from '@djboss/financeiro';
import { ultimoDiaDoMes } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha } from '@/components/formulario';
import { escopoAtual } from '@/lib/escopo';
import { exigirAlgumRelatorio } from '@/lib/sessao';
import { primeiro } from '../partes';

export const metadata: Metadata = { title: 'Exportar' };

const CAIXAS = [
  { valor: 'pj', texto: 'Empresa (PJ)' },
  { valor: 'pf', texto: 'Pessoal (PF)' },
];
const ACAO = '/relatorios/exportar/arquivo';

export default async function PaginaExportar({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirAlgumRelatorio();
  const sp = await searchParams;
  const erro = primeiro(sp.erro);
  const hoje = hojeEmSaoPaulo();
  const de = mesDe(hoje);
  const ate = ultimoDiaDoMes(de);
  const escopo = await escopoAtual();
  // Financeiros (contador, DRE, mês a mês, dívidas): Relatórios financeiros + Financeiro.
  const financeiro = podeVerRelatorioFinanceiro(acesso);
  // Comerciais (shows, carteira): Relatórios comerciais.
  const comercial = tem(acesso, 'relatorios', 'ver');
  const agenda = comercial && podeVerAgenda(acesso);
  const admin = ehAdministrador(acesso);
  const carteira = comercial && !admin && tem(acesso, 'crm', 'ver');

  return (
    <>
      <CabecalhoPagina
        titulo="Exportar"
        ajuda="Baixe os relatórios em planilha (XLSX ou CSV) ou PDF. O CSV usa ponto e vírgula e abre direto no Excel. Cada exportação fica registrada na auditoria."
      />

      {erro && (
        <p role="alert" className="mb-4 rounded-2xl border-2 border-vermelho/60 bg-vermelho/10 p-4 font-semibold text-vermelho">
          {erro}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {financeiro && (
          <form method="get" action={ACAO} className="painel grid content-start gap-3">
            <h2 className="text-xl font-bold">Para o contador</h2>
            <p className="text-sm text-texto-suave">
              Lançamentos do caixa e do período, com data, competência, descrição, categoria, valor, forma de pagamento, conta ou cartão, status e se tem
              comprovante. O período segue a competência.
            </p>
            <input type="hidden" name="relatorio" value="contador" />
            <Escolha rotulo="Caixa" nome="escopo" opcoes={CAIXAS} defaultValue={escopo} />
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="De" nome="de" type="date" defaultValue={de} required />
              <Campo rotulo="Até" nome="ate" type="date" defaultValue={ate} required />
            </div>
            <Escolha
              rotulo="Formato"
              nome="formato"
              opcoes={[
                { valor: 'xlsx', texto: 'Planilha Excel (XLSX)' },
                { valor: 'csv', texto: 'CSV (ponto e vírgula)' },
              ]}
            />
            <button type="submit" className="botao-principal">
              Baixar lançamentos
            </button>
          </form>
        )}

        {(financeiro || agenda) && (
          <form method="get" action={ACAO} className="painel grid content-start gap-3">
            <h2 className="text-xl font-bold">Relatórios</h2>
            <p className="text-sm text-texto-suave">
              DRE e Shows usam o período escolhido; Mês a mês mostra os 12 meses até a data final; Dívidas mostra a situação de hoje.
              {!financeiro && ' Sem acesso ao Financeiro, os shows saem sem valores.'}
            </p>
            <Escolha
              rotulo="Relatório"
              nome="relatorio"
              opcoes={[
                ...(financeiro
                  ? [
                      { valor: 'dre', texto: 'DRE' },
                      { valor: 'mes-a-mes', texto: 'Mês a mês' },
                      { valor: 'dividas', texto: 'Dívidas' },
                    ]
                  : []),
                ...(agenda ? [{ valor: 'shows', texto: 'Shows' }] : []),
              ]}
            />
            {financeiro && <Escolha rotulo="Caixa" nome="escopo" opcoes={CAIXAS} defaultValue={escopo} />}
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="De" nome="de" type="date" defaultValue={de} />
              <Campo rotulo="Até" nome="ate" type="date" defaultValue={ate} />
            </div>
            <Escolha
              rotulo="Formato"
              nome="formato"
              opcoes={[
                { valor: 'pdf', texto: 'PDF' },
                { valor: 'xlsx', texto: 'Planilha Excel (XLSX)' },
              ]}
            />
            <button type="submit" className="botao-principal">
              Baixar relatório
            </button>
          </form>
        )}

        {carteira && (
          <form method="get" action={ACAO} className="painel grid content-start gap-3">
            <h2 className="text-xl font-bold">Minha carteira</h2>
            <p className="text-sm text-texto-suave">Os clientes da sua carteira, com cidade, etiquetas e se o cadastro está incompleto.</p>
            <input type="hidden" name="relatorio" value="carteira" />
            <Escolha
              rotulo="Formato"
              nome="formato"
              opcoes={[
                { valor: 'xlsx', texto: 'Planilha Excel (XLSX)' },
                { valor: 'csv', texto: 'CSV (ponto e vírgula)' },
              ]}
            />
            <button type="submit" className="botao-principal">
              Baixar carteira
            </button>
          </form>
        )}

        {admin && (
          <form method="post" action={ACAO} className="painel grid content-start gap-3 border-amarelo/70">
            <h2 className="text-xl font-bold">Exportar tudo</h2>
            <p className="text-sm text-texto-suave">
              Todos os lançamentos (PJ e PF, todo o histórico) ou a base inteira do CRM. Por segurança, digite o código do app autenticador.
            </p>
            <Escolha
              rotulo="O que exportar"
              nome="relatorio"
              opcoes={[
                { valor: 'tudo-lancamentos', texto: 'Todos os lançamentos' },
                { valor: 'tudo-crm', texto: 'Base do CRM' },
              ]}
            />
            <Escolha
              rotulo="Formato"
              nome="formato"
              opcoes={[
                { valor: 'xlsx', texto: 'Planilha Excel (XLSX)' },
                { valor: 'csv', texto: 'CSV (ponto e vírgula)' },
              ]}
            />
            <Campo rotulo="Código do app autenticador" nome="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required />
            <button type="submit" className="botao-principal">
              Confirmar e baixar
            </button>
          </form>
        )}
      </div>
    </>
  );
}
