'use client';
import { useState } from 'react';

const centavosDe = (texto: string): number | null => {
  const limpo = texto.replace(/R\$/i, '').replace(/\s/g, '');
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, decimal = ''] = limpo.replace(/\./g, '').split(',');
  return Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
};
const textoDe = (c: number) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Mesmo dia, N meses depois (dia 31 vira o último dia do mês). */
function somarMeses(data: string, meses: number): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

type Linha = { vencimento: string; valor: string };

/** Cachê e forma de pagamento da venda: à vista ou parcelado (2 a 24), com a soma conferida na hora. */
export function CamposPagamento({
  cacheInicial,
  dataInicial,
  cacheFixo = false,
  parcelasIniciais = [],
}: {
  cacheInicial: string;
  dataInicial: string;
  /** Só a forma de pagamento muda; o cachê é mostrado, não editado. */
  cacheFixo?: boolean;
  parcelasIniciais?: Linha[];
}) {
  const [cache, setCache] = useState(cacheInicial);
  const [forma, setForma] = useState<'avista' | 'parcelado'>(parcelasIniciais.length ? 'parcelado' : 'avista');
  const [linhas, setLinhas] = useState<Linha[]>(
    parcelasIniciais.length
      ? parcelasIniciais
      : [
          { vencimento: '', valor: '' },
          { vencimento: '', valor: '' },
        ],
  );

  const total = centavosDe(cache);
  const soma = linhas.reduce((s, l) => s + (centavosDe(l.valor) ?? 0), 0);
  const mudar = (i: number, campo: keyof Linha, valor: string) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)));

  function dividirIgual() {
    if (!total) return;
    const n = linhas.length;
    const base = Math.floor(total / n);
    const dataShow = (document.querySelector<HTMLInputElement>('input[name="data"]')?.value || dataInicial) ?? '';
    setLinhas(
      linhas.map((l, i) => ({
        vencimento: dataShow ? somarMeses(dataShow, i) : l.vencimento,
        valor: textoDe(i === n - 1 ? total - base * (n - 1) : base),
      })),
    );
  }

  return (
    <div className="grid gap-4">
      {cacheFixo ? (
        <p>
          Cachê: <span className="font-semibold">{total != null ? reais(total) : '—'}</span>
        </p>
      ) : (
        <label className="block">
          <span className="rotulo">Cachê fechado (R$)</span>
          <input name="cache" required inputMode="decimal" className="campo" placeholder="Ex.: 9.000,00" value={cache} onChange={(e) => setCache(e.target.value)} />
        </label>
      )}

      <fieldset className="grid gap-2">
        <legend className="rotulo">Forma de pagamento</legend>
        <div className="flex flex-wrap gap-4">
          {(
            [
              ['avista', 'À vista'],
              ['parcelado', 'Parcelado'],
            ] as const
          ).map(([valor, rotulo]) => (
            <label key={valor} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="forma" value={valor} checked={forma === valor} onChange={() => setForma(valor)} />
              {rotulo}
            </label>
          ))}
        </div>
        <p className="ajuda">
          {forma === 'avista'
            ? 'Um recebimento só, na quarta seguinte ao show, como os shows de hoje.'
            : 'Cada parcela entra no recebimento da quarta seguinte ao vencimento dela, com a comissão proporcional.'}
        </p>
      </fieldset>

      {forma === 'parcelado' && (
        <div className="grid gap-3 rounded-xl border border-borda p-3">
          <ol className="grid gap-3">
            {linhas.map((l, i) => (
              <li key={i} className="grid grid-cols-[auto_1fr_1fr] items-end gap-2">
                <span className="pb-3 text-sm font-semibold text-texto-suave">{i + 1}ª</span>
                <label className="block">
                  <span className="rotulo">Vencimento</span>
                  <input type="date" name="parcelaVencimento" required className="campo" value={l.vencimento} onChange={(e) => mudar(i, 'vencimento', e.target.value)} />
                </label>
                <label className="block">
                  <span className="rotulo">Valor (R$)</span>
                  <input name="parcelaValor" required inputMode="decimal" className="campo" value={l.valor} onChange={(e) => mudar(i, 'valor', e.target.value)} />
                </label>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="botao-secundario" disabled={linhas.length >= 24} onClick={() => setLinhas([...linhas, { vencimento: '', valor: '' }])}>
              Mais uma parcela
            </button>
            <button type="button" className="botao-secundario" disabled={linhas.length <= 2} onClick={() => setLinhas(linhas.slice(0, -1))}>
              Tirar a última
            </button>
            <button type="button" className="botao-secundario" disabled={!total} onClick={dividirIgual}>
              Dividir igual, mês a mês
            </button>
          </div>
          <p aria-live="polite" className={`text-sm font-semibold ${total != null && soma !== total ? 'text-vermelho' : 'text-pasto'}`}>
            Soma das parcelas: {reais(soma)}
            {total != null && soma !== total && ` · falta ${reais(total - soma)} para fechar o cachê de ${reais(total)}`}
          </p>
        </div>
      )}
    </div>
  );
}
