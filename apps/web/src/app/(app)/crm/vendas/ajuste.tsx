'use client';
import { useState } from 'react';
import { Formulario } from '@/components/formulario';
import { ajustarComissaoAcao } from '../acoes-comissao';

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

type Base = 'artistico' | 'total';

/** Mesma conta do servidor (baseDaComissao): artístico = total − ajuda. */
const valorDaBase = (base: Base, totalCentavos: number, ajudaCentavos: number) => (base === 'total' ? totalCentavos : totalCentavos - ajudaCentavos);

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
  totalCentavos,
  ajudaCentavos,
  base: baseInicial,
  forma: formaInicial,
  valor: valorInicial,
  ajustada,
  podeMudarBase,
}: {
  eventoId: string;
  totalCentavos: number;
  ajudaCentavos: number;
  base: Base;
  forma: 'percentual' | 'fixo';
  valor: string;
  /** A venda tem regra própria (e não a padrão do vendedor). */
  ajustada: boolean;
  /** Só o administrador muda a base; o vendedor vê a base, sem poder trocar. */
  podeMudarBase: boolean;
}) {
  const [base, setBase] = useState(baseInicial);
  const [forma, setForma] = useState(formaInicial);
  const [valor, setValor] = useState(valorInicial);
  const [voltar, setVoltar] = useState(false);
  // Só a base mudou: a regra não vai junto, para a venda continuar seguindo o padrão do vendedor.
  const regraMudou = forma !== formaInicial || valor !== valorInicial;
  const calculada = previa(forma, valor, valorDaBase(base, totalCentavos, ajudaCentavos));

  return (
    <Formulario acao={ajustarComissaoAcao} rotulo="Salvar ajuste" variante="secundario" limparAoSalvar={false}>
      <input type="hidden" name="eventoId" value={eventoId} />
      <input type="hidden" name="regraMudou" value={regraMudou && !voltar ? '1' : '0'} />
      {podeMudarBase ? (
      <fieldset>
        <legend className="rotulo">Base da comissão</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <label className="flex items-center gap-2">
            <input type="radio" name="base" value="artistico" checked={base === 'artistico'} onChange={() => setBase('artistico')} />
            Cachê artístico <span className="tabular-nums text-texto-suave">({reais(valorDaBase('artistico', totalCentavos, ajudaCentavos))})</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="base" value="total" checked={base === 'total'} onChange={() => setBase('total')} />
            Valor total <span className="tabular-nums text-texto-suave">({reais(totalCentavos)})</span>
          </label>
        </div>
        <p className="ajuda">Use o valor total quando a data foi vendida por terceiros.</p>
      </fieldset>
      ) : (
        <p className="text-sm">
          Base da comissão: {base === 'total' ? 'valor total' : 'cachê artístico'}{' '}
          <span className="tabular-nums text-texto-suave">({reais(valorDaBase(base, totalCentavos, ajudaCentavos))})</span>. Só o dono muda a base.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">Forma</span>
          <select name="forma" className="campo" value={forma} onChange={(e) => setForma(e.target.value as 'percentual' | 'fixo')}>
            <option value="percentual">Percentual da base</option>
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
      {ajustada && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="voltarAoPadrao" value="1" checked={voltar} onChange={(e) => setVoltar(e.target.checked)} />
          Voltar à comissão padrão
        </label>
      )}
      <p className="text-sm" aria-live="polite">
        {calculada == null ? 'Digite um valor válido para ver a comissão.' : <>Comissão desta venda: <strong className="tabular-nums">{reais(calculada)}</strong></>}
      </p>
    </Formulario>
  );
}
