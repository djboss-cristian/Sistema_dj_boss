import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { relatorioDoImovel } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { SeloStatus, Valor } from '../../financeiro/componentes';
import { CartaoDivida } from '../cartao-divida';
import { Bloco, primeiro } from '../partes';

export const metadata: Metadata = { title: 'Imóvel' };

export default async function PaginaImovel({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  await exigirModulo('relatorios');
  const hoje = hojeEmSaoPaulo();
  const pedido = Number(primeiro((await searchParams).ano));
  const ano = Number.isInteger(pedido) && pedido >= 2000 && pedido <= 2100 ? pedido : Number(hoje.slice(0, 4));
  const r = await relatorioDoImovel(db(), acesso, { ano, hoje });

  return (
    <>
      <CabecalhoPagina
        titulo={`Imóvel · ${ano}`}
        ajuda="Registrado no CPF e pago pela PJ. Parcelas mensais e balão anual, com o caixa de onde saiu cada pagamento. Entra aqui tudo da categoria Imóvel."
      />
      <nav aria-label="Ano" className="mb-4 flex items-center gap-2">
        <Link href={`/relatorios/imovel?ano=${ano - 1}`} className="botao-secundario min-h-10 px-3 text-sm" aria-label={`Ano anterior (${ano - 1})`}>
          <span aria-hidden>◀</span> {ano - 1}
        </Link>
        <Link href={`/relatorios/imovel?ano=${ano + 1}`} className="botao-secundario min-h-10 px-3 text-sm" aria-label={`Ano seguinte (${ano + 1})`}>
          {ano + 1} <span aria-hidden>▶</span>
        </Link>
      </nav>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Bloco rotulo={`Pago em ${ano}`} valor={<Valor centavos={r.pagoNoAnoCentavos} />} />
        <Bloco rotulo={`A pagar em ${ano}`} valor={<Valor centavos={r.aPagarNoAnoCentavos} />} />
        <Bloco rotulo="De onde saiu o que foi pago" valor={r.porCaixa.length ? '' : '—'}>
          <ul className="text-sm">
            {r.porCaixa.map((c) => (
              <li key={c.caixaNome} className="flex justify-between gap-2">
                <span>{c.caixaNome}</span>
                <Valor centavos={c.totalCentavos} className="font-semibold" />
              </li>
            ))}
          </ul>
        </Bloco>
      </div>

      {r.dividas.length > 0 && (
        <ul className="mb-6 grid gap-4 lg:grid-cols-2">
          {r.dividas.map((d) => (
            <CartaoDivida key={d.id} d={d} podeEditar={tem(acesso, 'financeiro', 'editar')} />
          ))}
        </ul>
      )}

      <section className="painel overflow-x-auto p-0">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="px-4 pt-4 text-left text-lg font-bold">Pagamentos de {ano}</caption>
          <thead>
            <tr className="border-b border-borda text-left text-texto-suave">
              <th scope="col" className="px-4 py-3 font-semibold">Vencimento</th>
              <th scope="col" className="px-3 py-3 font-semibold">O quê</th>
              <th scope="col" className="px-3 py-3 font-semibold">Caixa</th>
              <th scope="col" className="px-3 py-3 font-semibold">Situação</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {r.pagamentos.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-4 text-texto-suave">
                  Nenhum pagamento do imóvel neste ano. Cadastre a parcela e o balão na categoria Imóvel, em Financeiro › Recorrentes.
                </td>
              </tr>
            ) : (
              r.pagamentos.map((p) => (
                <tr key={p.lancamentoId}>
                  <td className="px-4 py-2.5">
                    {dataBR(p.vencimento)}
                    {p.dataPagamento && <span className="block text-xs text-texto-suave">pago em {dataBR(p.dataPagamento)}</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    {p.tipo}
                    {p.parcela && <span className="text-texto-suave"> {p.parcela}</span>}
                  </td>
                  <td className="px-3 py-2.5">{p.caixaNome}</td>
                  <td className="px-3 py-2.5">
                    <SeloStatus status={p.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Valor centavos={p.valorCentavos} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
