import type { FormatoExportacao, RelatorioExportavel } from '@djboss/relatorios';

/** Botões de exportação de um relatório (baixam o arquivo; cada exportação fica na auditoria). */
export function BotoesExportar({
  relatorio,
  formatos,
  filtros = {},
}: {
  relatorio: RelatorioExportavel;
  formatos: FormatoExportacao[];
  filtros?: Record<string, string | null | undefined>;
}) {
  const href = (formato: string) => {
    const q = new URLSearchParams({ relatorio, formato });
    for (const [k, v] of Object.entries(filtros)) if (v) q.set(k, v);
    return `/relatorios/exportar/arquivo?${q}`;
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Exportar este relatório">
      <span className="text-texto-suave">Exportar:</span>
      {formatos.map((f) => (
        <a key={f} href={href(f)} download className="inline-flex min-h-10 items-center rounded-full border border-borda px-3 font-semibold hover:bg-superficie-2">
          {f.toUpperCase()}
        </a>
      ))}
    </div>
  );
}
