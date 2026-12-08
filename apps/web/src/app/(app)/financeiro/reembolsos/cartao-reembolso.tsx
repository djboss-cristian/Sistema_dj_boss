'use client';
import { useState } from 'react';
import { Formulario } from '@/components/formulario';
import { reembolsarAcao } from './acoes';

interface Item {
  id: string;
  descricao: string;
  valorCentavos: number;
  data: string;
}

const reais = (c: number) => `R$ ${(c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Cartão de uma pessoa: o que ela pagou do próprio bolso, a seleção e o botão "Reembolsar". */
export function CartaoReembolso({
  nome,
  totalCentavos,
  itens,
  hoje,
  contas,
  formas,
  podeEditar,
}: {
  nome: string;
  totalCentavos: number;
  itens: Item[];
  hoje: string;
  contas: { id: string; apelido: string }[];
  formas: { valor: string; texto: string }[];
  podeEditar: boolean;
}) {
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(itens.map((i) => i.id)));
  const selecionado = itens.filter((i) => marcados.has(i.id)).reduce((t, i) => t + i.valorCentavos, 0);
  const alternar = (id: string) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section className="painel" aria-label={`A reembolsar para ${nome}`}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{nome}</h2>
        <p className="text-texto-suave">
          Total a reembolsar: <strong className="tabular-nums text-texto">{reais(totalCentavos)}</strong>
        </p>
      </header>
      {podeEditar ? (
        <Formulario acao={reembolsarAcao} rotulo={`Reembolsar ${reais(selecionado)}`} rotuloEnviando="Reembolsando…" className="mt-3 grid gap-4">
          <ul className="grid gap-2">
            {itens.map((i) => (
              <li key={i.id}>
                <label className="flex min-h-11 items-center gap-3 rounded-lg border border-borda px-3">
                  <input type="checkbox" name="lancamentoId" value={i.id} checked={marcados.has(i.id)} onChange={() => alternar(i.id)} className="size-5 accent-couro" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{i.descricao}</span>
                    <span className="block text-sm text-texto-suave">{dataBR(i.data)}</span>
                  </span>
                  <span className="whitespace-nowrap tabular-nums">{reais(i.valorCentavos)}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="rotulo">Pago em</span>
              <input name="data" type="date" defaultValue={hoje} required className="campo" />
            </label>
            <label className="block">
              <span className="rotulo">Conta de onde saiu</span>
              <select name="contaId" required defaultValue="" className="campo">
                <option value="" disabled>
                  Escolha a conta
                </option>
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.apelido}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="rotulo">Forma</span>
              <select name="formaPagamento" defaultValue="pix" className="campo">
                {formas.map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.texto}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </Formulario>
      ) : (
        <ul className="mt-3 grid gap-2">
          {itens.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 rounded-lg border border-borda px-3 py-2">
              <span>
                {i.descricao} <span className="text-sm text-texto-suave">· {dataBR(i.data)}</span>
              </span>
              <span className="tabular-nums">{reais(i.valorCentavos)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
