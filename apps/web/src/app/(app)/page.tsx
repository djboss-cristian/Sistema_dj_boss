import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { aparelhosRecentes, dataHora, tem } from '@djboss/core';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';

export const metadata: Metadata = { title: 'Painel do dia' };

export default async function PainelDoDia() {
  const acesso = await obterAcesso();
  const aparelhoAtual = (await cookies()).get('djb_aparelho')?.value ?? '';
  const novos = await aparelhosRecentes(db(), acesso.usuarioId, aparelhoAtual);
  const primeiroNome = acesso.nome.split(' ')[0];

  return (
    <>
      <CabecalhoPagina titulo={`Olá, ${primeiroNome}`} ajuda="O resumo do dia aparece aqui: shows, contas a pagar e pendências." />

      {novos.length > 0 && (
        <div role="alert" className="mb-6 rounded-2xl border-2 border-amarelo bg-amarelo/10 p-4">
          <p className="font-semibold">Sua conta foi acessada de um aparelho novo</p>
          <ul className="mt-1 text-sm text-texto-suave">
            {novos.map((a) => (
              <li key={a.primeiroAcesso.toISOString()}>
                {a.descricao}, em {dataHora(a.primeiroAcesso)}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm">Se não foi você, troque a senha e avise o administrador.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {tem(acesso, 'financeiro', 'ver') && (
          <section className="painel">
            <h2 className="text-xl font-bold">Financeiro</h2>
            <p className="mt-1 text-texto-suave">Caixas, contas e cartões já podem ser cadastrados. Lançamentos chegam na Fase 2.</p>
            <Link href="/financeiro" className="botao-secundario mt-4 w-full sm:w-auto">
              Abrir financeiro
            </Link>
          </section>
        )}
        {tem(acesso, 'eventos', 'ver') && (
          <section className="painel">
            <h2 className="text-xl font-bold">Shows</h2>
            <p className="mt-1 text-texto-suave">A agenda com status verde, amarelo e cinza chega na Fase 3.</p>
          </section>
        )}
      </div>
    </>
  );
}
