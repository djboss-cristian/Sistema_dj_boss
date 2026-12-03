'use client';
import { useEffect, useState } from 'react';

interface Aviso {
  chave: string;
  titulo: string;
  corpo: string;
  url: string;
}

const CHAVE_VISTOS = 'djb_avisos_vistos';

function lerVistos(): string[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_VISTOS) ?? '[]') as string[];
  } catch {
    return [];
  }
}

/**
 * Aviso no navegador: ao abrir o app, mostra uma notificação para cada conta que vence hoje
 * ou amanhã (e um resumo das atrasadas). Cada aviso aparece uma vez por dia neste aparelho.
 * Só funciona depois que a pessoa permitir notificações (botão em Financeiro › Visão geral).
 */
export function AvisosNoNavegador() {
  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    let cancelado = false;
    fetch('/api/avisos/hoje', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ avisos: Aviso[] }>) : { avisos: [] }))
      .then(async ({ avisos }) => {
        if (cancelado) return;
        const vistos = lerVistos();
        const novos = avisos.filter((a) => !vistos.includes(a.chave));
        if (!novos.length) return;
        const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
        for (const a of novos) {
          const opcoes = { body: a.corpo, tag: a.chave, icon: '/icone.svg', data: { url: a.url } };
          if (reg) await reg.showNotification(a.titulo, opcoes);
          else new Notification(a.titulo, opcoes).onclick = () => window.location.assign(a.url);
        }
        try {
          // Guarda só os últimos dias, para a lista não crescer sem fim.
          localStorage.setItem(CHAVE_VISTOS, JSON.stringify([...novos.map((a) => a.chave), ...vistos].slice(0, 200)));
        } catch {
          /* sem armazenamento: pode repetir, sem problema */
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);
  return null;
}

function chaveParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const preenchido = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const bruto = atob(preenchido);
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

type Estado = 'carregando' | 'sem-suporte' | 'negado' | 'desligado' | 'ligado';

/** Liga as notificações de vencimento neste aparelho (celular ou computador). */
export function AtivarNotificacoes() {
  const [estado, setEstado] = useState<Estado>('carregando');
  const [mensagem, setMensagem] = useState('');
  const chavePublica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    if (typeof Notification === 'undefined') return setEstado('sem-suporte');
    if (Notification.permission === 'denied') return setEstado('negado');
    setEstado(Notification.permission === 'granted' ? 'ligado' : 'desligado');
  }, []);

  async function ativar() {
    setMensagem('');
    const permissao = await Notification.requestPermission();
    if (permissao !== 'granted') {
      setEstado(permissao === 'denied' ? 'negado' : 'desligado');
      return;
    }
    setEstado('ligado');
    // Push (avisa mesmo com o app fechado): precisa do service worker e da chave pública VAPID.
    if (!chavePublica || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setMensagem('Avisos ligados: aparecem quando você abrir o app. O aviso com o app fechado ainda depende da configuração do servidor.');
      return;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      const inscricao =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chavePublica) }));
      const r = await fetch('/api/push/inscrever', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inscricao.toJSON()),
      });
      setMensagem(r.ok ? 'Pronto: este aparelho vai receber os avisos de vencimento.' : 'Avisos ligados só com o app aberto. Tente de novo mais tarde.');
    } catch {
      setMensagem('Avisos ligados só com o app aberto. Este navegador recusou o aviso com o app fechado.');
    }
  }

  if (estado === 'carregando') return null;
  return (
    <div className="text-sm">
      {estado === 'sem-suporte' && <p className="text-texto-suave">Este navegador não mostra notificações. No iPhone, instale o app na tela inicial primeiro.</p>}
      {estado === 'negado' && (
        <p className="text-texto-suave">As notificações estão bloqueadas. Libere nas configurações do navegador para este site.</p>
      )}
      {estado === 'desligado' && (
        <button type="button" onClick={ativar} className="botao-secundario min-h-10 px-3 text-sm">
          Avisar quando uma conta vencer
        </button>
      )}
      {estado === 'ligado' && !mensagem && (
        <button type="button" onClick={ativar} className="font-semibold text-texto-suave underline">
          Avisos de vencimento ligados neste aparelho · reativar
        </button>
      )}
      {mensagem && (
        <p role="status" className="text-texto-suave">
          {mensagem}
        </p>
      )}
    </div>
  );
}
