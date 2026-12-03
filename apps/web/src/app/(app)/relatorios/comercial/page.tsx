import type { Metadata } from 'next';
import Link from 'next/link';
import { ehAdministrador } from '@djboss/core';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { deslocar, intervaloDe, relatorioComercial, rotuloDoIntervalo, type LinhaComercial } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { dataValida, Pilulas, primeiro } from '../partes';

export const metadata: Metadata = { title: 'Relatório comercial' };

const taxa = (bp: number | null) => (bp == null ? '—' : `${Math.round(bp / 100)}%`);

function Celulas({ l }: { l: LinhaComercial }) {
  const abertas = l.abertas.lead + l.abertas.qualificado + l.abertas.proposta + l.abertas.negociacao;
  return (
    <>
      <td className="px-3 py-3 text-right tabular-nums">{l.novas}</td>
      <td className="px-3 py-3 text-right tabular-nums">{l.propostas}</td>
      <td className="px-3 py-3 text-right">
        <span className="tabular-nums">{l.fechadas}</span>
        {l.valorFechadoCentavos > 0 && (
          <span className="block text-xs text-texto-suave">
            <Valor centavos={l.valorFechadoCentavos} />
          </span>
        )}
      </td>
      <td className="px-3 py-3 text-right tabular-nums">{l.perdidas}</td>
      <td className="px-3 py-3 text-right font-semibold tabular-nums">{taxa(l.taxaFechamentoBp)}</td>
      <td className="px-4 py-3 text-right">
        <span className="tabular-nums">{abertas}</span>
        <span className="block text-xs text-texto-suave">
          {l.abertas.lead} lead · {l.abertas.qualificado} qualif. · {l.abertas.proposta} prop. · {l.abertas.negociacao} negoc.
        </span>
        {l.valorEmAbertoCentavos > 0 && (
          <span className="block text-xs text-texto-suave">
            <Valor centavos={l.valorEmAbertoCentavos} /> em jogo
          </span>
        )}
      </td>
    </>
  );
}

