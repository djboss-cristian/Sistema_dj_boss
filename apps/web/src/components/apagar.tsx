'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { apagarAcao } from '@/app/(app)/lixeira/acoes';
import { avisarApagado } from './aviso-desfazer';
import { DialogoConfirmacao } from './dialogo-confirmacao';

/**
 * Botão "Apagar": manda para a Lixeira e mostra "Apagado. Desfazer".
 * Sem `confirmar`, apaga na hora. Com `confirmar`, pergunta antes e diz o que vai junto.
 * `voltarPara`: nas páginas de detalhe, leva a pessoa de volta à lista (o aviso aparece lá, via ?apagado=<lote>).
 */
export function BotaoApagar({
  tipo,
  id,
  rotulo = 'Apagar',
  voltarPara,
  confirmar,
  className = 'botao-perigo',
}: {
  tipo: string;
  id: string;
  rotulo?: string;
  voltarPara?: string;
  confirmar?: { titulo: string; texto: React.ReactNode };
  className?: string;
}) {
  const router = useRouter();
  const [pergunta, setPergunta] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, iniciar] = useTransition();

  function apagar() {
    setErro('');
    iniciar(async () => {
      const r = await apagarAcao(tipo, id);
      if (r.erro || !r.lote) {
        setErro(r.erro ?? 'Não foi possível apagar.');
        return;
      }
      setPergunta(false);
      if (voltarPara) router.push(`${voltarPara}${voltarPara.includes('?') ? '&' : '?'}apagado=${r.lote}`);
      else {
        avisarApagado(r.lote);
        router.refresh();
      }
    });
  }

  return (
    <div className="grid gap-1">
      <button type="button" onClick={confirmar ? () => setPergunta(true) : apagar} disabled={ocupado} className={className}>
        {ocupado && !confirmar ? 'Apagando…' : rotulo}
      </button>
      {!confirmar && erro && (
        <p role="alert" className="text-sm font-semibold text-vermelho">
          {erro}
        </p>
      )}
      {confirmar && (
        <DialogoConfirmacao
          aberto={pergunta}
          titulo={confirmar.titulo}
          rotuloConfirmar="Apagar"
          ocupado={ocupado}
          erro={erro}
          aoConfirmar={apagar}
          aoCancelar={() => {
            setPergunta(false);
            setErro('');
          }}
        >
          {confirmar.texto}
          <p>Vai para a Lixeira e dá para desfazer por um tempo.</p>
        </DialogoConfirmacao>
      )}
    </div>
  );
}
