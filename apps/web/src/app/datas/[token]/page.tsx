import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { datasLivresPorToken } from '@djboss/crm';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { FormularioData } from './formulario-data';

export const metadata: Metadata = { title: 'Datas livres', robots: { index: false } };
export const dynamic = 'force-dynamic';

/**
 * Página pública (sem login) com os dias livres dos meses do link.
 * Mostra só datas: nunca show, cliente, cidade de show ou valor.
 */
export default async function PaginaDatas({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) notFound();
  const hoje = hojeEmSaoPaulo();
  const r = await datasLivresPorToken(db(), token, hoje).catch(() => null);
  if (!r) notFound();

  const porMes = new Map<string, string[]>();
  for (const d of r.datas) {
    const m = d.slice(0, 7);
    porMes.set(m, [...(porMes.get(m) ?? []), d]);
  }
  const nomeMes = (m: string) =>
    new Date(`${m}-01T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-start gap-4 px-4 py-8">
      <header>
        <h1 className="text-3xl font-bold">Datas livres</h1>
        <p className="mt-1 text-texto-suave">Escolha uma data disponível e peça o orçamento. A gente responde no WhatsApp.</p>
      </header>

      {r.datas.length === 0 ? (
        <p className="painel">Nenhuma data livre nestes meses. Fale com a gente no WhatsApp.</p>
      ) : (
        <section className="painel" aria-label="Dias disponíveis">
          {[...porMes.entries()].map(([mes, dias]) => (
            <div key={mes} className="py-2">
              <p className="font-semibold capitalize">{nomeMes(mes)}</p>
              <p className="mt-1 flex flex-wrap gap-1 text-sm">
                {dias.map((d) => (
                  <span key={d} className="chip bg-superficie-2">
                    {Number(d.slice(8, 10))}
                  </span>
                ))}
              </p>
            </div>
          ))}
        </section>
      )}

      {r.datas.length > 0 && <FormularioData token={token} datas={r.datas} />}
    </main>
  );
}