export default async function PaginaComercial({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('crm');
  await exigirModulo('relatorios');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const g = (['semana', 'mes'] as const).find((x) => x === primeiro(sp.g)) ?? 'mes';
  const ref = dataValida(primeiro(sp.ref)) ?? hoje;
  const intervalo = intervaloDe(g, ref);
  const r = await relatorioComercial(db(), acesso, intervalo);
  const link = (gg: string, rr: string) => `/relatorios/comercial?${new URLSearchParams({ g: gg, ref: rr })}`;
  const admin = ehAdministrador(acesso);

  return (
    <>
      <CabecalhoPagina
        titulo="Comercial"
        ajuda={`${admin ? 'Por vendedor (dono da carteira do cliente).' : 'Só a sua carteira.'} Novas, propostas, fechadas e perdidas contam pela data em que aconteceram. "Em aberto" é a foto de agora.`}
      />
      <div className="mb-6 grid gap-3">
        <Pilulas
          atual={g}
          opcoes={[
            { valor: 'semana', texto: 'Semana', href: link('semana', ref) },
            { valor: 'mes', texto: 'Mês', href: link('mes', ref) },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Link href={link(g, deslocar(g, ref, -1))} className="botao-secundario min-h-10 min-w-0 px-3">
            ‹ Anterior
          </Link>
          <p className="min-w-52 text-center font-semibold" aria-live="polite">
            {rotuloDoIntervalo(g, ref)}
          </p>
          <Link href={link(g, deslocar(g, ref, 1))} className="botao-secundario min-h-10 min-w-0 px-3">
            Próximo ›
          </Link>
        </div>
      </div>

      {/* Mobile: cards */}
      <ul className="grid gap-3 sm:hidden" aria-label="Resultado comercial por vendedor">
        {r.vendedores.length === 0 && <li className="painel text-texto-suave">Nenhuma negociação para mostrar.</li>}
        {r.vendedores.map((v) => (
          <li key={v.vendedorId} className="painel">
            <p className="font-semibold">{v.nome}</p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-texto-suave">Novas</dt><dd className="font-semibold tabular-nums">{v.novas}</dd></div>
              <div><dt className="text-texto-suave">Propostas</dt><dd className="font-semibold tabular-nums">{v.propostas}</dd></div>
              <div><dt className="text-texto-suave">Fechadas</dt><dd className="font-semibold">{v.fechadas}{v.valorFechadoCentavos > 0 && <span className="block text-xs text-texto-suave"><Valor centavos={v.valorFechadoCentavos} /></span>}</dd></div>
              <div><dt className="text-texto-suave">Perdidas</dt><dd className="font-semibold tabular-nums">{v.perdidas}</dd></div>
              <div><dt className="text-texto-suave">Taxa de fechamento</dt><dd className="font-semibold tabular-nums">{taxa(v.taxaFechamentoBp)}</dd></div>
              <div>
                <dt className="text-texto-suave">Em aberto</dt>
                <dd className="font-semibold tabular-nums">{v.abertas.lead + v.abertas.qualificado + v.abertas.proposta + v.abertas.negociacao}</dd>
                <dd className="text-xs text-texto-suave">{v.abertas.lead} lead · {v.abertas.qualificado} qualif. · {v.abertas.proposta} prop. · {v.abertas.negociacao} negoc.</dd>
                {v.valorEmAbertoCentavos > 0 && <dd className="text-xs text-texto-suave"><Valor centavos={v.valorEmAbertoCentavos} /> em jogo</dd>}
              </div>
            </dl>
          </li>
        ))}
        {r.vendedores.length > 1 && (
          <li className="painel bg-superficie-2 font-semibold">
            <p>Total</p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-texto-suave">Novas</dt><dd className="tabular-nums">{r.total.novas}</dd></div>
              <div><dt className="text-texto-suave">Propostas</dt><dd className="tabular-nums">{r.total.propostas}</dd></div>
              <div><dt className="text-texto-suave">Fechadas</dt><dd>{r.total.fechadas}</dd></div>
              <div><dt className="text-texto-suave">Perdidas</dt><dd className="tabular-nums">{r.total.perdidas}</dd></div>
              <div><dt className="text-texto-suave">Taxa de fechamento</dt><dd className="tabular-nums">{taxa(r.total.taxaFechamentoBp)}</dd></div>
              <div>
                <dt className="text-texto-suave">Em aberto</dt>
                <dd className="tabular-nums">{r.total.abertas.lead + r.total.abertas.qualificado + r.total.abertas.proposta + r.total.abertas.negociacao}</dd>
              </div>
            </dl>
          </li>
        )}
      </ul>

      {/* Desktop: tabela */}
      <section className="hidden overflow-x-auto p-0 sm:block">
        <table className="w-full min-w-[48rem] text-sm">
          <caption className="sr-only">Resultado comercial por vendedor</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="px-4 py-3 font-semibold">Vendedor</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Novas</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Propostas</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Fechadas</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Perdidas</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold" title="Fechadas ÷ (fechadas + perdidas)">Taxa de fechamento</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Em aberto agora</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {r.vendedores.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-3 text-texto-suave">Nenhuma negociação para mostrar.</td></tr>
            )}
            {r.vendedores.map((v) => (
              <tr key={v.vendedorId}>
                <th scope="row" className="px-4 py-3 text-left font-semibold">{v.nome}</th>
                <Celulas l={v} />
              </tr>
            ))}
          </tbody>
          {r.vendedores.length > 1 && (
            <tfoot className="border-t-2 border-borda bg-superficie-2 font-semibold">
              <tr>
                <th scope="row" className="px-4 py-3 text-left">Total</th>
                <Celulas l={r.total} />
              </tr>
            </tfoot>
          )}
        </table>
      </section>
      <p className="ajuda mt-3">
        Taxa de fechamento: das negociações decididas no período, quantas foram fechadas. Valor fechado é o valor proposto na negociação.
      </p>
    </>
  );
}
