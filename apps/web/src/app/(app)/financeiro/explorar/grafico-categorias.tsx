import { formatarReais, type GastosPorCategoria } from '@djboss/financeiro';

/**
 * Gastos por categoria em barras horizontais, em HTML puro (sem biblioteca).
 * Uma cor só (a de saída do app, validada nos dois temas), barras ordenadas do maior para o menor,
 * valor e percentual escritos ao lado em cor de texto. A mesma informação está na tabela logo abaixo.
 */
export function GraficoCategorias({ dados, total }: { dados: GastosPorCategoria[]; total: number }) {
  const maior = Math.max(...dados.map((d) => d.valorCentavos), 1);
  return (
    <ul className="grid gap-3" aria-label="Gastos por categoria">
      {dados.map((d) => {
        const pct = total > 0 ? (d.valorCentavos / total) * 100 : 0;
        const largura = Math.max((d.valorCentavos / maior) * 100, 1.5);
        return (
          <li key={d.categoriaId ?? 'sem-categoria'} className="group">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold">{d.categoria}</span>
              <span className="shrink-0 whitespace-nowrap tabular-nums">
                {formatarReais(d.valorCentavos)} <span className="text-texto-suave">· {pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>
              </span>
            </div>
            {/* A barra só ilustra: o texto acima já diz tudo. */}
            <div
              aria-hidden
              className="mt-1.5 h-3 rounded-full bg-superficie-2"
              title={`${d.categoria}: ${formatarReais(d.valorCentavos)} (${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do período)`}
            >
              <div
                className="h-3 rounded-full bg-grafico-saida transition-[width,opacity] duration-500 ease-[var(--curva)] group-hover:opacity-90"
                style={{ width: `${largura}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
