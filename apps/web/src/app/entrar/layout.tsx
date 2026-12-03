export default function LayoutEntrar({ children }: { children: React.ReactNode }) {
  return (
    <main className="fundo-brilho grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3 px-2">
          <span aria-hidden className="grid h-11 w-11 place-items-center rounded-2xl bg-acento text-lg font-semibold text-sobre-acento shadow-suave">
            DJ
          </span>
          <div>
            <p className="text-2xl font-semibold leading-none tracking-tight">DJ Boss</p>
            <p className="mt-1 text-sm text-texto-suave">Gestão da operação artística</p>
          </div>
        </div>
        <div className="vidro rounded-camada p-6 sm:p-8">{children}</div>
      </div>
    </main>
  );
}
