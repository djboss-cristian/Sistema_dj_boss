import Link from 'next/link';
import type { ResumoSemanal } from '@djboss/relatorios';
import { diaMes } from '@/lib/formatar';
import { Valor } from '@/app/(app)/financeiro/componentes';

export function CartaoResumo({ r, aberto }: { r: ResumoSemanal; aberto: boolean }) {
  if (!r.resultados && !r.contas && !r.shows && r.alertas.length === 0) return null;
  return (
    <details open={aberto} className="painel mb-6">
      <summary className="cursor-pointer text-xl font-semibold">
        Resumo da semana <span className="text-base font-normal text-texto-suave">({diaMes(r.semana.de)} a {diaMes(r.semana.ate)})</span>
      </summary>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        {r.resultados && (
          <div>
            <h3 className="font-semibold">
              Semana passada ({diaMes(r.semanaPassada.de)} a {diaMes(r.semanaPassada.ate)})
            </h3>
            <ul className="mt-1 text-sm">
              {r.resultados.map((x) => (
                <li key={x.escopo} className="py-1">
                  <span className="flex justify-between gap-3 font-semibold">
                    <span>{x.escopo === 'pj' ? 'Empresa (PJ)' : 'Pessoal (PF)'}</span>
                    <Valor centavos={x.resultadoCentavos} className={x.resultadoCentavos < 0 ? 'text-vermelho' : ''} />
                  </span>
                  <span className="block text-texto-suave">
                    Entradas <Valor centavos={x.entradasCentavos} className="text-verde" /> · saídas <Valor centavos={x.saidasCentavos} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {r.contas && (
          <div>
            <h3 className="font-semibold">Contas desta semana</h3>
            <ul className="mt-1 text-sm">
              {r.contas.map((x) => (
                <li key={x.escopo}>
                  {x.escopo.toUpperCase()}: {x.pagarQuantidade} a pagar (<Valor centavos={x.pagarCentavos} />) · {x.receberQuantidade} a receber (
                  <Valor centavos={x.receberCentavos} className="text-verde" />)
                </li>
              ))}
              {r.quarta && (
                <li>
                  Quarta {diaMes(r.quarta.data)}: <Valor centavos={r.quarta.esperadoCentavos} className="font-semibold" /> esperados da agência
                </li>
              )}
            </ul>
          </div>
        )}
        {r.shows && (
          <div>
            <h3 className="font-semibold">Shows desta semana</h3>
            {r.shows.length === 0 ? (
              <p className="mt-1 text-sm text-texto-suave">Nenhum show nesta semana.</p>
            ) : (
              <ul className="mt-1 text-sm">
                {r.shows.map((s) => (
                  <li key={s.id}>
                    <Link href={`/eventos/${s.id}`} className="hover:underline">
                      {diaMes(s.data)} - {s.nome}
                    </Link>{' '}
                    <span className="text-texto-suave">· {s.cidade}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {r.alertas.length > 0 && (
          <div>
            <h3 className="font-semibold text-vermelho">Alertas abertos</h3>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {r.alertas.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {r.resultados && r.shows && (
        <a href={`/relatorios/semanal/pdf?referencia=${r.semana.de}`} className="botao-secundario mt-4 inline-block">
          Baixar PDF
        </a>
      )}
    </details>
  );
}
