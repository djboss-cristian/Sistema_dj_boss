import type { Metadata } from 'next';
import Link from 'next/link';
import { listarAjustes, NOMES_AJUSTE, TIPOS_AJUSTE } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR, mesPorExtenso } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';

export const metadata: Metadata = { title: 'Ajustes e juros' };

export default async function PaginaAjustes() {
  const acesso = await exigirModulo('financeiro');
  const escopo = await escopoAtual();
  const ajustes = await listarAjustes(db(), acesso, { escopo });
  const totais = TIPOS_AJUSTE.map((t) => ({
    tipo: t,
    total: ajustes.filter((a) => a.tipo === t).reduce((s, a) => s + a.valorCentavos, 0),
    quantos: ajustes.filter((a) => a.tipo === t).length,
  }));
  const geral = ajustes.reduce((s, a) => s + a.valorCentavos, 0);

  return (
    <>
      <CabecalhoPagina
        titulo={`Ajustes e juros · ${escopo.toUpperCase()}`}
        ajuda="Juros, multa, desconto e correção de cada parcela. O valor da parcela não muda: o ajuste soma no total pago dela e aparece à parte no DRE e no orçamento (categoria Ajustes e juros). Para lançar, abra a parcela e use Pagar com juros."
      />

      <section aria-label="Totais por tipo" className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {totais.map((t) => (
          <div key={t.tipo} className="painel">
            <p className="text-sm text-texto-suave">{NOMES_AJUSTE[t.tipo]}</p>
            <p className="text-xl font-bold">
              <Valor centavos={t.total} />
            </p>
            <p className="text-xs text-texto-suave">{t.quantos === 1 ? '1 ajuste' : `${t.quantos} ajustes`}</p>
          </div>
        ))}
        <div className="painel">
          <p className="text-sm text-texto-suave">Total</p>
          <p className="text-xl font-bold">
            <Valor centavos={geral} />
          </p>
          <p className="text-xs text-texto-suave">desconto entra negativo</p>
        </div>
      </section>

      {ajustes.length === 0 ? (
        <p className="painel text-texto-suave">
          Nenhum ajuste ainda. Numa parcela atrasada, use <strong>Pagar com juros</strong> (em Lançamentos) para lançar juros, multa ou desconto.
        </p>
      ) : (
        <>
          {/* Mobile: cards */}
          <ul className="grid gap-3 sm:hidden" aria-label="Ajustes e juros">
            {ajustes.map((a) => (
              <li key={a.id} className="painel">
                <dl className="grid gap-2 text-sm">
                  <div>
                    <dt className="text-texto-suave">Data</dt>
                    <dd className="font-semibold">{dataBR(a.data)}</dd>
                  </div>
                  <div>
                    <dt className="text-texto-suave">Parcela de origem</dt>
                    <dd className="font-semibold">
                      <Link href={`/financeiro/lancamentos/${a.parcelaId}`} className="underline">{a.parcelaDescricao}</Link>
                    </dd>
                    <dd className="text-xs text-texto-suave">
                      {[a.parcela && `Parcela ${a.parcela}`, mesPorExtenso(a.parcelaCompetencia), `vence ${dataBR(a.parcelaVencimento)}`, a.caixaNome]
                        .filter(Boolean)
                        .join(' · ')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-texto-suave">Tipo</dt>
                    <dd>
                      <Link href={`/financeiro/lancamentos/${a.id}`} className="underline">
                        {NOMES_AJUSTE[a.tipo]}
                      </Link>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-texto-suave">Valor</dt>
                    <dd className="font-semibold"><Valor centavos={a.valorCentavos} /></dd>
                  </div>
                  <div>
                    <dt className="text-texto-suave">Valor base da parcela</dt>
                    <dd className="text-texto-suave"><Valor centavos={a.parcelaValorCentavos} /></dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>

          {/* Desktop: tabela */}
          <div className="painel hidden overflow-x-auto p-0 sm:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Ajustes de cada parcela</caption>
              <thead className="text-left text-texto-suave">
                <tr className="border-b border-borda">
                  <th scope="col" className="px-4 py-2 font-semibold">Data</th>
                  <th scope="col" className="px-4 py-2 font-semibold">Parcela de origem</th>
                  <th scope="col" className="px-4 py-2 font-semibold">Tipo</th>
                  <th scope="col" className="px-4 py-2 text-right font-semibold">Valor</th>
                  <th scope="col" className="px-4 py-2 text-right font-semibold">Valor base da parcela</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {ajustes.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap px-4 py-2">{dataBR(a.data)}</td>
                    <td className="px-4 py-2">
                      <Link href={`/financeiro/lancamentos/${a.parcelaId}`} className="font-semibold underline">
                        {a.parcelaDescricao}
                      </Link>
                      <span className="block text-xs text-texto-suave">
                        {[a.parcela && `Parcela ${a.parcela}`, mesPorExtenso(a.parcelaCompetencia), `vence ${dataBR(a.parcelaVencimento)}`, a.caixaNome]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <Link href={`/financeiro/lancamentos/${a.id}`} className="underline">
                        {NOMES_AJUSTE[a.tipo]}
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-right font-semibold">
                      <Valor centavos={a.valorCentavos} />
                    </td>
                    <td className="px-4 py-2 text-right text-texto-suave">
                      <Valor centavos={a.parcelaValorCentavos} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
