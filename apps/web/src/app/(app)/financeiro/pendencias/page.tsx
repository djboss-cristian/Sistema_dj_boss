import type { Metadata } from 'next';
import Link from 'next/link';
import { pendenciasFinanceiro } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';
import { escopoAtual } from '@/lib/escopo';

export const metadata: Metadata = { title: 'Pendências' };

function Secao({
  titulo,
  itens,
  total,
  hrefMais,
  icone,
}: {
  titulo: string;
  itens: { id: string; descricao: string; detalhe?: string; href?: string; valorCentavos?: number | null }[];
  total: number;
  hrefMais?: string;
  icone: React.ReactNode;
}) {
  return (
    <section className="painel" aria-labelledby={titulo.toLowerCase().replace(' ', '-')}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={titulo.toLowerCase().replace(' ', '-')} className="text-xl font-semibold flex items-center gap-2">
          {icone}
          {titulo}
          <span className="text-sm font-normal text-texto-suave">({total})</span>
        </h2>
        {hrefMais && total > itens.length && (
          <Link href={hrefMais} className="text-sm font-semibold underline text-texto-suave">
            Ver todas
          </Link>
        )}
      </div>
      {itens.length === 0 ? (
        <p className="mt-2 text-texto-suave">Nada pendente.</p>
      ) : (
        <ul className="mt-2 divide-y divide-borda">
          {itens.map((i) => (
            <li key={i.id} className="py-2">
              {i.href ? (
                <Link href={i.href} className="flex items-baseline justify-between gap-3 hover:underline">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{i.descricao}</p>
                    {i.detalhe && <p className="text-xs text-texto-suave truncate">{i.detalhe}</p>}
                  </div>
                  {i.valorCentavos != null && <Valor centavos={i.valorCentavos} className="shrink-0 font-semibold" />}
                </Link>
              ) : (
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{i.descricao}</p>
                    {i.detalhe && <p className="text-xs text-texto-suave truncate">{i.detalhe}</p>}
                  </div>
                  {i.valorCentavos != null && <Valor centavos={i.valorCentavos} className="shrink-0 font-semibold" />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function PaginaPendencias() {
  const acesso = await exigirModulo('financeiro', 'ver');
  const escopo = await escopoAtual();
  const p = await pendenciasFinanceiro(db(), acesso, { escopo });

  const somaPendentes = p.totais.semValor + p.totais.semCategoria + p.totais.naoConciliados + p.totais.cupons;

  return (
    <>
      <CabecalhoPagina
        titulo={`Pendências · ${escopo.toUpperCase()}`}
        ajuda="O que precisa da sua atenção antes de fechar o mês. Cada item tem link direto para resolver."
        acao={somaPendentes > 0 ? (
          <span className="rounded-full bg-amarelo/10 text-amarelo px-3 py-1 text-sm font-semibold">
            {somaPendentes} item{somaPendentes > 1 ? 's' : ''} pendente{somaPendentes > 1 ? 's' : ''}
          </span>
        ) : (
          <span className="rounded-full bg-verde/10 text-verde px-3 py-1 text-sm font-semibold">Tudo em dia</span>
        )}
      />

      <div className="grid gap-4">
        <Secao
          titulo="Sem valor"
          itens={p.semValor}
          total={p.totais.semValor}
          hrefMais="/financeiro/lancamentos?periodo=tudo&status=pendente_valor"
          icone={<span className="text-amarelo" aria-hidden>⧗</span>}
        />
        <Secao
          titulo="Sem categoria"
          itens={p.semCategoria}
          total={p.totais.semCategoria}
          hrefMais="/financeiro/lancamentos?periodo=tudo&busca=sem+categoria"
          icone={<span className="text-texto-suave" aria-hidden>🏷️</span>}
        />
        <Secao
          titulo="Não conciliados"
          itens={p.naoConciliados}
          total={p.totais.naoConciliados}
          hrefMais="/financeiro/conciliacao"
          icone={<span className="text-texto-suave" aria-hidden>🔄</span>}
        />
        <Secao
          titulo="Cupons para confirmar"
          itens={p.cuponsParaConfirmar}
          total={p.totais.cupons}
          hrefMais="/financeiro/cupons"
          icone={<span className="text-texto-suave" aria-hidden>🧾</span>}
        />
      </div>

      {somaPendentes === 0 && (
        <p className="painel max-w-prose font-semibold text-verde text-center mt-8">
          Nenhuma pendência no momento. O financeiro está em dia.
        </p>
      )}
    </>
  );
}