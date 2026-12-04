import type { Metadata } from 'next';
import { FormularioEntrar } from './formulario-entrar';

export const metadata: Metadata = { title: 'Entrar' };

const AVISOS: Record<string, string> = {
  inatividade: 'Sua sessão foi encerrada depois de um tempo sem uso. Entre de novo.',
  'aparelho-desconectado': 'O administrador desconectou este aparelho. Entre de novo para continuar.',
  'aparelho-desconhecido': 'Entre de novo para registrar este aparelho.',
  'sem-cadastro': 'Este e-mail não tem acesso ao DJ Boss. Peça ao administrador para cadastrar você.',
};

export default async function PaginaEntrar({ searchParams }: PageProps<'/entrar'>) {
  const { motivo } = await searchParams;
  const aviso = typeof motivo === 'string' ? AVISOS[motivo] : undefined;
  return (
    <>
      <h1 className="text-2xl font-bold">Entrar</h1>
      <p className="ajuda mb-5 mt-1">Use seu e-mail e senha. Em seguida, o código do app autenticador.</p>
      {aviso && (
        <p role="status" className="mb-4 rounded-xl border border-amarelo/50 bg-amarelo/10 p-3 text-sm">
          {aviso}
        </p>
      )}
      <FormularioEntrar
        sairAntes={motivo === 'sem-cadastro' || motivo === 'aparelho-desconectado' || motivo === 'aparelho-desconhecido'}
        soNesteAparelho={motivo === 'aparelho-desconectado' || motivo === 'aparelho-desconhecido'}
      />
    </>
  );
}
