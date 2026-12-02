export default function LayoutEntrar({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="costura mb-6 rounded-2xl bg-couro px-6 py-7 text-sobre-couro">
          <p className="font-titulo text-4xl font-bold">DJ Boss</p>
          <p className="mt-1 text-sobre-couro/85">Gestão da operação artística</p>
        </div>
        <div className="painel">{children}</div>
      </div>
    </main>
  );
}
