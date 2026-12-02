'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { descartarDaFila, enviarFila, EVENTO_FILA, lerFila, type ItemFila } from './fila';

/** Fica no layout: ao abrir o app e quando a internet volta, envia os lançamentos guardados. */
export function SincronizarFila({ usuarioId }: { usuarioId: string }) {
  const router = useRouter();
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    const tentar = async () => {
      if (!lerFila(usuarioId).length) return;
      const salvos = await enviarFila(usuarioId).catch(() => 0);
      if (salvos > 0) {
        setAviso(salvos === 1 ? '1 lançamento feito sem internet foi enviado.' : `${salvos} lançamentos feitos sem internet foram enviados.`);
        router.refresh();
      }
    };
    void tentar();
    window.addEventListener('online', tentar);
    return () => window.removeEventListener('online', tentar);
  }, [usuarioId, router]);

  if (!aviso) return null;
  return (
    <div role="status" className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-verde/50 bg-superficie p-3 shadow-lg">
      <p className="text-sm font-semibold text-verde">{aviso}</p>
      <button type="button" onClick={() => setAviso('')} className="text-sm underline">
        Fechar
      </button>
    </div>
  );
}

/** Lista o que está guardado neste aparelho esperando conexão. */
export function FilaPendente({ usuarioId }: { usuarioId: string }) {
  const router = useRouter();
  const [itens, setItens] = useState<ItemFila[]>([]);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    const atualizar = () => setItens(lerFila(usuarioId));
    atualizar();
    window.addEventListener(EVENTO_FILA, atualizar);
    window.addEventListener('storage', atualizar);
    return () => {
      window.removeEventListener(EVENTO_FILA, atualizar);
      window.removeEventListener('storage', atualizar);
    };
  }, [usuarioId]);

  if (!itens.length) return null;

  async function enviarAgora() {
    setEnviando(true);
    const salvos = await enviarFila(usuarioId).catch(() => 0);
    setEnviando(false);
    if (salvos) router.refresh();
  }

  return (
    <section className="painel mb-6 border-amarelo/60" aria-labelledby="fila">
      <h2 id="fila" className="text-lg font-bold">
        Guardados neste aparelho ({itens.length})
      </h2>
      <p className="ajuda mt-1">Feitos sem internet. São enviados sozinhos quando a conexão voltar.</p>
      <ul className="mt-3 divide-y divide-borda">
        {itens.map((i) => (
          <li key={i.payload.chaveOffline} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
            <span>
              <span className="font-semibold">{i.payload.descricao || 'Transferência'}</span>{' '}
              <span className="text-sm text-texto-suave">{i.payload.valor ? `R$ ${i.payload.valor}` : 'sem valor'}</span>
              {i.erro && <span className="block text-sm font-semibold text-vermelho">Não aceito: {i.erro}</span>}
            </span>
            <button
              type="button"
              className="text-sm text-vermelho underline"
              onClick={() => {
                if (confirm('Descartar este lançamento guardado? Ele não foi enviado.')) descartarDaFila(i.payload.chaveOffline);
              }}
            >
              Descartar
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={enviarAgora} disabled={enviando} className="botao-secundario mt-3">
        {enviando ? 'Enviando…' : 'Enviar agora'}
      </button>
    </section>
  );
}
