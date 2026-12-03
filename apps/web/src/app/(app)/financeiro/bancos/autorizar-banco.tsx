'use client';
import { useState } from 'react';
import { salvarAutorizacaoPluggyAcao, tokenPluggyAcao } from './acoes';

/** Widget oficial da Pluggy (versão fixa, carregado só quando você pede para autorizar). */
const SCRIPT_PLUGGY = 'https://cdn.pluggy.ai/pluggy-connect/v2.5.0/pluggy-connect.js';

interface OpcoesPluggy {
  connectToken: string;
  updateItem?: string;
  includeSandbox?: boolean;
  onSuccess: (d: { item: { id: string } }) => void;
  onError: (e: { message?: string }) => void;
  onClose?: () => void;
}
declare global {
  interface Window {
    PluggyConnect?: new (o: OpcoesPluggy) => { init: () => Promise<void> | void };
  }
}

function carregarScript(): Promise<void> {
  if (window.PluggyConnect) return Promise.resolve();
  return new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = SCRIPT_PLUGGY;
    s.async = true;
    s.onload = () => (window.PluggyConnect ? ok() : falha(new Error('widget')));
    s.onerror = () => falha(new Error('widget'));
    document.head.appendChild(s);
  });
}

/**
 * Autorizar (ou renovar) um banco pelo Open Finance. Antes de abrir a Pluggy, mostra o que é compartilhado.
 * O app recebe só o id da autorização: a senha fica no ambiente do banco.
 */
export function AutorizarBanco({
  itemId,
  nomeInicial = '',
  rotulo,
  diasAviso,
  sandbox = false,
  configurada,
}: {
  itemId?: string;
  nomeInicial?: string;
  rotulo: string;
  diasAviso: number;
  sandbox?: boolean;
  configurada: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState(nomeInicial);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const renovar = Boolean(itemId);

  async function abrirPluggy() {
    setOcupado(true);
    setMsg({});
    const t = await tokenPluggyAcao(itemId ?? null);
    if (!t.token) {
      setMsg({ erro: t.erro ?? 'Não foi possível falar com a Pluggy.' });
      setOcupado(false);
      return;
    }
    try {
      await carregarScript();
    } catch {
      setMsg({ erro: 'Não foi possível carregar a tela da Pluggy. Confira a internet e tente de novo.' });
      setOcupado(false);
      return;
    }
    const widget = new window.PluggyConnect!({
      connectToken: t.token,
      ...(itemId ? { updateItem: itemId } : {}),
      includeSandbox: sandbox,
      onSuccess: async ({ item }) => {
        const r = await salvarAutorizacaoPluggyAcao(item.id, nome);
        setMsg(r);
        if (r.ok) setAberto(false);
        setOcupado(false);
      },
      onError: (e) => {
        setMsg({ erro: `A autorização não foi concluída${e?.message ? `: ${e.message}` : '.'}` });
        setOcupado(false);
      },
      onClose: () => setOcupado(false),
    });
    await widget.init();
  }

  if (!aberto) {
    return (
      <div>
        <button type="button" className={renovar ? 'botao-secundario' : 'botao-principal w-full sm:w-auto'} onClick={() => setAberto(true)}>
          {rotulo}
        </button>
        <p aria-live="polite" className="mt-1 min-h-5 text-sm">
          {msg.ok && <span className="font-semibold text-pasto">{msg.ok}</span>}
          {msg.erro && <span className="font-semibold text-vermelho">{msg.erro}</span>}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 rounded-2xl border-2 border-couro/50 bg-superficie-2 p-4" role="group" aria-label="Aviso de consentimento">
      <p className="font-bold">{renovar ? 'Renovar a autorização' : 'Antes de autorizar'}</p>
      <ul className="list-disc pl-5 text-sm">
        <li>O app passa a ler, só para consulta, as contas, os saldos e os movimentos (e as faturas de cartão) que você escolher no banco.</li>
        <li>A autorização é feita no ambiente do seu banco, pelo Open Finance, através da Pluggy. O app nunca vê nem guarda sua senha.</li>
        <li>Nada é pago nem transferido por este acesso.</li>
        <li>Vale pelo prazo que você escolher no banco. O app avisa {diasAviso} dias antes de vencer.</li>
        <li>Você pode revogar quando quiser: aqui, no botão Desligar, ou no app do seu banco.</li>
      </ul>
      {!renovar && (
        <label className="block max-w-sm">
          <span className="rotulo">Nome da conexão (opcional)</span>
          <input className="campo" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Nubank pessoal" />
        </label>
      )}
      {!configurada && (
        <p className="text-sm font-semibold text-amarelo">
          As chaves da Pluggy ainda não estão no servidor. Depois de contratar, ponha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET nas variáveis de ambiente.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="botao-principal" disabled={ocupado || !configurada} onClick={abrirPluggy}>
          {ocupado ? 'Abrindo a Pluggy…' : 'Concordo, abrir a Pluggy'}
        </button>
        <button type="button" className="botao-secundario" disabled={ocupado} onClick={() => setAberto(false)}>
          Agora não
        </button>
      </div>
      <p aria-live="polite" className="min-h-5 text-sm">
        {msg.ok && <span className="font-semibold text-pasto">{msg.ok}</span>}
        {msg.erro && <span className="font-semibold text-vermelho">{msg.erro}</span>}
      </p>
    </div>
  );
}
