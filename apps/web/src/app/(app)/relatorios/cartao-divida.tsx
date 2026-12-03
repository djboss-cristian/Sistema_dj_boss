import { formatarReais } from '@djboss/financeiro';
import type { Divida } from '@djboss/relatorios';
import { Campo, Formulario } from '@/components/formulario';
import { dataBR } from '@/lib/formatar';
import { Valor } from '../financeiro/componentes';
import { valorFinanciadoAcao } from './acoes';
const NOME_TIPO: Record<string, string> = {
  parcelada: 'Parcelada',
  fixa_prazo: 'Fixa com prazo',
  balao_anual: 'Balão anual',
  fixa_mensal: 'Fixa mensal',
};

/** Cartão de uma dívida. Também usado no relatório do imóvel. */
export function CartaoDivida({ d, podeEditar }: { d: Divida; podeEditar: boolean }) {
  const progresso = d.totalParcelas ? Math.round((d.pagas / d.totalParcelas) * 100) : null;
  return (
    <li className="painel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">{d.descricao}</h3>
        <span className="text-sm text-texto-suave">
          {NOME_TIPO[d.tipo] ?? d.tipo} · {d.caixaNome}
        </span>
      </div>

      {d.totalParcelas != null ? (
        <>
          <p className="mt-1 text-sm">
            <strong>{d.pagas}</strong> de {d.totalParcelas} parcelas pagas · faltam <strong>{d.restantes}</strong>
          </p>
          <div
            role="progressbar"
            aria-label={`Parcelas pagas de ${d.descricao}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progresso ?? 0}
            className="mt-2 h-2.5 overflow-hidden rounded-full bg-superficie-2"
          >
            <div className="h-full rounded-full bg-couro" style={{ width: `${progresso}%` }} />
          </div>
        </>
      ) : (
        <p className="mt-1 text-sm">
          {d.pagas} {d.pagas === 1 ? 'pagamento feito' : 'pagamentos feitos'} · sem prazo final cadastrado, então não dá para saber quanto falta.
        </p>
      )}

      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-texto-suave">Falta pagar</dt>
          <dd className="font-bold">{d.faltaPagarCentavos == null ? 'sem prazo' : <Valor centavos={d.faltaPagarCentavos} />}</dd>
        </div>
        <div>
          <dt className="text-texto-suave">Pago no ano</dt>
          <dd className="font-bold">
            <Valor centavos={d.pagoNoAnoCentavos} />
          </dd>
        </div>
        <div>
          <dt className="text-texto-suave">Total do contrato</dt>
          <dd className="font-bold">{d.totalContratoCentavos == null ? 'sem prazo' : <Valor centavos={d.totalContratoCentavos} />}</dd>
        </div>
        <div>
          <dt className="text-texto-suave">Juros</dt>
          <dd className="font-bold">
            {d.jurosCentavos != null ? (
              <Valor centavos={d.jurosCentavos} />
            ) : d.totalParcelas == null ? (
              <span className="font-normal text-texto-suave">sem prazo</span>
            ) : (
              <span className="font-normal text-amarelo">informe o valor financiado</span>
            )}
          </dd>
        </div>
      </dl>
      {d.semValor && <p className="mt-2 text-sm font-semibold text-amarelo">Há parcelas sem valor: os totais estão incompletos.</p>}

      {d.proximos.length > 0 && (
        <div className="mt-3">
          <h4 className="text-sm font-semibold text-texto-suave">Próximos vencimentos</h4>
          <ul className="mt-1 text-sm">
            {d.proximos.map((p) => (
              <li key={p.lancamentoId} className="flex flex-wrap justify-between gap-2 py-0.5">
                <span>
                  {dataBR(p.vencimento)}
                  {p.parcela && <span className="text-texto-suave"> · parcela {p.parcela}</span>}
                  {p.atrasado && <span className="font-semibold text-vermelho"> · atrasada</span>}
                </span>
                <Valor centavos={p.valorCentavos} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {podeEditar && d.totalParcelas != null && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold underline">
            {d.valorFinanciadoCentavos == null ? 'Informar o valor financiado' : `Valor financiado: ${formatarReais(d.valorFinanciadoCentavos)} (mudar)`}
          </summary>
          <div className="mt-2 max-w-sm">
            <Formulario acao={valorFinanciadoAcao} rotulo="Salvar" variante="secundario" limparAoSalvar={false}>
              <input type="hidden" name="modeloId" value={d.id} />
              <Campo
                rotulo="Valor financiado (R$)"
                nome="valorFinanciado"
                inputMode="decimal"
                defaultValue={d.valorFinanciadoCentavos == null ? '' : (d.valorFinanciadoCentavos / 100).toFixed(2).replace('.', ',')}
                ajuda="Quanto você pegou emprestado. Deixe vazio para apagar."
              />
            </Formulario>
          </div>
        </details>
      )}
    </li>
  );
}
