import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { alertasDeOrcamento, custoMensal, hojeEmSaoPaulo, listarCategorias } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { mesDaUrl, valorParaCampo } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { salvarOrcamentoAcao } from '../acoes';
import { SeletorMes, Valor } from '../componentes';

export const metadata: Metadata = { title: 'Orçamento' };

export default async function PaginaOrcamento({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const mes = mesDaUrl((await searchParams).mes, hojeEmSaoPaulo());
  const [categorias, alertas, custo] = await Promise.all([
    listarCategorias(db(), acesso),
    alertasDeOrcamento(db(), acesso, mes),
    custoMensal(db(), acesso, mes),
  ]);
  const despesas = categorias.filter((c) => c.tipo === 'despesa');

  return (
    <>
      <CabecalhoPagina
        titulo="Orçamento"
        ajuda="Um limite por mês para cada categoria de despesa. Quando o gasto chega ao limite, o aviso aparece aqui e no Painel do dia."
      />
      <div className="mb-4">
        <SeletorMes mes={mes} caminho="/financeiro/orcamento" />
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {despesas.map((c) => {
          const a = alertas.find((x) => x.categoriaId === c.id);
          const gasto = a?.gastoCentavos ?? custo.porCategoria.find((x) => x.categoriaId === c.id)?.totalCentavos ?? 0;
          const barra = a ? Math.min(100, a.percentual) : 0;
          const cor = !a ? 'bg-cinza' : a.atingido ? 'bg-vermelho' : a.percentual >= 80 ? 'bg-amarelo' : 'bg-verde';
          return (
            <li key={c.id} className={`painel ${a?.atingido ? 'border-vermelho/60' : ''}`}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-semibold">{c.nome}</p>
                <p className="text-sm">
                  <Valor centavos={gasto} className="font-semibold" />
                  {a && (
                    <span className="text-texto-suave">
                      {' '}
                      de <Valor centavos={a.limiteCentavos} />
                    </span>
                  )}
                </p>
              </div>
              {a ? (
                <>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-superficie-2"
                    role="progressbar"
                    aria-valuenow={a.percentual}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${a.percentual}% do limite de ${c.nome}`}
                  >
                    <div className={`h-full ${cor}`} style={{ width: `${barra}%` }} />
                  </div>
                  <p className={`mt-1 text-sm ${a.atingido ? 'font-semibold text-vermelho' : 'text-texto-suave'}`}>
                    {a.atingido ? `Limite atingido (${a.percentual}%).` : `${a.percentual}% do limite.`}
                  </p>
                </>
              ) : (
                <p className="ajuda mt-1">Sem limite definido.</p>
              )}
              {podeEditar && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-semibold underline">{a ? 'Mudar limite' : 'Definir limite'}</summary>
                  <Formulario acao={salvarOrcamentoAcao} rotulo="Salvar limite" limparAoSalvar={false} className="mt-3 grid gap-3">
                    <input type="hidden" name="categoriaId" value={c.id} />
                    <Campo
                      rotulo="Limite por mês (R$)"
                      nome="limite"
                      inputMode="decimal"
                      defaultValue={valorParaCampo(a?.limiteCentavos)}
                      ajuda="Deixe vazio para tirar o limite."
                    />
                  </Formulario>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
