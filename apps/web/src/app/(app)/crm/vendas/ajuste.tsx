'use client';
import { useState } from 'react';
import { Formulario } from '@/components/formulario';
import { ajustarComissaoAcao } from '../acoes-comissao';

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Mesma conta do servidor (calcularComissao): percentual em pontos-base ou valor fixo em centavos. */
function previa(forma: string, texto: string, valorVendidoCentavos: number): number | null {
  const limpo = texto.replace('%', '').replace(/R\$|\s/g, '');
  if (forma === 'percentual') {
    const n = Number(limpo.replace(',', '.'));
    if (!limpo || !Number.isFinite(n) || n < 0 || n > 100) return null;
    return Math.round((valorVendidoCentavos * Math.round(n * 100)) / 10_000);
  }
  const n = Number(limpo.replace(/\./g, '').replace(',', '.'));
  if (!limpo || !Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/** Ajuste da comissão de uma venda, com a comissão recalculada enquanto digita. */
export function AjusteComissao({
  eventoId,
  valorVendidoCentavos,
  forma: formaInicial,
  valor: valorInicial,
}: {
  eventoId: string;
  valorVendidoCentavos: number;
  forma: 'percentual' | 'fixo';
  valor: string;
}) {
  const [forma, setForma] = useState(formaInicial);
  const [valor, setValor] = useState(valorInicial);
  const calculada = previa(forma, valor, valorVendidoCentavos);

  return (
    <Formulario acao={ajustarComissaoAcao} rotulo="Salvar ajuste" variante="secundario" limparAoSalvar={false}>
      <input type="hidden" name="eventoId" value={eventoId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">Forma</span>
          <select name="forma" className="campo" value={forma} onChange={(e) => setForma(e.target.value as 'percentual' | 'fixo')}>
            <option value="percentual">Percentual do valor vendido</option>
            <option value="fixo">Valor fixo por show</option>
          </select>
        </label>
        <label className="block">
          <span className="rotulo">{forma === 'percentual' ? 'Percentual (%)' : 'Valor (R$)'}</span>
          <input
            name="valor"
            className="campo"
            inputMode="decimal"
            required
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder={forma === 'percentual' ? '10' : '500,00'}
          />
        </label>
      </div>
      <p className="text-sm" aria-live="polite">
        {calculada == null ? 'Digite um valor válido para ver a comissão.' : <>Comissão desta venda: <strong className="tabular-nums">{reais(calculada)}</strong></>}
      </p>
    </Formulario>
  );
}
