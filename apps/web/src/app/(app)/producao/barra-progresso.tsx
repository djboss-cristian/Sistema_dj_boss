/** Barra "pronto para o show": amarela abaixo de 100%, verde em 100%. O texto também diz o estado (cor não é o único sinal). */
export function textoDoProgresso(p: { pct: number; faltam: number }): string {
  return p.pct >= 100 ? '100% · Pronto' : `${p.pct}% · faltam ${p.faltam}`;
}

export function BarraProgresso({ progresso, grande = false }: { progresso: { pct: number; faltam: number }; grande?: boolean }) {
  const pronto = progresso.pct >= 100;
  return (
    <div className={grande ? 'mt-3' : 'mt-2'}>
      <div
        className={`overflow-hidden rounded-full bg-superficie-2 ${grande ? 'h-2.5' : 'h-1.5'}`}
        role="progressbar"
        aria-label="Pronto para o show"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progresso.pct}
        aria-valuetext={textoDoProgresso(progresso)}
      >
        <div className={`h-full rounded-full ${pronto ? 'bg-verde' : 'bg-amarelo'}`} style={{ width: `${progresso.pct}%` }} />
      </div>
      <p className={`mt-1 text-xs font-semibold ${pronto ? 'text-verde' : 'text-amarelo'} ${grande ? 'sm:text-sm' : ''}`}>{textoDoProgresso(progresso)}</p>
    </div>
  );
}
