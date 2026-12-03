/** Carregando o CRM: título, abas em chips e cartões. */
function Bloco({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={`animate-pulse bg-borda/60 ${className}`} style={style} aria-hidden="true" />;
}

export default function CrmCarregando() {
  return (
    <div role="status" aria-label="Carregando o CRM" className="space-y-5">
      <Bloco className="h-9 w-40 rounded-full" />
      <div className="flex flex-wrap gap-2">
        {[20, 16, 18, 16, 20].map((w, i) => (
          <Bloco key={i} className="h-9 rounded-full" style={{ width: `${w * 4}px` }} />
        ))}
      </div>
      <div className="grid auto-cols-[17rem] grid-flow-col gap-3 overflow-hidden">
        {[0, 1, 2].map((c) => (
          <div key={c} className="space-y-2 rounded-card border border-borda bg-superficie-2/70 p-2">
            <Bloco className="h-5 w-24 rounded-full" />
            <Bloco className="h-28 rounded-2xl" />
            <Bloco className="h-28 rounded-2xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
