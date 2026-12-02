import Link from 'next/link';

export default function NaoEncontrado() {
  return (
    <main className="mx-auto grid min-h-[60dvh] max-w-xl place-content-center gap-3 px-4">
      <h1 className="text-3xl font-bold">Página não encontrada</h1>
      <p className="text-texto-suave">Este endereço não existe ou não faz parte do seu acesso.</p>
      <Link href="/" className="botao-principal w-fit">
        Voltar ao painel
      </Link>
    </main>
  );
}
