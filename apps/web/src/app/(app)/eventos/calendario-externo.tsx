'use client';
import { useState } from 'react';
import { desligarLinkAgendaAcao, linkDaAgendaAcao } from './acoes';

/** "Ver no Google Agenda ou iPhone": link pessoal de assinatura de calendário (.ics), sem valores. */
export function CalendarioExterno() {
  const [url, setUrl] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ erro?: string; ok?: string }>({});

  async function pedir(novo: boolean) {
    setOcupado(true);
    try {
      const r = await linkDaAgendaAcao(novo);
      if (r.erro || !r.caminho) return setMsg({ erro: r.erro ?? 'Não foi possível gerar o link. Tente de novo.' });
      setUrl(`${window.location.origin}${r.caminho}`);
      setAberto(true);
      setMsg(novo ? { ok: 'Novo link gerado. O anterior deixou de valer.' } : {});
    } catch {
      setMsg({ erro: 'Não foi possível gerar o link. Tente de novo.' });
    } finally {
      setOcupado(false);
    }
  }
  async function desligar() {
    setOcupado(true);
    try {
      const r = await desligarLinkAgendaAcao();
      if (r.erro) return setMsg({ erro: r.erro });
      setUrl(null);
      setAberto(false);
      setMsg({ ok: r.ok });
    } catch {
      setMsg({ erro: 'Não foi possível desligar o link. Tente de novo.' });
    } finally {
      setOcupado(false);
    }
  }
  async function copiar() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setMsg({ ok: 'Link copiado.' });
    } catch {
      setMsg({ erro: 'Não foi possível copiar. Selecione o link e copie.' });
    }
  }

  return (
    <section className="painel mb-4" aria-label="Agenda no Google Agenda ou iPhone">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">Veja os shows confirmados no calendário do seu celular, sem valores.</p>
        <button type="button" className="botao-secundario w-full sm:w-auto" disabled={ocupado} onClick={() => (aberto ? setAberto(false) : pedir(false))}>
          {aberto ? 'Esconder' : ocupado ? 'Gerando…' : 'Ver no Google Agenda ou iPhone'}
        </button>
      </div>
      {aberto && url && (
        <div className="mt-3 grid gap-3">
          <input readOnly value={url} className="campo" aria-label="Link do calendário" onFocus={(e) => e.currentTarget.select()} />
          <ul className="list-disc pl-5 text-sm">
            <li>Google Agenda: no computador, em Outras agendas, escolha &quot;Por URL&quot; e cole o link.</li>
            <li>iPhone: em Ajustes, Calendário, Contas, Adicionar conta, Outra, Adicionar calendário assinado, e cole o link.</li>
            <li>Não compartilhe este link: quem tem o link vê seus shows. A atualização leva algumas horas.</li>
          </ul>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" className="botao-principal" onClick={copiar}>
              Copiar link
            </button>
            <button type="button" className="botao-secundario" disabled={ocupado} onClick={() => pedir(true)}>
              Gerar novo link
            </button>
            <button type="button" className="botao-secundario" disabled={ocupado} onClick={desligar}>
              Desligar
            </button>
          </div>
        </div>
      )}
      <p aria-live="polite" className="mt-1 min-h-5 break-all text-sm">
        {msg.erro && <span className="font-semibold text-vermelho">{msg.erro}</span>}
        {msg.ok && !msg.erro && <span className="font-semibold text-verde">{msg.ok}</span>}
      </p>
    </section>
  );
}
