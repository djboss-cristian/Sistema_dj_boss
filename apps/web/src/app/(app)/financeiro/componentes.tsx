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
