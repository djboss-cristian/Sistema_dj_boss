import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { tem } from '@djboss/core';
import { podeEnviarCupom } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { obterAcesso } from '@/lib/sessao';
import { EnviarCupom } from './enviar-cupom';

export const metadata: Metadata = { title: 'Enviar cupom' };

/** Foto do cupom pelo celular. Financeiro ou Produção com edição; quem não pode enviar não vê a página. */
export default async function PaginaEnviarCupom() {
  const acesso = await obterAcesso();
  if (!podeEnviarCupom(acesso)) notFound();
  return (
    <div className="max-w-xl">
      <CabecalhoPagina
        titulo="Enviar cupom"
        ajuda="Tire a foto do cupom fiscal da despesa. O valor é lido e o financeiro confirma antes de lançar."
      />
      <EnviarCupom usuarioId={acesso.usuarioId} />
      {tem(acesso, 'financeiro', 'editar') && (
        <p className="mt-6">
          <Link href="/financeiro/cupons" className="font-semibold underline">
            Ver cupons para confirmar
          </Link>
        </p>
      )}
    </div>
  );
}
