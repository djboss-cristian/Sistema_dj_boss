import type { Metadata } from 'next';
import { bancoConfigurado, supabaseConfigurado } from '@/lib/env';

export const metadata: Metadata = { title: 'Configuração pendente' };

export default function PaginaConfiguracaoPendente() {
  const faltando = [
    !supabaseConfigurado() && 'NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    !bancoConfigurado() && 'DATABASE_URL',
  ].filter(Boolean);

  return (
    <main className="mx-auto grid min-h-dvh max-w-xl place-content-center gap-3 px-4">
      <h1 className="text-3xl font-bold">Falta ligar o sistema ao banco</h1>
      {faltando.length ? (
        <>
          <p className="text-texto-suave">
            O DJ Boss ainda não sabe onde fica o banco de dados. Preencha no arquivo <code>.env</code> (veja{' '}
            <code>.env.example</code>):
          </p>
          <ul className="list-disc pl-6">
            {faltando.map((f) => (
              <li key={String(f)}>
                <code>{f}</code>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-texto-suave">Tudo configurado. <a className="font-semibold text-couro underline" href="/">Abrir o painel</a>.</p>
      )}
    </main>
  );
}
