import type { Metadata } from 'next';
import Link from 'next/link';
import { minhasVendas, type MinhaVenda, type PeriodoVendas, type Totais } from '@djboss/crm';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { NOME_BASE, textoDaRegra, valorDaRegraNoCampo } from '@/lib/comissao';
import { diaMes, mesPorExtenso } from '@/lib/formatar';
import { ehAdministrador } from '@djboss/core';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { AbasCrm } from '../componentes';
import { AjusteComissao } from './ajuste';

export const metadata: Metadata = { title: 'Minhas vendas e comissões' };

const PERIODOS: { valor: PeriodoVendas; texto: string }[] = [
  { valor: '3m', texto: '3 meses' },
  { valor: '6m', texto: '6 meses' },
  { valor: 'tudo', texto: 'Histórico' },
];

function BlocoTotais({ titulo, t }: { titulo: string; t: Totais }) {
  return (
    <section className="painel" aria-label={titulo}>
      <h2 className="text-lg font-bold">{titulo}</h2>
      <dl className="mt-2 grid grid-cols-3 gap-3">
        <div>
          <dt className="text-sm text-texto-suave">Shows</dt>
          <dd className="text-2xl font-bold tabular-nums">{t.shows}</dd>
        </div>
        <div>
          <dt className="text-sm text-texto-suave">Vendido</dt>
          <dd className="text-xl font-bold">
            <Valor centavos={t.vendidoCentavos} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-texto-suave">Sua comissão</dt>
          <dd className="text-xl font-bold">
            <Valor centavos={t.comissaoCentavos} />
          </dd>
        </div>
      </dl>
    </section>
  );
}

function LinhaVenda({ v, podeMudarBase }: { v: MinhaVenda; podeMudarBase: boolean }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span>
          <span className="font-semibold">
            {diaMes(v.data)} - {v.nome}
          </span>
          <span className="text-sm text-texto-suave"> · {v.cidade}</span>
        </span>
        <span className="flex flex-wrap items-baseline gap-x-4 text-sm">
          <span>
            Vendido <Valor centavos={v.valorCentavos} className="font-semibold" />
          </span>
          <span>
            Comissão <Valor centavos={v.comissaoCentavos} className="font-bold" />
          </span>
        </span>
      </div>
      <p className="mt-1 text-sm text-texto-suave">
        Base: {NOME_BASE[v.base]} (<Valor centavos={v.baseCentavos} />) · {textoDaRegra(v.regra, v.base)}
        {v.ajustada && ' (ajustada nesta venda)'}
        {v.parcelas &&
          (v.parcelas.total === 0
            ? ' · sem parcelas lançadas'
            : ` · ${v.parcelas.pagas} de ${v.parcelas.total} ${v.parcelas.total === 1 ? 'parcela paga' : 'parcelas pagas'}`)}
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-semibold underline">Ajustar comissão desta venda</summary>
        <div className="mt-2 max-w-lg">
          <AjusteComissao
            eventoId={v.eventoId}
            totalCentavos={v.valorCentavos}
            ajudaCentavos={v.ajudaCentavos}
            base={v.base}
            forma={v.regra.forma}
            valor={valorDaRegraNoCampo(v.regra)}
            ajustada={v.ajustada}
            podeMudarBase={podeMudarBase}
          />
        </div>
      </details>
    </li>
  );
}

export default async function PaginaMinhasVendas({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('crm');
  const sp = await searchParams;
  const pedido = Array.isArray(sp.periodo) ? sp.periodo[0] : sp.periodo;
  const periodo: PeriodoVendas = pedido === '6m' || pedido === 'tudo' ? pedido : '3m';
  const hoje = hojeEmSaoPaulo();
  const r = await minhasVendas(db(), acesso, { periodo, hoje });

  // Agrupa por ano para a data DD/MM não ficar ambígua no histórico (mais recentes primeiro).
  const porAno = new Map<string, MinhaVenda[]>();
  for (const v of [...r.vendas].reverse()) porAno.set(v.data.slice(0, 4), [...(porAno.get(v.data.slice(0, 4)) ?? []), v]);

  return (
    <>
      <CabecalhoPagina
        titulo="Minhas vendas e comissões"
        ajuda="Shows confirmados da sua carteira, com o valor vendido e a sua comissão. Ninguém além de você e do dono vê estes números."
      />
      <AbasCrm atual="/crm/vendas" />

      <div className="grid gap-4 md:grid-cols-2">
        <BlocoTotais titulo={mesPorExtenso(hoje)} t={r.totaisMes} />
        <BlocoTotais titulo={`Ano de ${hoje.slice(0, 4)}`} t={r.totaisAno} />
      </div>

      <section className="painel mt-4" aria-labelledby="t-vendas">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="t-vendas" className="text-xl font-bold">
              Shows vendidos
            </h2>
            <p className="ajuda">Sua comissão padrão: {textoDaRegra(r.padrao)}. O dono define. Você pode ajustar a comissão de uma venda; a base (cachê artístico ou valor total) só o dono muda.</p>
          </div>
          <nav aria-label="Período" className="flex flex-wrap gap-2">
            {PERIODOS.map((p) => (
              <Link
                key={p.valor}
                href={`/crm/vendas?periodo=${p.valor}`}
                aria-current={p.valor === periodo ? 'page' : undefined}
                className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
                  p.valor === periodo ? 'border-transparent bg-acento-suave text-acento' : 'border-borda hover:bg-superficie-2'
                }`}
              >
                {p.texto}
              </Link>
            ))}
          </nav>
        </div>

        {r.vendas.length === 0 ? (
          <p className="mt-3 text-sm text-texto-suave">
            Nenhum show vendido neste período. Quando você fechar uma venda no funil, ela aparece aqui com a comissão.
          </p>
        ) : (
          [...porAno].map(([ano, vendas]) => (
            <div key={ano} className="mt-4">
              <h3 className="font-bold text-texto-suave">{ano}</h3>
              <ul className="divide-y divide-borda">
                {vendas.map((v) => (
                  <LinhaVenda key={v.eventoId} v={v} podeMudarBase={ehAdministrador(acesso)} />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </>
  );
}
