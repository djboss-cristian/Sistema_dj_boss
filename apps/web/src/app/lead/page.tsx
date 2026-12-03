import type { Metadata } from 'next';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { FormularioLead } from './formulario-lead';

export const metadata: Metadata = { title: 'Pedir orçamento', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Página pública (sem login): link da bio e do site. */
export default function PaginaLead() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-4 px-4 py-8">
      <header>
        <h1 className="text-3xl font-bold">Leve o show para o seu evento</h1>
        <p className="mt-1 text-texto-suave">Conte a cidade e a data. A gente responde pelo WhatsApp.</p>
      </header>
      <FormularioLead hoje={hojeEmSaoPaulo()} />
    </main>
  );
}
