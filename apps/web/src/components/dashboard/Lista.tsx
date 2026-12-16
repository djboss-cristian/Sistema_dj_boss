import Link from 'next/link';
import { ItemAPagar } from '@djboss/financeiro';
import { diaMes } from '@/lib/formatar';
import { Valor } from '@/app/(app)/financeiro/componentes';

export function Lista({
  titulo,
  vazio,
  atrasados,
  proximos,
  hoje,
  receber = false,
}: {
  titulo: string;
  vazio: string;
  atrasados: ItemAPagar[];
  proximos: ItemAPagar[];
  hoje: string;
  receber?: boolean;
}) {
  const itens = [...atrasados, ...proximos];
  const total = itens.reduce((s, i) => s + i.valorCentavos, 0);
  return (
    <section className="painel" aria-label={titulo}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold">{titulo}</h2>
        {itens.length > 0 && <Valor centavos={total} className="font-semibold" />}
      </div>
      {itens.length === 0 ? (
        <p className="mt-2 text-texto-suave">{vazio}</p>
      ) : (
        <ul className="mt-2 divide-y divide-borda">
          {itens.map((i) => {
            const atrasado = i.vencimento < hoje;
            return (
              <li key={i.id}>
                <Link
                  href={i.tipo === 'fatura' ? '/financeiro/cartoes' : `/financeiro/lancamentos/${i.id}`}
                  className="flex items-baseline justify-between gap-3 py-2 hover:underline"
                >
                  <span className="min-w-0">
                    <span className={`mr-2 text-sm font-semibold ${atrasado ? 'text-vermelho' : 'text-texto-suave'}`}>
                      {atrasado ? `Atrasado · ${diaMes(i.vencimento)}` : i.vencimento === hoje ? 'Hoje' : diaMes(i.vencimento)}
                    </span>
                    {i.descricao}
                  </span>
                  <Valor centavos={i.valorCentavos} className={`font-semibold ${receber ? 'text-verde' : ''}`} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
