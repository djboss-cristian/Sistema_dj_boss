'use client';
import Link from 'next/link';
import { formatarReais } from '@djboss/financeiro';
import type { LancamentoDetalhado, LinhaLancamento } from '@djboss/financeiro';

interface OrigemVinculosProps {
  l: LancamentoDetalhado | LinhaLancamento;
}

function iconeOrigem(tipo: OrigemVinculosProps['l']['origem'] | null | undefined) {
  switch (tipo) {
    case 'manual':
      return <path d="M12 3v4m0 16v4M3 12h4m16 0h4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />;
    case 'cupom':
      return <path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3" />;
    case 'extrato':
      return <path d="M4 4h16v16H4zM8 8h8M8 12h5M8 16h3" />;
    case 'open_finance':
      return <path d="M12 3v4m0 16v4M3 12h4m16 0h4M4 4l4 4m8 8l4 4M4 20l4-4m8-8l4-4" />;
    case 'system_one':
      return <path d="M4 4h16v16H4zM4 8h16M12 4v16" />;
    case 'crm':
      return <path d="M4 5h16l-6 7v6l-4 2v-8z" />;
    case 'recorrencia':
      return <path d="M12 4v16m8-8H4m8 0a8 8 0 0 1 0 16m0 0a8 8 0 0 1 0-16" />;
    case 'ajuste':
      return <path d="M12 9v6m3-3H9m12 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />;
    case 'adiantamento':
      return <path d="M12 3v4m0 16v4M3 12h4m16 0h4M4 4l4 4m8 8l4 4M4 20l4-4m8-8l4-4" />;
    default:
      return <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />;
  }
}

function labelOrigem(tipo: OrigemVinculosProps['l']['origem'] | null | undefined): string {
  switch (tipo) {
    case 'manual': return 'Lançamento manual';
    case 'cupom': return 'Foto do cupom (IA)';
    case 'extrato': return 'Extrato OFX/CSV';
    case 'open_finance': return 'Open Finance (banco)';
    case 'system_one': return 'Importação System One';
    case 'crm': return 'CRM (venda/fechamento)';
    case 'recorrencia': return 'Despesa recorrente';
    case 'ajuste': return 'Ajuste (juros/multa/desconto/correção)';
    case 'adiantamento': return 'Adiantamento de viagem';
    default: return 'Origem não identificada';
  }
}

function linkOrigem(l: OrigemVinculosProps['l']): React.ReactNode {
  // Cupom
  if (l.cupomId && l.cupomCaminho) {
    return (
      <Link href={`/financeiro/cupons/${l.cupomId}`} className="underline text-acento hover:text-acento-forte">
        Abrir cupom
      </Link>
    );
  }
  // Evento (show)
  if (l.eventoId) {
    return (
      <Link href={`/eventos/${l.eventoId}`} className="underline text-acento hover:text-acento-forte">
        Ver show
      </Link>
    );
  }
  // Centro de custo
  if (l.centroCustoId && l.centroCustoNome) {
    return (
      <span className="text-texto-suave">
        Centro: {l.centroCustoNome}
      </span>
    );
  }
  // Cliente (contratante)
  if (l.clienteId && l.clienteNome) {
    return (
      <Link href={`/crm/${l.clienteId}`} className="underline text-acento hover:text-acento-forte">
        Ver cliente
      </Link>
    );
  }
  // Parcela de show
  if (l.parcelaTotal && l.parcelaNumero) {
    return <span className="text-texto-suave">Parcela {l.parcelaNumero} de {l.parcelaTotal} do show</span>;
  }
  // Fatura
  if (l.faturaId) {
    return (
      <Link href="/financeiro/cartoes" className="underline text-acento hover:text-acento-forte">
        Ver fatura
      </Link>
    );
  }
  // Repasse
  if (l.repasseId) {
    return (
      <Link href="/financeiro/repasses" className="underline text-acento hover:text-acento-forte">
        Ver repasse
      </Link>
    );
  }
  // Transação bancária
  if (l.transacaoId) {
    return (
      <Link href="/financeiro/conciliacao" className="underline text-acento hover:text-acento-forte">
        Ver conciliação
      </Link>
    );
  }
  // Ajuste
  if (l.ajusteDeId) {
    return (
      <Link href={`/financeiro/lancamentos/${l.ajusteDeId}`} className="underline text-acento hover:text-acento-forte">
        Ver parcela de origem
      </Link>
    );
  }
  // Pessoa (reembolso)
  if (l.pagoPorPessoaId && l.pagoPorPessoaNome) {
    return <span className="text-texto-suave">Pago por {l.pagoPorPessoaNome}</span>;
  }
  // Adiantamento
  if (l.adiantamentoId) {
    return (
      <Link href="/financeiro/adiantamentos" className="underline text-acento hover:text-acento-forte">
        Ver adiantamento
      </Link>
    );
  }
  return null;
}

