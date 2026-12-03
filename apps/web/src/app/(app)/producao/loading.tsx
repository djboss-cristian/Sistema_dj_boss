/** Skeleton de carregamento para Produção (kanban). */
function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse bg-borda/50 rounded ${className}`} aria-hidden="true" />;
}

export default function ProducaoLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-label="Carregando produção">
      <div className="grid gap-4 sm:grid-cols-3" aria-hidden="true">
        {[0, 1, 2].map((c) => (
          <section key={c} className="painel space-y-3">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </section>
        ))}
      </div>
    </div>
  );
}