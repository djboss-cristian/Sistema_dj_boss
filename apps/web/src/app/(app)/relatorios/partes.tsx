import Link from 'next/link';
import { ESCOPOS, formatarReais, type Escopo } from '@djboss/financeiro';
import { trocarEscopoAcao } from '../financeiro/acoes-gerais';

/** PJ ou PF: o mesmo seletor do Financeiro (a escolha vale para os dois lugares). */
export function EscolhaEscopo({ escopo }: { escopo: Escopo }) {
  return (
    <form action={trocarEscopoAcao} className="mb-4 inline-flex rounded-xl border border-borda bg-superficie p-1" aria-label="Escolher o caixa">
      {ESCOPOS.map((e) => (
        <button
          key={e.valor}
          type="submit"
          name="escopo"
          value={e.valor}
          aria-pressed={escopo === e.valor}
          className="min-h-10 rounded-lg px-4 text-sm font-semibold text-texto-suave aria-pressed:bg-acento aria-pressed:text-sobre-acento"
        >
          {e.longo}
        </button>
      ))}
    </form>
  );
}

/**
 * Variação contra outro período, com seta e palavra (nunca só cor).
 * `subirEhBom`: entradas e resultado sim; saídas não.
 */
export function Variacao({ atual, antes, rotulo, subirEhBom = true }: { atual: number; antes: number; rotulo: string; subirEhBom?: boolean }) {
  if (antes === 0 && atual === 0) return <p className="text-sm text-texto-suave">{rotulo}: sem movimento</p>;
  if (antes === 0) return <p className="text-sm text-texto-suave">{rotulo}: não teve movimento</p>;
  const pct = Math.round(((atual - antes) / Math.abs(antes)) * 100);
  if (pct === 0) return <p className="text-sm text-texto-suave">{rotulo}: igual ({formatarReais(antes)})</p>;
  const subiu = pct > 0;
  const bom = subiu === subirEhBom;
  return (
    <p className="text-sm text-texto-suave">
      {rotulo}:{' '}
      <span className={`font-semibold ${bom ? 'text-verde' : 'text-vermelho'}`}>
        <span aria-hidden>{subiu ? '▲' : '▼'}</span> {subiu ? 'subiu' : 'caiu'} {Math.abs(pct)}%
      </span>{' '}
      <span className="whitespace-nowrap">(era {formatarReais(antes)})</span>
    </p>
  );
}

/** Bloco de número: rótulo, valor e as comparações embaixo. */
export function Bloco({ rotulo, valor, children, destaque = false }: { rotulo: string; valor: React.ReactNode; children?: React.ReactNode; destaque?: boolean }) {
  return (
    <section className={`painel grid content-start gap-1 ${destaque ? 'border-acento/40' : ''}`}>
      <h2 className="text-sm font-semibold text-texto-suave">{rotulo}</h2>
      <p className="text-2xl font-bold sm:text-3xl">{valor}</p>
      {children}
    </section>
  );
}

/** Pílulas de escolha (dia, semana, mês). */
export function Pilulas({ opcoes, atual }: { opcoes: { valor: string; texto: string; href: string }[]; atual: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Tamanho do período">
      {opcoes.map((o) => (
        <Link
          key={o.valor}
          href={o.href}
          aria-current={o.valor === atual}
          className="inline-flex min-h-10 items-center rounded-full border border-borda px-4 text-sm font-semibold hover:bg-superficie-2 aria-[current=true]:border-transparent aria-[current=true]:bg-acento-suave aria-[current=true]:text-acento"
        >
          {o.texto}
        </Link>
      ))}
    </div>
  );
}

export const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
export const dataValida = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
