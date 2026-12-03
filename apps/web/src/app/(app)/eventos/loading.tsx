/** Carregando a agenda: título, controles e a grade do mês com os mesmos raios da tela. */
function Bloco({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-full bg-borda/60 ${className}`} aria-hidden="true" />;
}

export default function AgendaCarregando() {
  return (
    <div role="status" aria-label="Carregando a agenda" className="space-y-5">
      <Bloco className="h-9 w-40" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Bloco className="h-12 w-72" />
        <Bloco className="h-11 w-56" />
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-card border border-borda bg-borda" aria-hidden="true">
        {Array.from({ length: 35 }, (_, i) => (
          <div key={i} className="min-h-24 bg-superficie p-2">
            <div className="h-6 w-6 animate-pulse rounded-full bg-borda/60" />
          </div>
        ))}
      </div>
    </div>
  );
}
