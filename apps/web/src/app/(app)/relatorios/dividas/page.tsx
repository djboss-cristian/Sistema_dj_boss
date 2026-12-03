import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { painelDeDividas } from '@djboss/relatorios';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { CartaoDivida } from '../cartao-divida';
import { BotoesExportar } from '../exportar-links';
import { Bloco } from '../partes';

export const metadata: Metadata = { title: 'Dívidas' };

export default async function PaginaDividas() {
  const acesso = await exigirModulo('financeiro');
  await exigirModulo('relatorios');
  const r = await painelDeDividas(db(), acesso, { hoje: hojeEmSaoPaulo() });
  const podeEditar = tem(acesso, 'financeiro', 'editar');

  return (
    <>
      <CabecalhoPagina
        titulo="Dívidas"
        ajuda="Tudo que é parcelado, fixo com prazo ou balão anual, lido das despesas recorrentes do Financeiro (o imóvel entra como qualquer outra despesa)."
        acao={<BotoesExportar relatorio="dividas" formatos={['pdf', 'xlsx']} />}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Bloco rotulo="Falta pagar" valor={<Valor centavos={r.totais.faltaPagarCentavos} />}>
          {r.totais.semPrazo > 0 && (
            <p className="text-sm text-texto-suave">
              Sem contar {r.totais.semPrazo} {r.totais.semPrazo === 1 ? 'dívida sem prazo' : 'dívidas sem prazo'}.
            </p>
          )}
        </Bloco>
        <Bloco rotulo={`Pago em ${hojeEmSaoPaulo().slice(0, 4)}`} valor={<Valor centavos={r.totais.pagoNoAnoCentavos} />} />
        <Bloco rotulo="Juros (dívidas com valor financiado)" valor={<Valor centavos={r.totais.jurosCentavos} />} />
      </div>

      <h2 className="mb-3 text-xl font-bold">Em aberto</h2>
      {r.abertas.length === 0 ? (
        <p className="painel text-sm text-texto-suave">
          Nenhuma dívida em aberto. Para aparecer aqui, cadastre a despesa como parcelada, fixa com prazo ou balão anual em Financeiro › Recorrentes.
        </p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {r.abertas.map((d) => (
            <CartaoDivida key={d.id} d={d} podeEditar={podeEditar} />
          ))}
        </ul>
      )}

      {r.quitadas.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-lg font-bold">Quitadas ({r.quitadas.length})</summary>
          <ul className="mt-3 divide-y divide-borda">
            {r.quitadas.map((d) => (
              <li key={d.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span className="font-semibold">{d.descricao}</span>
                <span>
                  Total pago <Valor centavos={d.pagoCentavos} />
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
