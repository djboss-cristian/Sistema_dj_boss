import { Suspense } from 'react';

/** Skeleton genérico para cards/linhas. */
function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse bg-borda/50 rounded ${className}`} aria-hidden="true" />;
}

function SkeletonLinha() {
  return (
    <div className="flex items-center gap-4" aria-hidden="true">
      <Skeleton className="h-10 w-10 rounded" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
      </div>
      <Skeleton className="h-8 w-24 text-right" />
    </div>
  );
}

export default function FinanceiroLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-label="Carregando financeiro">
      {/* Header: saldo cards */}
      <div className="grid gap-4 sm:grid-cols-3" aria-hidden="true">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      {/* Vencendo 7 dias / Orçamento */}
      <div className="grid gap-4 lg:grid-cols-2" aria-hidden="true">
        <div className="painel space-y-3">
          <Skeleton className="h-6 w-1/3" />
          <SkeletonLinha />
          <SkeletonLinha />
          <SkeletonLinha />
        </div>
        <div className="painel space-y-3">
          <Skeleton className="h-6 w-1/3" />
          <SkeletonLinha />
          <SkeletonLinha />
        </div>
      </div>
      {/* Conteúdo da aba (tabela/lista) - skeletons de linhas */}
      <div className="painel space-y-2" aria-hidden="true">
        <SkeletonLinha />
        <SkeletonLinha />
        <SkeletonLinha />
        <SkeletonLinha />
        <SkeletonLinha />
      </div>
    </div>
  );
}