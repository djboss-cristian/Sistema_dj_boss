'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  normalizarWidgetsPainel,
  type ConfigWidgetPainel,
  type WidgetPainelId,
} from './painel-widgets';
import { restaurarWidgetsPainel, salvarWidgetsPainel } from './acoes-painel';

const NOMES: Record<WidgetPainelId, string> = {
  resumo_semana: 'Resumo da semana',
  financeiro: 'Caixas (PJ/PF)',
  metas: 'Metas concluídas',
  proximos_shows: 'Próximos 7 dias',
  reservas: 'Reservas e repasses',
  crm_alertas: 'Holds e negociações paradas',
  pos_venda: 'Pós-venda e parcerias',
  assistente_cta: 'Assistente com IA',
  config_pendencias: 'Itens a configurar',
  seguranca: 'Segurança (acessos negados)',
};

export function PersonalizarPainel({
  valor,
  disponiveis,
}: {
  valor: ConfigWidgetPainel[];
  disponiveis: WidgetPainelId[];
}) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<ConfigWidgetPainel[]>(() => normalizarWidgetsPainel(valor));
  const [pending, startTransition] = useTransition();
  const disponivel = useMemo(() => new Set(disponiveis), [disponiveis]);
  const lista = rascunho.filter((w) => disponivel.has(w.id));

  function abrir() {
    setRascunho(normalizarWidgetsPainel(valor));
    setAberto(true);
  }

  function mover(id: WidgetPainelId, dir: -1 | 1) {
    setRascunho((atual) => {
      const idx = atual.findIndex((w) => w.id === id);
      const destino = idx + dir;
      if (idx < 0 || destino < 0 || destino >= atual.length) return atual;
      const copia = [...atual];
      const [item] = copia.splice(idx, 1);
      copia.splice(destino, 0, item!);
      return copia;
    });
  }

  function alternar(id: WidgetPainelId) {
    setRascunho((atual) => atual.map((w) => (w.id === id ? { ...w, oculto: !w.oculto } : w)));
  }

  function salvar() {
    startTransition(async () => {
      await salvarWidgetsPainel(rascunho);
      setAberto(false);
    });
  }

  function restaurar() {
    startTransition(async () => {
      await restaurarWidgetsPainel();
      setAberto(false);
    });
  }

  return (
    <>
      <button type="button" className="botao-secundario min-h-10 px-3 text-sm" onClick={abrir}>
        Personalizar painel
      </button>

      {aberto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-texto/20 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Personalizar painel"
          onKeyDown={(e) => { if (e.key === 'Escape') setAberto(false); }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setAberto(false); }}
        >
          <div className="w-full max-w-2xl rounded-camada border border-borda bg-superficie p-5 shadow-flutuante animar-entrada sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.08em] text-acento">Seu jeito de ver</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight">Personalizar painel</h2>
                <p className="mt-2 text-sm text-texto-suave">
                  Mostre, oculte ou mude a ordem dos blocos. A mudança vale só para a sua conta.
                </p>
              </div>
              <button type="button" autoFocus className="botao-secundario min-h-10 min-w-10 px-0" onClick={() => setAberto(false)} aria-label="Fechar">
                ✕
              </button>
            </div>

            <ul className="mt-5 grid gap-2">
              {lista.map((w, idx) => (
                <li key={w.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-borda bg-superficie-2/45 px-3 py-3">
                  <label className="flex min-w-0 flex-1 items-center gap-3">
                    <input
                      type="checkbox"
                      className="h-5 w-5 rounded border-borda text-acento"
                      checked={!w.oculto}
                      onChange={() => alternar(w.id)}
                    />
                    <span className={`font-medium ${w.oculto ? 'text-texto-suave' : 'text-texto'}`}>{NOMES[w.id]}</span>
                    {w.oculto && <span className="chip text-xs">Oculto</span>}
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="botao-secundario min-h-9 min-w-9 px-0 text-sm"
                      onClick={() => mover(w.id, -1)}
                      disabled={idx === 0 || pending}
                      aria-label={`Mover ${NOMES[w.id]} para cima`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="botao-secundario min-h-9 min-w-9 px-0 text-sm"
                      onClick={() => mover(w.id, 1)}
                      disabled={idx === lista.length - 1 || pending}
                      aria-label={`Mover ${NOMES[w.id]} para baixo`}
                    >
                      ↓
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" className="botao-secundario" onClick={restaurar} disabled={pending}>
                Restaurar padrão
              </button>
              <div className="flex flex-col gap-3 sm:flex-row">
                <button type="button" className="botao-secundario" onClick={() => setAberto(false)} disabled={pending}>
                  Cancelar
                </button>
                <button type="button" className="botao-principal" onClick={salvar} disabled={pending}>
                  {pending ? 'Salvando…' : 'Salvar painel'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
