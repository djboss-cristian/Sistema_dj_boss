'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { DialogoConfirmacao } from '@/components/dialogo-confirmacao';
import { expurgarAcao } from './acoes';

/** Só o administrador vê este botão. Pede confirmação dizendo o que some e que não volta. */
export function ApagarDeVez({ lote, nome, ligados }: { lote: string; nome: string; ligados: number }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, iniciar] = useTransition();

  function confirmar() {
    setErro('');
    iniciar(async () => {
      const r = await expurgarAcao(lote);
      if (r.erro) setErro(r.erro);
      else {
        setAberto(false);
        router.refresh();
      }
    });
  }

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className="botao-perigo">
        Apagar de vez
      </button>
      <DialogoConfirmacao
        aberto={aberto}
        titulo="Apagar de vez?"
        rotuloConfirmar="Apagar de vez"
        ocupado={ocupado}
        erro={erro}
        aoConfirmar={confirmar}
        aoCancelar={() => {
          setAberto(false);
          setErro('');
        }}
      >
        <p>
          Vai sumir para sempre: <strong>{nome}</strong>
          {ligados > 0 && ` e mais ${ligados} ${ligados === 1 ? 'item ligado' : 'itens ligados'} (lançamentos, parcelas, equipe, arquivos)`}.
        </p>
        <p className="font-semibold">Isso não tem volta.</p>
      </DialogoConfirmacao>
    </>
  );
}
