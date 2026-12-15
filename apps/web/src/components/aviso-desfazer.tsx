'use client';
import { Suspense, useCallback, useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { restaurarAcao } from '@/app/(app)/lixeira/acoes';

const EVENTO = 'djboss:apagado';
/** Quanto o aviso fica na tela. */
export const SEGUNDOS_DO_AVISO = 8;

/** Mostra o aviso "Apagado. Desfazer" sem trocar de página (apagou na própria lista). */
export function avisarApagado(lote: string) {
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: { lote } }));
}

/**
 * Aviso "Apagado. Desfazer", fixo no rodapé, 8 segundos.
 * Chega por dois caminhos: o evento acima, ou o parâmetro ?apagado=<lote> na página para onde a pessoa
 * foi levada depois de apagar numa página de detalhe. Fica no layout, então vale em qualquer tela.
 */
export function AvisoDesfazer() {
  return (
    <Suspense fallback={null}>
      <Aviso />
    </Suspense>
  );
}

type Estado = { lote?: string; texto: string; erro?: boolean } | null;

function Aviso() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [estado, setEstado] = useState<Estado>(null);
  const [pausado, setPausado] = useState(false);
  const [ocupado, iniciar] = useTransition();

  const mostrar = useCallback((lote: string) => setEstado({ lote, texto: 'Apagado.' }), []);

  // Chegada por parâmetro: mostra o aviso e limpa o endereço.
  const doParametro = params.get('apagado');
  useEffect(() => {
    if (!doParametro) return;
    mostrar(doParametro);
    const resto = new URLSearchParams(params.toString());
    resto.delete('apagado');
    const consulta = resto.toString();
    router.replace(consulta ? `${pathname}?${consulta}` : pathname, { scroll: false });
  }, [doParametro, mostrar, params, pathname, router]);

  // Chegada por evento (apagou na própria lista).
  useEffect(() => {
    const ouvir = (e: Event) => mostrar((e as CustomEvent<{ lote: string }>).detail.lote);
    window.addEventListener(EVENTO, ouvir);
    return () => window.removeEventListener(EVENTO, ouvir);
  }, [mostrar]);

  // Some sozinho. Com o mouse ou o foco em cima, espera.
  useEffect(() => {
    if (!estado || pausado || ocupado) return;
    const t = setTimeout(() => setEstado(null), SEGUNDOS_DO_AVISO * 1000);
    return () => clearTimeout(t);
  }, [estado, pausado, ocupado]);

  function desfazer() {
    const lote = estado?.lote;
    if (!lote) return;
    iniciar(async () => {
      const r = await restaurarAcao(lote);
      if (r.erro) setEstado({ texto: r.erro, erro: true });
      else {
        setEstado({ texto: 'Restaurado.' });
        router.refresh();
      }
    });
  }

  return (
    <div
      aria-live="polite"
      role="status"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex justify-center sm:inset-x-auto sm:bottom-6 sm:right-6"
    >
      {estado && (
        <div
          className={`pointer-events-auto flex w-full max-w-md flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border bg-superficie/95 px-4 py-3 shadow-[var(--sombra-media)] backdrop-blur-sm animar-entrada ${
            estado.erro ? 'border-vermelho/40' : 'border-borda'
          }`}
          onMouseEnter={() => setPausado(true)}
          onMouseLeave={() => setPausado(false)}
          onFocus={() => setPausado(true)}
          onBlur={() => setPausado(false)}
        >
          <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${estado.erro ? 'bg-vermelho' : 'bg-verde'}`} />
          <p className={`min-w-0 flex-1 font-semibold ${estado.erro ? 'text-vermelho' : ''}`}>{estado.texto}</p>
          {estado.lote && (
            <button type="button" onClick={desfazer} disabled={ocupado} className="botao-secundario min-h-10 px-3 text-sm">
              {ocupado ? 'Desfazendo…' : 'Desfazer'}
            </button>
          )}
          <button type="button" onClick={() => setEstado(null)} aria-label="Fechar aviso" className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full text-texto-suave hover:bg-superficie-2 hover:text-texto">
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
