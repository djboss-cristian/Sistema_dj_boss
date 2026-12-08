import type { Metadata } from 'next';
import Link from 'next/link';
import { listarParaConfirmar } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';

export const metadata: Metadata = { title: 'Para confirmar' };

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

export default async function PaginaParaConfirmar({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro', 'editar');
  const sp = await searchParams;
  const confirmado = typeof sp.confirmado === 'string' && /^[0-9a-f-]{36}$/.test(sp.confirmado) ? sp.confirmado : null;
  const cupons = await listarParaConfirmar(db(), acesso);

  return (
    <>
      <CabecalhoPagina
        titulo="Para confirmar"
        ajuda="Cupons enviados pelo celular. Nada entra no Financeiro antes de você conferir e confirmar."
        acao={
          <Link href="/cupom" className="botao-secundario">
            Enviar cupom
          </Link>
        }
      />
      {confirmado && (
        <p role="status" className="painel mb-4 border-verde/50 font-semibold text-verde">
          Cupom confirmado.{' '}
          <Link href={`/financeiro/lancamentos/${confirmado}`} className="underline">
            Ver o lançamento
          </Link>
        </p>
      )}
      {sp.descartado === '1' && (
        <p role="status" className="painel mb-4 font-semibold">
          Cupom descartado. A foto foi apagada.
        </p>
      )}
      {cupons.length === 0 ? (
        <div className="painel max-w-prose">
          <p className="font-semibold">Nenhum cupom para confirmar.</p>
          <p className="mt-1 text-texto-suave">Quando alguém enviar a foto de um cupom, ela aparece aqui.</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {cupons.map((c) => (
            <li key={c.cupomId}>
              <Link
                href={`/financeiro/cupons/${c.cupomId}`}
                className="painel flex items-center gap-4 p-3 hover:border-acento/60"
                aria-label={`Conferir cupom ${c.estabelecimento ?? 'sem estabelecimento'}, enviado por ${c.enviadoPorNome}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- foto privada: link temporário pela rota */}
                <img
                  src={`/financeiro/cupons/${c.cupomId}/foto`}
                  alt=""
                  loading="lazy"
                  className="h-20 w-16 shrink-0 rounded-lg border border-borda bg-superficie-2 object-cover"
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="truncate font-semibold">{c.estabelecimento ?? 'Estabelecimento não lido'}</span>
                    <Valor centavos={c.valorTotalCentavos} className="font-bold" />
                  </span>
                  <span className="text-sm text-texto-suave">
                    {c.data ? `Compra em ${dataBR(c.data)} · ` : ''}
                    Enviado por {c.enviadoPorNome} em {quando(c.criadoEm)}
                  </span>
                  {c.erroLeitura && <span className="text-sm font-semibold text-amarelo">{c.erroLeitura}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
