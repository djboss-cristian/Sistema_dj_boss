/** Título da tela e a linha de ajuda que explica para que ela serve. */
export function CabecalhoPagina({ titulo, ajuda, acao }: { titulo: string; ajuda: string; acao?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-prose">
        <h1 className="text-3xl font-bold sm:text-4xl">{titulo}</h1>
        <p className="mt-1 text-texto-suave">{ajuda}</p>
      </div>
      {acao}
    </header>
  );
}

export function EmBreve({ fase, oQueVem }: { fase: number; oQueVem: string }) {
  return (
    <div className="painel max-w-prose">
      <p className="font-semibold">Esta área chega na Fase {fase}.</p>
      <p className="mt-1 text-texto-suave">{oQueVem}</p>
    </div>
  );
}
