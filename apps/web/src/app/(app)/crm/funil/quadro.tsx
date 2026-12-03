'use client';
import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { moverEtapaAcao } from '../acoes';

type Etapa = 'lead' | 'qualificado' | 'proposta' | 'negociacao' | 'fechado' | 'perdido';

export interface CartaoQuadro {
  id: string;
  titulo: string;
  clienteNome: string;
  local: string;
  carteiraNome: string | null;
  dataDesejada: string | null;
  valor: string | null;
  parado: boolean;
  diasParado: number;
  holdsAtivos: number;
}

export interface ColunaQuadro {
  etapa: Etapa;
  texto: string;
  negociacoes: CartaoQuadro[];
}

const corDaColuna: Record<Etapa, string> = {
  lead: 'border-t-cinza',
  qualificado: 'border-t-dourado',
  proposta: 'border-t-couro',
  negociacao: 'border-t-amarelo',
  fechado: 'border-t-verde',
  perdido: 'border-t-vermelho',
};

/**
 * Quadro do funil. Arrastar um cartão para outra coluna muda a etapa; quem não arrasta (celular,
 * teclado) usa o seletor "Mover para" de cada cartão. "Perdido" sempre pergunta o motivo.
 */
export function QuadroFunil({ colunas, podeEditar }: { colunas: ColunaQuadro[]; podeEditar: boolean }) {
  const [pendente, iniciar] = useTransition();
  const [mensagem, setMensagem] = useState<{ erro?: string; ok?: string }>({});
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<Etapa | null>(null);
  const [perda, setPerda] = useState<{ id: string; titulo: string } | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);

  const etapaAtual = (id: string) => colunas.find((c) => c.negociacoes.some((n) => n.id === id))?.etapa;

  function mover(id: string, etapa: Etapa, motivo = '') {
    if (etapaAtual(id) === etapa) return;
    if (etapa === 'perdido' && !motivo) {
      const titulo = colunas.flatMap((c) => c.negociacoes).find((n) => n.id === id)?.titulo ?? '';
      setPerda({ id, titulo });
      dialogo.current?.showModal();
      return;
    }
    const f = new FormData();
    f.set('id', id);
    f.set('etapa', etapa);
    f.set('motivo', motivo);
    iniciar(async () => setMensagem(await moverEtapaAcao({}, f)));
  }

  function confirmarPerda(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const motivo = String(new FormData(e.currentTarget).get('motivo') ?? '').trim();
    if (!perda || !motivo) return;
    dialogo.current?.close();
    mover(perda.id, 'perdido', motivo);
    setPerda(null);
    e.currentTarget.reset();
  }

  return (
    <>
      <p aria-live="polite" className="mb-2 min-h-5 text-sm">
        {pendente && <span className="text-texto-suave">Salvando…</span>}
        {!pendente && mensagem.erro && <span className="font-semibold text-vermelho">{mensagem.erro}</span>}
        {!pendente && mensagem.ok && !mensagem.erro && <span className="font-semibold text-pasto">{mensagem.ok}</span>}
      </p>

      <div className="-mx-4 overflow-x-auto px-4 pb-4">
        <ol className="grid auto-cols-[17rem] grid-flow-col gap-3" aria-label="Etapas do funil">
          {colunas.map((c) => (
            <li
              key={c.etapa}
              aria-label={`${c.texto}: ${c.negociacoes.length}`}
              onDragOver={(e) => {
                if (!podeEditar || !arrastando) return;
                e.preventDefault();
                setSobre(c.etapa);
              }}
              onDragLeave={() => setSobre((s) => (s === c.etapa ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain') || arrastando;
                setSobre(null);
                setArrastando(null);
                if (id) mover(id, c.etapa);
              }}
              className={`flex min-h-64 flex-col rounded-2xl border border-t-4 border-borda bg-superficie-2/60 p-2 ${corDaColuna[c.etapa]} ${
                sobre === c.etapa ? 'ring-2 ring-couro' : ''
              }`}
            >
              <h2 className="flex items-baseline justify-between px-1 pb-2 font-bold">
                {c.texto}
                <span className="text-sm font-semibold text-texto-suave">{c.negociacoes.length}</span>
              </h2>
              <ul className="grid gap-2">
                {c.negociacoes.map((n) => (
                  <li
                    key={n.id}
                    draggable={podeEditar}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', n.id);
                      e.dataTransfer.effectAllowed = 'move';
                      setArrastando(n.id);
                    }}
                    onDragEnd={() => {
                      setArrastando(null);
                      setSobre(null);
                    }}
                    className={`rounded-xl border border-borda bg-superficie p-3 shadow-sm ${podeEditar ? 'cursor-grab active:cursor-grabbing' : ''} ${
                      arrastando === n.id ? 'opacity-50' : ''
                    }`}
                  >
                    <Link href={`/crm/negociacao/${n.id}`} className="block font-semibold hover:underline">
                      {n.titulo}
                    </Link>
                    <p className="text-sm text-texto-suave">{[n.clienteNome, n.local].filter(Boolean).join(' · ')}</p>
                    {(n.dataDesejada || n.valor) && (
                      <p className="mt-1 text-sm">{[n.dataDesejada && `Data: ${n.dataDesejada}`, n.valor].filter(Boolean).join(' · ')}</p>
                    )}
                    {n.carteiraNome && <p className="text-xs text-texto-suave">Carteira: {n.carteiraNome}</p>}
                    {(n.parado || n.holdsAtivos > 0) && (
                      <p className="mt-2 flex flex-wrap gap-1">
                        {n.parado && (
                          <span className="rounded-full bg-amarelo/20 px-2 py-0.5 text-xs font-semibold">
                            Parado há {n.diasParado} {n.diasParado === 1 ? 'dia' : 'dias'}
                          </span>
                        )}
                        {n.holdsAtivos > 0 && (
                          <span className="rounded-full bg-dourado/20 px-2 py-0.5 text-xs font-semibold">
                            {n.holdsAtivos === 1 ? '1 data segurada' : `${n.holdsAtivos} datas seguradas`}
                          </span>
                        )}
                      </p>
                    )}
                    {podeEditar && (
                      <label className="mt-2 block">
                        <span className="sr-only">Mover {n.titulo} para</span>
                        <select
                          value=""
                          disabled={pendente}
                          onChange={(e) => e.target.value && mover(n.id, e.target.value as Etapa)}
                          className="campo h-9 py-0 text-sm"
                        >
                          <option value="">Mover para…</option>
                          {colunas
                            .filter((o) => o.etapa !== c.etapa)
                            .map((o) => (
                              <option key={o.etapa} value={o.etapa}>
                                {o.texto}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
              {c.negociacoes.length === 0 && <p className="px-1 text-sm text-texto-suave">Nenhuma.</p>}
            </li>
          ))}
        </ol>
      </div>

      <dialog
        ref={dialogo}
        onClose={() => setPerda(null)}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-borda bg-superficie p-0 text-texto backdrop:bg-black/50"
      >
        <form onSubmit={confirmarPerda} className="grid gap-4 p-5">
          <h2 className="text-lg font-bold">Marcar como perdida</h2>
          {perda && <p className="text-sm text-texto-suave">{perda.titulo}</p>}
          <label className="block">
            <span className="rotulo">Por que perdeu?</span>
            <input name="motivo" required maxLength={500} className="campo" placeholder="Ex.: fechou com outro artista, sem verba" autoFocus />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="botao-perigo">
              Marcar como perdida
            </button>
            <button type="button" className="botao-secundario" onClick={() => dialogo.current?.close()}>
              Cancelar
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
