'use client';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { simboloDoIcone } from '@djboss/financeiro/metas-icones';
import { metaComemoradaAcao } from '../acoes-gerais';

const CORES = ['var(--dourado)', 'var(--couro)', 'var(--pasto)', 'var(--status-amarelo)', 'var(--sobre-couro)'];

/**
 * Comemoração da meta concluída: confete caindo sobre um selo de couro com pesponto dourado.
 * Aparece uma vez por meta. Com "reduzir movimento", mostra só o selo, sem animação.
 */
export function Comemoracao({
  metas,
  aoFechar = metaComemoradaAcao,
}: {
  metas: { id: string; nome: string; icone: string; alvo: string }[];
  /** Grava que a meta já foi comemorada. Padrão: metas do Financeiro. */
  aoFechar?: (id: string) => Promise<unknown>;
}) {
  const [fila, setFila] = useState(metas);
  const [, iniciar] = useTransition();
  const botao = useRef<HTMLButtonElement>(null);
  const atual = fila[0];

  const pedacos = useMemo(
    () =>
      Array.from({ length: 90 }, (_, i) => ({
        esquerda: Math.random() * 100,
        atraso: Math.random() * 1.2,
        duracao: 2.4 + Math.random() * 1.8,
        giro: Math.random() * 720 - 360,
        largura: 6 + Math.random() * 6,
        cor: CORES[i % CORES.length],
        redondo: i % 4 === 0,
      })),
    // Um confete novo para cada meta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [atual?.id],
  );

  useEffect(() => {
    botao.current?.focus();
  }, [atual?.id]);

  if (!atual) return null;

  function fechar() {
    const id = atual!.id;
    setFila((f) => f.slice(1));
    iniciar(async () => {
      await aoFechar(id);
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="comemoracao-titulo"
      className="fixed inset-0 z-50 grid place-items-center bg-fundo/80 p-4 backdrop-blur-sm"
      onKeyDown={(e) => e.key === 'Escape' && fechar()}
    >
      <div aria-hidden className="confete pointer-events-none absolute inset-0 overflow-hidden">
        {pedacos.map((p, i) => (
          <span
            key={i}
            style={{
              left: `${p.esquerda}%`,
              width: p.largura,
              height: p.redondo ? p.largura : p.largura * 1.8,
              background: p.cor,
              borderRadius: p.redondo ? '50%' : 2,
              animationDelay: `${p.atraso}s`,
              animationDuration: `${p.duracao}s`,
              ['--giro' as string]: `${p.giro}deg`,
            }}
          />
        ))}
      </div>
      <div className="selo-meta costura relative w-full max-w-sm rounded-3xl bg-couro px-6 pb-6 pt-8 text-center text-sobre-couro shadow-2xl">
        <p className="text-6xl" aria-hidden>
          {simboloDoIcone(atual.icone)}
        </p>
        <p className="mt-3 text-sm font-semibold text-dourado">Meta concluída</p>
        <h2 id="comemoracao-titulo" className="mt-1 text-3xl font-bold">
          {atual.nome}
        </h2>
        <p className="mt-2 text-sobre-couro/85">{atual.alvo} alcançados. Isso vai para o quadro de metas concluídas.</p>
        <button
          ref={botao}
          type="button"
          onClick={fechar}
          className="botao mt-6 w-full bg-dourado text-couro-forte hover:bg-sobre-couro"
        >
          Comemorar e fechar
        </button>
      </div>
    </div>
  );
}
