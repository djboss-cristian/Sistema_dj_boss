import type { RateioDoFormulario } from './rateio-logica';

/** O que o formulário de lançamento envia. Também é o que fica guardado no aparelho quando está sem conexão. */
export type Modo = 'despesa' | 'receita' | 'transferencia';
export type Repeticao = 'unica' | 'por_evento' | 'fixa_mensal' | 'fixa_prazo' | 'parcelada' | 'balao_anual';

export interface PayloadLancamento {
  chaveOffline: string;
  modo: Modo;
  descricao: string;
  /** Texto como digitado ("1.234,56"). Vazio só em despesa: fica pendente de valor. */
  valor: string;
  categoriaId: string;
  subcategoriaId: string;
  caixaId: string;
  contaId: string;
  caixaDestinoId: string;
  formaPagamento: string;
  cartaoId: string;
  parcelas: string;
  /** Vencimento; no cartão, a data da compra; na transferência, a data dela. */
  data: string;
  jaPago: boolean;
  dataPagamento: string;
  repeticao: Repeticao;
  /** AAAA-MM */
  termino: string;
  numeroParcelas: string;
  mesBalao: string;
  observacoes: string;
  etiquetas: string;
  /** Show ligado (custo ou receita do show). Itens antigos da fila não têm. */
  eventoId?: string;
  /** Centro de custo (Carro, Estúdio...), no lugar do show. Itens antigos da fila não têm. */
  centroCustoId?: string;
  /** "Dividir entre shows": as partes substituem o show direto. */
  rateio?: RateioDoFormulario | null;
  divisao: { integrante: string; tipo: 'percentual' | 'valor'; quantidade: string }[];
  /** Reembolso: pessoa que pagou do próprio bolso. Vazio = saiu do caixa. Itens antigos da fila não têm. */
  pagoPorPessoaId?: string;
}

export type RespostaLancamento = { erro?: string; ok?: string; id?: string; modeloId?: string };

/** Despesas recorrentes precisam de conexão: só o lançamento único pode ser guardado offline. */
export const podeGuardarOffline = (p: PayloadLancamento) =>
  p.modo === 'transferencia' || p.repeticao === 'unica' || p.repeticao === 'por_evento';
