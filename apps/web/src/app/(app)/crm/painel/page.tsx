import type { Metadata } from 'next';
import { ehAdministrador } from '@djboss/core';
import { painelDoCrm } from '@djboss/crm';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { AbasCrm } from '../componentes';

export const metadata: Metadata = { title: 'Painel do CRM' };

/** "3,5 h", "2 dias". */
function tempo(horas: number | null): string {
  if (horas == null) return '—';
  if (horas < 48) return `${horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  const dias = Math.round(horas / 24);
  return `${dias} dias`;
}

export default async function PaginaPainelCrm() {
  const acesso = await exigirModulo('crm');
  const p = await painelDoCrm(db(), acesso);
  const comNegociacao = p.origens.filter((o) => o.total > 0);

  return (
    <>
      <CabecalhoPagina
        titulo="Painel do CRM"
        ajuda={
          ehAdministrador(acesso)
            ? 'Todas as carteiras. Conversão = fechadas ÷ (fechadas + perdidas). As em aberto não entram na conta.'
            : 'Sua carteira. Conversão = fechadas ÷ (fechadas + perdidas). As em aberto não entram na conta.'
        }
      />
      <AbasCrm atual="/crm/painel" />

      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <section className="painel" aria-labelledby="t-resposta">
          <h2 id="t-resposta" className="text-sm font-semibold text-texto-suave">
            Tempo de resposta (mediana)
          </h2>
          <p className="mt-1 text-3xl font-bold tabular-nums">{tempo(p.respostaMedianaHoras)}</p>
          <p className="ajuda">Da chegada do lead até a primeira mudança de etapa.</p>
        </section>
        <section className="painel" aria-labelledby="t-sem-resposta">
          <h2 id="t-sem-resposta" className="text-sm font-semibold text-texto-suave">
            Leads sem resposta
          </h2>
          <p className={`mt-1 text-3xl font-bold tabular-nums ${p.semResposta ? 'text-amarelo' : ''}`}>{p.semResposta}</p>
          <p className="ajuda">Ainda na etapa Lead, sem nenhum movimento de etapa.</p>
        </section>
      </div>

      <section className="painel overflow-x-auto p-0" aria-labelledby="t-origens">
        <h2 id="t-origens" className="px-4 pt-4 text-xl font-bold">
          Conversão por origem
        </h2>
        {comNegociacao.length === 0 ? (
          <p className="px-4 pb-4 pt-2 text-texto-suave">Nenhuma negociação ainda. Os números aparecem quando o funil começar a andar.</p>
        ) : (
          <table className="mt-2 w-full min-w-[36rem] text-left">
            <thead className="border-b border-borda text-sm text-texto-suave">
              <tr>
                <th scope="col" className="px-4 py-2 font-semibold">Origem</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Total</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Em aberto</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Fechadas</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Perdidas</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Conversão</th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">Resposta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda tabular-nums">
              {comNegociacao.map((o) => (
                <tr key={o.origem}>
                  <th scope="row" className="px-4 py-2 font-semibold">{o.texto}</th>
                  <td className="px-4 py-2 text-right">{o.total}</td>
                  <td className="px-4 py-2 text-right">{o.abertos}</td>
                  <td className="px-4 py-2 text-right">{o.fechados}</td>
                  <td className="px-4 py-2 text-right">{o.perdidos}</td>
                  <td className="px-4 py-2 text-right font-semibold">{o.conversaoPct == null ? '—' : `${o.conversaoPct}%`}</td>
                  <td className="px-4 py-2 text-right">{tempo(o.respostaMedianaHoras)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
