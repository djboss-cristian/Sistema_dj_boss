import { simboloDoIcone, type MetaComProgresso } from '@djboss/financeiro';
import { dataBR } from '@/lib/formatar';
import { Valor } from '../componentes';

/**
 * Quadro de metas concluídas: uma placa de couro com pesponto dourado, cada conquista
 * como uma medalha. Fica oculto por padrão e só aparece no painel se a pessoa ativar.
 */
export function QuadroConquistas({ metas, titulo = 'Quadro de metas concluídas' }: { metas: MetaComProgresso[]; titulo?: string }) {
  return (
    <section className="quadro-conquistas costura relative overflow-hidden rounded-3xl bg-couro p-5 text-sobre-couro sm:p-7" aria-labelledby="quadro-titulo">
      <div className="relative">
        <p className="text-sm font-semibold text-dourado">Motivo de orgulho</p>
        <h2 id="quadro-titulo" className="text-2xl font-bold sm:text-3xl">
          {titulo}
        </h2>
        {metas.length === 0 ? (
          <p className="mt-3 text-sobre-couro/85">A primeira meta concluída aparece aqui.</p>
        ) : (
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {metas.map((m) => (
              <li key={m.id} className="flex items-center gap-3 rounded-2xl border border-dourado/40 bg-couro-forte/60 p-3">
                <span
                  aria-hidden
                  className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-dourado bg-couro text-3xl shadow-inner"
                >
                  {simboloDoIcone(m.icone)}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-bold">{m.nome}</p>
                  <p className="text-sm text-sobre-couro/85">
                    <Valor centavos={m.valorAlvoCentavos} /> · {m.escopo.toUpperCase()}
                  </p>
                  {m.concluidaEm && (
                    <p className="text-xs text-dourado">Concluída em {dataBR(m.concluidaEm.toISOString().slice(0, 10))}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
