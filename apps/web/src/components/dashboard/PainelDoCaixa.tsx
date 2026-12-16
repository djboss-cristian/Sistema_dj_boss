import type { ResumoPainel, Escopo } from '@djboss/financeiro';
import { diaMes } from '@/lib/formatar';
import { Saldo } from '@/components/saldos';
import { Lista } from '@/components/dashboard/Lista';
import { AbrirNoCaixa } from '@/components/dashboard/AbrirNoCaixa';

export function PainelDoCaixa({
  escopo,
  resumo,
  saldoCentavos,
  hoje,
}: {
  escopo: Escopo;
  resumo: ResumoPainel;
  saldoCentavos: number;
  hoje: string;
}) {
  return (
    <section className="grid content-start gap-3 rounded-3xl border border-borda bg-superficie-2/50 p-3 sm:p-4" aria-label={escopo}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1">
        <h2 className="text-2xl font-semibold">{escopo === 'pj' ? 'Empresa (PJ)' : 'Pessoal (PF)'}</h2>
        <p className="text-sm text-texto-suave">
          Saldo realizado: <Saldo centavos={saldoCentavos} className="font-semibold text-texto" />
        </p>
      </div>
      {(resumo.itensSemValor > 0 || resumo.orcamentosAtingidos.length > 0) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {resumo.itensSemValor > 0 && (
            <AbrirNoCaixa
              escopo={escopo}
              destino="/financeiro/lancamentos?periodo=tudo&status=pendente_valor"
              className="alerta alerta-amarelo p-3"
            >
              <span className="block font-semibold">
                {resumo.itensSemValor === 1 ? '1 despesa sem valor' : `${resumo.itensSemValor} despesas sem valor`}
              </span>
              <span className="block text-sm text-texto-suave">Fora dos totais até informar o valor.</span>
            </AbrirNoCaixa>
          )}
          {resumo.orcamentosAtingidos.length > 0 && (
            <AbrirNoCaixa
              escopo={escopo}
              destino="/financeiro/orcamento"
              className="alerta alerta-vermelho p-3"
            >
              <span className="block font-semibold text-vermelho">Orçamento atingido</span>
              <span className="block text-sm text-texto-suave">{resumo.orcamentosAtingidos.map((o) => `${o.nome} (${o.percentual}%)`).join(', ')}</span>
            </AbrirNoCaixa>
          )}
        </div>
      )}
      <Lista
        titulo="A pagar"
        vazio="Nenhuma conta vencida nem vencendo nos próximos 7 dias."
        atrasados={resumo.pagarAtrasadas}
        proximos={resumo.pagarProximas}
        hoje={hoje}
      />
      <Lista
        titulo="A receber"
        vazio="Nada vencido nem previsto para os próximos 7 dias."
        atrasados={resumo.receberAtrasadas}
        proximos={resumo.receberProximas}
        hoje={hoje}
        receber
      />
      <div className="px-1">
        <AbrirNoCaixa escopo={escopo} destino="/financeiro" className="text-sm font-semibold text-texto-suave hover:underline">
          Abrir o Financeiro {escopo.toUpperCase()} ›
        </AbrirNoCaixa>
      </div>
    </section>
  );
}
