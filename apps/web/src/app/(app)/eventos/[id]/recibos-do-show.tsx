'use client';
import { useEffect, useState, useTransition } from 'react';
import { Campo, Formulario } from '@/components/formulario';
import { cancelarReciboAcao, gerarReciboAcao, recibosDoShowAcao } from '../acoes';

type Recibo = { id: string; numeroSequencial: number; valorCentavos: number; recebidoEm: string; canceladoEm: string | null };

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export function RecibosDoShow({ eventoId }: { eventoId: string }) {
  const [recibos, setRecibos] = useState<Recibo[] | null>(null);
  const [enviando, iniciar] = useTransition();
  const [erro, setErro] = useState('');

  const carregar = () =>
    recibosDoShowAcao(eventoId)
      .then(setRecibos)
      .catch(() => setErro('Não foi possível carregar os recibos.'));

  useEffect(() => {
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventoId]);

  if (recibos === null && !erro) return <p className="ajuda mt-2">Carregando…</p>;

  const ativo = recibos?.find((r) => !r.canceladoEm) ?? null;

  return (
    <div className="mt-2 grid gap-3">
      {erro && <p className="font-semibold text-vermelho">{erro}</p>}
      {recibos && recibos.length > 0 && (
        <ul className="divide-y divide-borda">
          {recibos.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="font-semibold">Recibo #{r.numeroSequencial}</span>{' '}
                <span className="text-sm text-texto-suave">
                  {reais(r.valorCentavos)} · recebido em {dataBR(r.recebidoEm)}
                  {r.canceladoEm ? ' · CANCELADO' : ''}
                </span>
              </span>
              {!r.canceladoEm && (
                <details className="w-full sm:w-auto">
                  <summary className="cursor-pointer text-sm font-semibold text-vermelho">Cancelar recibo</summary>
                  <Formulario
                    acao={cancelarReciboAcao}
                    rotulo="Cancelar recibo"
                    variante="perigo"
                    limparAoSalvar={false}
                    className="mt-2 grid gap-2"
                  >
                    <input type="hidden" name="id" value={r.id} />
                    <Campo rotulo="Motivo" nome="motivo" required />
                  </Formulario>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {recibos && recibos.length === 0 && <p className="ajuda">Nenhum recibo emitido ainda.</p>}

      {!ativo && (
        <Formulario acao={gerarReciboAcao} rotulo="Gerar recibo" limparAoSalvar={false} variante="secundario">
          <input type="hidden" name="id" value={eventoId} />
        </Formulario>
      )}
      <p className="ajuda">
        O recibo usa o valor já recebido do show, com número sequencial e valor por extenso. Ele aparece no histórico do show e não pode ser apagado: só cancelado, com motivo.
      </p>
      <button type="button" className="text-sm underline" disabled={enviando} onClick={() => { setErro(''); iniciar(async () => { await carregar(); }); }}>
        Atualizar lista
      </button>
    </div>
  );
}
