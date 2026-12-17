import type { Metadata } from 'next';
import { FormularioPedirData } from './formulario-pedir-data';

export const metadata: Metadata = { title: 'Datas livres', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default function PaginaDatasLivresPublica() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-4 px-4 py-8">
      <header>
        <h1 className="text-3xl font-bold">Datas livres</h1>
        <p className="mt-1 text-texto-suave">
          Escolha um dia livre para o seu evento. Pedir uma data não compromete: a gente confirma por WhatsApp.
        </p>
      </header>
      <FormularioPedirData />
    </main>
  );
}
