import 'server-only';
import { paraCentavos } from '@djboss/financeiro';
import { texto } from './acao';

/** Parcelas do formulário de pagamento: à vista = lista vazia; linhas vazias são ignoradas. */
export function parcelasDoFormulario(f: FormData): { vencimento: string; valorCentavos: number }[] {
  if (texto(f, 'forma') !== 'parcelado') return [];
  const vencimentos = f.getAll('parcelaVencimento').map((v) => String(v).trim());
  const valores = f.getAll('parcelaValor').map((v) => String(v).trim());
  const lista: { vencimento: string; valorCentavos: number }[] = [];
  vencimentos.forEach((vencimento, i) => {
    const valor = valores[i] ?? '';
    if (!vencimento && !valor) return;
    if (!vencimento || !valor) throw new Error(`Parcela ${i + 1}: informe o vencimento e o valor.`);
    lista.push({ vencimento, valorCentavos: paraCentavos(valor) });
  });
  if (lista.length < 2) throw new Error('Parcelado precisa de pelo menos 2 parcelas. Para pagamento único, escolha "À vista".');
  return lista;
}
