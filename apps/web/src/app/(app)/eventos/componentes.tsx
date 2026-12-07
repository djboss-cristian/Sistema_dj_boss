import Link from 'next/link';
import { NOMES_STATUS, type EventoNaAgenda, type StatusEvento } from '@djboss/eventos';
import { Valor } from '../financeiro/componentes';

/** Cores fixas do sistema: verde confirmado, amarelo reserva, cinza cancelado. */
export const COR_STATUS: Record<StatusEvento, { selo: string; borda: string; ponto: string }> = {
  verde: { selo: 'border-verde/40 bg-verde/10 text-verde', borda: 'border-l-verde', ponto: 'bg-verde' },
  amarelo: { selo: 'border-amarelo/40 bg-amarelo/10 text-amarelo', borda: 'border-l-amarelo', ponto: 'bg-amarelo' },
  cinza: { selo: 'border-cinza/40 text-cinza', borda: 'border-l-cinza', ponto: 'bg-cinza' },
};

export function SeloEvento({ status }: { status: StatusEvento }) {
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${COR_STATUS[status].selo}`}>
      {NOMES_STATUS[status]}
    </span>
  );
}

/** Legenda da agenda: bolinha mais nome, para o status nunca depender só da cor. */
export function LegendaStatus() {
  return (
    <ul aria-label="Legenda de status" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-texto-suave">
      {(['verde', 'amarelo', 'cinza'] as const).map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${COR_STATUS[s].ponto}`} />
          {NOMES_STATUS[s]}
        </li>
      ))}
    </ul>
  );
}

export const horario = (e: Pick<EventoNaAgenda, 'inicio' | 'fim'>) =>
  e.inicio ? (e.fim ? `${e.inicio}–${e.fim}` : e.inicio) : 'Horário a definir';

/** Show em lista: "05/12 - Nome do show", horário, cidade, status, dobra e alertas. */
export function LinhaShow({ e, mostrarCache = true }: { e: EventoNaAgenda; mostrarCache?: boolean }) {
  return (
    <Link
      href={`/eventos/${e.id}`}
      className={`block rounded-2xl border border-l-4 border-borda bg-superficie p-3 shadow-suave hover:bg-superficie-2 ${COR_STATUS[e.status].borda}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className={`font-semibold ${e.status === 'cinza' ? 'text-cinza line-through' : ''}`}>{e.rotulo}</p>
        {mostrarCache && e.cacheCentavos != null && <Valor centavos={e.cacheCentavos} className="text-sm font-semibold" />}
      </div>
      <p className="text-sm text-texto-suave">
        {horario(e)} · {e.cidade}
        {e.uf ? `/${e.uf}` : ''}
        {e.local ? ` · ${e.local}` : ''}
      </p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        <SeloEvento status={e.status} />
        {e.dobra && (
          <span className="inline-flex rounded-full border border-destaque/40 bg-destaque/10 px-2 py-0.5 text-xs font-semibold text-destaque">Dobra</span>
        )}
        {e.status === 'amarelo' && e.prazoReserva && (
          <span className="text-xs text-texto-suave">Reserva até {e.prazoReserva.slice(8, 10)}/{e.prazoReserva.slice(5, 7)}</span>
        )}
      </div>
      {e.alertas.map((a, i) => (
        <p key={i} className="mt-1.5 rounded-xl bg-vermelho/10 px-2 py-1 text-sm font-semibold text-vermelho">
          ⚠ {a.mensagem}
        </p>
      ))}
    </Link>
  );
}
