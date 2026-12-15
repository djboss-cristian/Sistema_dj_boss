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
  valorCentavos: number | null;
  parado: boolean;
  diasParado: number;
  holdsAtivos: number;
  semProximoPasso: boolean;
  atividadeAtrasada: boolean;
}

export interface ColunaQuadro {
  etapa: Etapa;
  texto: string;
  negociacoes: CartaoQuadro[];
}

/** Faixa de 3px no topo de cada coluna, na cor da etapa. */
const corDaColuna: Record<Etapa, string> = {
  lead: 'bg-cinza',
  qualificado: 'bg-destaque',
  proposta: 'bg-acento',
  negociacao: 'bg-amarelo',
  fechado: 'bg-verde',
  perdido: 'bg-vermelho',
};

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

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
        {!pendente && mensagem.ok && !mensagem.erro && <span className="font-semibold text-verde">{mensagem.ok}</span>}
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
              className={`relative flex min-h-64 flex-col overflow-hidden rounded-card border border-borda bg-superficie-2/70 p-2 pt-3 ${
                sobre === c.etapa ? 'bg-acento-suave ring-2 ring-acento/50' : ''
              }`}
            >
              <span aria-hidden className={`absolute inset-x-0 top-0 h-[3px] ${corDaColuna[c.etapa]}`} />
              <h2 className="px-1.5 pb-2">
                <span className="flex items-baseline justify-between gap-2 text-base font-semibold">
                  {c.texto}
                  <span className="rounded-full bg-superficie px-2 text-xs font-semibold text-texto-suave">{c.negociacoes.length}</span>
                </span>
                <span className="block text-sm font-normal text-texto-suave">
                  {(() => {
                    const soma = c.negociacoes.reduce((s, n) => s + (n.valorCentavos ?? 0), 0);
                    return soma > 0 ? reais(soma) : 'Sem valor';
                  })()}
                </span>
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
                    className={`rounded-2xl border border-borda bg-superficie p-3 shadow-suave transition-[transform,box-shadow,opacity] duration-150 hover:-translate-y-0.5 hover:shadow-[var(--sombra-media)] ${
                      podeEditar ? 'cursor-grab active:cursor-grabbing' : ''
                    } ${arrastando === n.id ? 'rotate-1 opacity-60 shadow-flutuante' : ''}`}
                  >
                    <Link href={`/crm/negociacao/${n.id}`} className="block font-semibold leading-snug hover:text-acento">
                      {n.titulo}
                    </Link>
                    <p className="mt-0.5 text-sm text-texto-suave">{[n.clienteNome, n.local].filter(Boolean).join(' · ')}</p>
                    {n.valor && <p className="mt-2 text-lg font-semibold tracking-tight">{n.valor}</p>}
                    {(n.dataDesejada || n.carteiraNome) && (
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-texto-suave">
                        {n.dataDesejada && <span>Data {n.dataDesejada}</span>}
                        {n.carteiraNome && <span>Responsável: {n.carteiraNome}</span>}
                      </p>
                    )}
                    {(n.parado || n.holdsAtivos > 0 || n.semProximoPasso || n.atividadeAtrasada) && (
                      <p className="mt-2 flex flex-wrap gap-1">
                        {n.atividadeAtrasada && (
                          <span className="rounded-full bg-vermelho/15 px-2 py-0.5 text-xs font-semibold text-vermelho">
                            Atividade atrasada
                          </span>
                        )}
                        {n.semProximoPasso && (
                          <span className="rounded-full bg-amarelo/15 px-2 py-0.5 text-xs font-semibold text-amarelo">
                            Sem próximo passo
                          </span>
                        )}
                        {n.parado && (
                          <span className="rounded-full bg-amarelo/15 px-2 py-0.5 text-xs font-semibold text-amarelo">
                            Parado há {n.diasParado} {n.diasParado === 1 ? 'dia' : 'dias'}
                          </span>
                        )}
                        {n.holdsAtivos > 0 && (
                          <span className="rounded-full bg-destaque/15 px-2 py-0.5 text-xs font-semibold text-destaque">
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
                          className="campo min-h-9 h-9 rounded-full bg-superficie-2 py-0 text-sm font-semibold text-texto-suave"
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
              {c.negociacoes.length === 0 && (
                <p className="mx-1 rounded-2xl border border-dashed border-borda px-3 py-6 text-center text-sm text-texto-suave">
                  {podeEditar ? 'Nenhuma negociação. Arraste uma para cá.' : 'Nenhuma negociação.'}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>

      <dialog
        ref={dialogo}
        onClose={() => setPerda(null)}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] p-0"
      >
        <form onSubmit={confirmarPerda} className="grid gap-4 p-6">
          <h2 className="text-lg font-semibold">Marcar como perdida</h2>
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