function descricaoVinculo(l: OrigemVinculosProps['l']): React.ReactNode[] {
  const itens: React.ReactNode[] = [];

  // Conta / cartão
  if (l.contaApelido) {
    itens.push(
      <div key="conta" className="flex items-baseline gap-2 text-sm">
        <span className="text-texto-suave">Conta:</span>
        <span className="font-medium">{l.contaApelido}</span>
        {l.ultimosDigitos && <span className="text-texto-suave">•••• {l.ultimosDigitos}</span>}
      </div>
    );
  }
  if (l.cartaoApelido) {
    itens.push(
      <div key="cartao" className="flex items-baseline gap-2 text-sm">
        <span className="text-texto-suave">Cartão:</span>
        <span className="font-medium">{l.cartaoApelido}</span>
        {l.ultimosDigitos && <span className="text-texto-suave">•••• {l.ultimosDigitos}</span>}
      </div>
    );
  }

  // Forma de pagamento
  if (l.formaPagamento) {
    const nomes: Record<string, string> = {
      pix: 'Pix',
      boleto: 'Boleto',
      transferencia_bancaria: 'Transferência bancária',
      dinheiro: 'Dinheiro',
      cartao_debito: 'Cartão de débito',
      cartao_credito: 'Cartão de crédito',
      debito_automatico: 'Débito automático',
    };
    itens.push(
      <div key="forma" className="flex items-baseline gap-2 text-sm">
        <span className="text-texto-suave">Pagamento:</span>
        <span className="font-medium">{nomes[l.formaPagamento] || l.formaPagamento}</span>
      </div>
    );
  }

  // Rateio
  if (l.divisao?.length) {
    itens.push(
      <div key="rateio" className="flex items-baseline gap-2 text-sm">
        <span className="text-texto-suave">Rateado em {l.divisao.length} centro{ l.divisao.length > 1 ? 's' : '' } de custo</span>
      </div>
    );
  }

  return itens;
}

export function OrigemVinculos({ l }: OrigemVinculosProps) {
  return (
    <section className="painel" aria-label="Origem e vínculos">
      <h2 className="text-lg font-bold">Origem e vínculos</h2>
      <p className="ajuda mt-1">De onde veio este lançamento e a que está ligado. Use os links para navegar.</p>

      <div className="mt-4 flex items-center gap-3 rounded-xl bg-superficie-2/50 p-3">
        <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-texto-suave" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          {iconeOrigem(l.origem)}
        </svg>
        <div>
          <p className="font-semibold">{labelOrigem(l.origem)}</p>
          {l.cupomId && l.lidoEm && (
            <p className="text-xs text-texto-suave">Lido em {new Date(l.lidoEm as string).toLocaleString('pt-BR')}</p>
          )}
        </div>
      </div>

      {linkOrigem(l) && (
        <div className="mt-3">{linkOrigem(l)}</div>
      )}

      {descricaoVinculo(l).length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">{descricaoVinculo(l)}</div>
      )}

      {l.etiquetas?.length && (
        <div className="mt-3">
          <p className="text-sm text-texto-suave mb-1">Etiquetas</p>
          <div className="flex flex-wrap gap-1.5">
            {l.etiquetas.map((e) => (
              <span key={e} className="chip">{e}</span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}