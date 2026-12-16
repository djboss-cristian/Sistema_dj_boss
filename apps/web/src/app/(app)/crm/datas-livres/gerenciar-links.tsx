'use client';
import { useActionState, useState } from 'react';
import { Formulario } from '@/components/formulario';
import { criarLinkDatasLivresAcao } from '../acoes';

const mesAtual = () => new Date().toISOString().slice(0, 7);
const proximoMes = (n: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 7);
};

/** Formulário: escolhe os meses (1 a 12) e até quando o link vale. */
export function GerenciarLinks() {
  const [estado, enviar, enviando] = useActionState(criarLinkDatasLivresAcao, {});
  const [meses, setMeses] = useState<string[]>([mesAtual(), proximoMes(1), proximoMes(2)]);
  const daquiA = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const [expiraEm, setExpiraEm] = useState(daquiA(60));

  const alternar = (m: string) =>
    setMeses((atual) => (atual.includes(m) ? atual.filter((x) => x !== m) : [...atual, m]));

  const opcoes = Array.from({ length: 12 }, (_, i) => proximoMes(i));

  return (
    <section className="painel" aria-label="Novo link de datas livres">
      <h2 className="text-xl font-bold">Novo link</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          enviar(new FormData(e.currentTarget));
        }}
        className="mt-3 grid gap-4"
      >
        {meses.map((m) => (
          <input key={m} type="hidden" name="meses" value={m} />
        ))}
        <fieldset>
          <legend className="rotulo">Meses que o link mostra (1 a 12)</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {opcoes.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={meses.includes(m)}
                onClick={() => alternar(m)}
                className={`rounded-full border px-3 py-1 text-sm font-semibold ${meses.includes(m) ? 'border-acento bg-acento-suave text-acento' : 'border-borda text-texto-suave'}`}
              >
                {m}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block max-w-xs">
          <span className="rotulo">Vale até</span>
          <input name="expiraEm" type="date" value={expiraEm} onChange={(e) => setExpiraEm(e.target.value)} required className="campo" />
        </label>
        <button type="submit" disabled={enviando || meses.length === 0} className="botao-principal w-full sm:w-auto">
          {enviando ? 'Criando…' : 'Criar link'}
        </button>
        <p aria-live="polite" className="min-h-5 break-all text-sm font-semibold">
          {estado.erro ? <span className="text-vermelho">{estado.erro}</span> : estado.ok}
        </p>
      </form>
    </section>
  );
}
