import Link from 'next/link';
import { formatarReais, somarMeses, type StatusExibido } from '@djboss/financeiro';
import { mesCurto, mesPorExtenso } from '@/lib/formatar';

/** Valor em reais. Sem valor: "pendente de valor", nunca R$ 0,00. */
export function Valor({ centavos, sinal, className = '' }: { centavos: number | null; sinal?: '+' | '-'; className?: string }) {
  if (centavos == null) return <span className={`font-semibold text-amarelo ${className}`}>sem valor</span>;
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`}>
      {sinal === '-' ? '− ' : sinal === '+' ? '+ ' : ''}
      {formatarReais(centavos)}
    </span>
  );
}

const STATUS: Record<StatusExibido, { texto: string; classe: string }> = {
  previsto: { texto: 'Previsto', classe: 'border-borda text-texto-suave' },
  pago: { texto: 'Pago', classe: 'border-verde/50 bg-verde/10 text-verde' },
  atrasado: { texto: 'Atrasado', classe: 'border-vermelho/50 bg-vermelho/10 text-vermelho' },
  pendente_valor: { texto: 'Pendente de valor', classe: 'border-amarelo/60 bg-amarelo/10 text-amarelo' },
  cancelado: { texto: 'Cancelado', classe: 'border-cinza/50 text-cinza line-through' },
};

export function SeloStatus({ status }: { status: StatusExibido }) {
  const s = STATUS[status];
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${s.classe}`}>{s.texto}</span>;
}

export const NOMES_TIPO: Record<string, string> = {
  receita: 'Receita',
  despesa: 'Despesa',
  transferencia: 'Transferência',
  pagamento_fatura: 'Pagamento de fatura',
};

export const NOMES_TIPO_DESPESA: Record<string, string> = {
  fixa_mensal: 'Fixa mensal',
  fixa_prazo: 'Fixa com prazo',
  parcelada: 'Parcelada',
  balao_anual: 'Balão anual',
  por_evento: 'Por evento',
  eventual: 'Eventual',
};

type PeriodoUrl = { de: string | null; ate: string | null; atalho: '3m' | '6m' | 'tudo' | null; naoEntendido?: string };

/** Texto do período: "Março de 2026", "jan/26 a mar/26" ou "Histórico completo". */
export function nomeDoPeriodo(p: { de: string | null; ate: string | null }) {
  if (!p.de || !p.ate) return 'Histórico completo';
  if (p.de === p.ate) return mesPorExtenso(p.de);
  return `${mesCurto(p.de)} a ${mesCurto(p.ate)}`;
}

/**
 * Filtro de data padrão do Financeiro: atalhos (3 meses, 6 meses, histórico completo),
 * navegação mês a mês e um campo onde se digita o período ("mar 2026", "03/2026", "jan a mar 2026").
 */
export function FiltroPeriodo({
  caminho,
  periodo,
  hoje,
  outros = {},
}: {
  caminho: string;
  periodo: PeriodoUrl;
  hoje: string;
  outros?: Record<string, string>;
}) {
  const link = (extra: Record<string, string>) => `${caminho}?${new URLSearchParams({ ...outros, ...extra })}`;
  const base = periodo.ate ?? `${hoje.slice(0, 7)}-01`;
  const mesUnico = periodo.de != null && periodo.de === periodo.ate;
  const anterior = somarMeses(mesUnico ? base : periodo.de ?? base, -1);
  const proximo = somarMeses(base, 1);
  const atalhos = [
    { valor: '3m', texto: 'Últimos 3 meses' },
    { valor: '6m', texto: 'Últimos 6 meses' },
    { valor: 'tudo', texto: 'Histórico completo' },
  ] as const;
  const pilula =
    'inline-flex min-h-10 items-center rounded-full border border-borda bg-superficie px-3 text-sm font-semibold text-texto-suave hover:bg-superficie-2 hover:text-texto aria-[current=true]:border-transparent aria-[current=true]:bg-acento-suave aria-[current=true]:text-acento';

  return (
    <div className="mb-4 grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={link({ mes: anterior.slice(0, 7) })} className="botao-secundario min-h-10 min-w-0 px-3" aria-label={`Mês anterior, ${mesPorExtenso(anterior)}`}>
          ‹ {mesCurto(anterior)}
        </Link>
        <p className="min-w-40 text-center font-semibold" aria-live="polite">
          {nomeDoPeriodo(periodo)}
        </p>
        <Link href={link({ mes: proximo.slice(0, 7) })} className="botao-secundario min-h-10 min-w-0 px-3" aria-label={`Próximo mês, ${mesPorExtenso(proximo)}`}>
          {mesCurto(proximo)} ›
        </Link>
        {!(mesUnico && periodo.de === `${hoje.slice(0, 7)}-01`) && (
          <Link href={link({ mes: hoje.slice(0, 7) })} className={pilula}>
            Este mês
          </Link>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {atalhos.map((a) => (
          <Link key={a.valor} href={link({ periodo: a.valor })} aria-current={periodo.atalho === a.valor} className={pilula}>
            {a.texto}
          </Link>
        ))}
        <form action={caminho} className="flex min-w-0 flex-1 gap-2 sm:max-w-xs" role="search" aria-label="Digitar o período">
          {Object.entries(outros).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <label className="sr-only" htmlFor={`periodo-${caminho}`}>
            Período
          </label>
          <input
            id={`periodo-${caminho}`}
            name="p"
            defaultValue={periodo.naoEntendido ?? ''}
            placeholder="Ex.: mar 2026 ou 03/2026"
            className="campo min-h-10 min-w-0"
            autoComplete="off"
          />
          <button type="submit" className="botao-secundario min-h-10 px-3">
            Ver
          </button>
        </form>
      </div>
      {periodo.naoEntendido && (
        <p className="text-sm font-semibold text-vermelho" role="alert">
          Não entendi “{periodo.naoEntendido}”. Tente “mar 2026”, “03/2026”, “2026” ou “jan a mar 2026”.
        </p>
      )}
    </div>
  );
}

/** ‹ nov/26 · Dezembro de 2026 · jan/27 › — troca o mês pela URL. */
export function SeletorMes({ mes, caminho, outros = {} }: { mes: string; caminho: string; outros?: Record<string, string> }) {
  const link = (m: string) => {
    const p = new URLSearchParams({ ...outros, mes: m.slice(0, 7) });
    return `${caminho}?${p}`;
  };
  const anterior = somarMeses(mes, -1);
  const proximo = somarMeses(mes, 1);
  return (
    <div className="flex items-center gap-2">
      <Link href={link(anterior)} className="botao-secundario min-w-0 px-3" aria-label={`Mês anterior, ${mesPorExtenso(anterior)}`}>
        ‹ {mesCurto(anterior)}
      </Link>
      <p className="min-w-40 text-center font-semibold">{mesPorExtenso(mes)}</p>
      <Link href={link(proximo)} className="botao-secundario min-w-0 px-3" aria-label={`Próximo mês, ${mesPorExtenso(proximo)}`}>
        {mesCurto(proximo)} ›
      </Link>
    </div>
  );
}
