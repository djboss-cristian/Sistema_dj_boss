'use client';

import { useState, useTransition, useEffect } from 'react';
import Link from 'next/link';
import type { Acesso } from '@djboss/core';
import type { TraducaoAssistente } from '@djboss/assistente';
import { interpretarPergunta, confirmarBusca, obterHistorico, obterStatusLimite } from './acoes';
import type { RegistroAssistente } from '@djboss/assistente';

type StatusLimite = { mes: string; consultasRealizadas: number; limiteMaximo: number; consultasRestantes: number; atingiuLimite: boolean } | null;

interface FiltroChip {
  chave: string;
  valor: string;
  label: string;
  removivel: boolean;
}

export function Assistant({ acesso }: { acesso: Acesso }) {
  const hoje = new Date().toISOString().slice(0, 10);
  const [pergunta, setPergunta] = useState('');
  const [traducao, setTraducao] = useState<TraducaoAssistente | null>(null);
  const [chips, setChips] = useState<FiltroChip[]>([]);
  const [resultado, setResultado] = useState<any>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [statusLimite, setStatusLimite] = useState<StatusLimite>(null);
  const [historico, setHistorico] = useState<RegistroAssistente[] | null>(null);
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [pending, startTransition] = useTransition();
  const [salvandoFiltro, setSalvandoFiltro] = useState(false);
  const [nomeFiltroSalvo, setNomeFiltroSalvo] = useState('');

  const isAdmin = acesso.papel === 'dono';
  const temChave = true; // server valida; UI mostra erro se desligado

  // Carrega status do limite ao montar
  useEffect(() => {
    startTransition(async () => {
      const s = await obterStatusLimite(hoje);
      setStatusLimite(s);
    });
  }, [hoje]);

  function filtrosParaChips(filtros: Record<string, unknown>): FiltroChip[] {
    const mapLabel: Record<string, string> = {
      etiqueta: 'Etiqueta',
      estagio: 'Estágio',
      de: 'Data inicial',
      ate: 'Data final',
      status: 'Status',
      cidade: 'Cidade',
      pessoaId: 'Pessoa',
      mes: 'Mês',
      escopo: 'Escopo (PJ/PF)',
      caixaId: 'Caixa',
      tipo: 'Tipo lançamento',
      busca: 'Busca',
    };
    return Object.entries(filtros).map(([k, v]) => ({
      chave: k,
      valor: String(v),
      label: mapLabel[k] || k,
      removivel: true,
    }));
  }

  function onInterpretar() {
    setErro(null); setResultado(null); setTraducao(null); setChips([]);
    startTransition(async () => {
      const r = await interpretarPergunta(pergunta, hoje);
      if (r.statusLimite !== undefined) setStatusLimite(r.statusLimite);
      if (!r.ok) { setErro(r.erro); return; }
      setTraducao(r.traducao);
      setChips(filtrosParaChips(r.traducao.filtros));
      setStatusLimite(r.statusLimite);
    });
  }

  function onRemoverChip(chave: string) {
    if (!traducao) return;
    const novosFiltros = { ...traducao.filtros };
    delete novosFiltros[chave];
    const novaTraducao = { ...traducao, filtros: novosFiltros };
    setTraducao(novaTraducao);
    setChips(filtrosParaChips(novosFiltros));
  }

  function onConfirmar() {
    if (!traducao) return;
    setErro(null);
    startTransition(async () => {
      const r = await confirmarBusca(pergunta, traducao, hoje);
      if (r.statusLimite !== undefined) setStatusLimite(r.statusLimite);
      if (!r.ok) { setErro(r.erro); return; }
      setResultado(r.resultado);
      setStatusLimite(r.statusLimite);
      setChips([]);
      setTraducao(null);
      setPergunta('');
    });
  }

  async function onSalvarFiltro() {
    if (!traducao || !nomeFiltroSalvo.trim()) return;
    setSalvandoFiltro(true);
    try {
      // Usa a API de filtros salvos existente
      const resp = await fetch('/api/filtros/salvar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: nomeFiltroSalvo.trim(),
          modulo: traducao.modulo,
          filtros: traducao.filtros,
        }),
      });
      if (!resp.ok) throw new Error('Erro ao salvar filtro');
      setNomeFiltroSalvo('');
      alert('Filtro salvo com sucesso!');
    } catch (e) {
      alert('Erro ao salvar filtro: ' + (e instanceof Error ? e.message : 'desconhecido'));
    } finally {
      setSalvandoFiltro(false);
    }
  }

  async function onCarregarHistorico() {
    if (!isAdmin) return;
    setMostrarHistorico(true);
    try {
      const h = await obterHistorico({ limite: 200 });
      setHistorico(h);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar histórico');
    }
  }

  function fecharHistorico() {
    setMostrarHistorico(false);
    setHistorico(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.08em] text-acento">Busca com confirmação</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Assistente</h1>
          <p className="mt-2 max-w-2xl text-texto-suave">
            Pergunte em linguagem natural. O assistente só traduz sua pergunta em filtros — nada é executado antes da sua confirmação.
            Não digite dados pessoais (telefone, e-mail, CPF etc.).
          </p>
        </div>
        {isAdmin && (
          <button
            className="botao-secundario min-h-10 px-3 text-sm"
            onClick={onCarregarHistorico}
            disabled={pending || mostrarHistorico}
          >
            Ver histórico (12 meses)
          </button>
        )}
      </div>

      {statusLimite && (
        <div className="painel flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-acento" aria-hidden />
            Consultas no mês: <strong className="tabular-nums">{statusLimite.consultasRealizadas}/{statusLimite.limiteMaximo}</strong>
          </span>
          <span className="text-texto-suave">{statusLimite.consultasRestantes} restantes</span>
          {statusLimite.atingiuLimite && <span className="font-semibold text-vermelho">Limite atingido</span>}
        </div>
      )}

      <div className="painel grid gap-3">
        <label className="block">
          <span className="rotulo">Sua pergunta</span>
          <textarea
            className="campo min-h-28 resize-y py-3"
            placeholder="Ex.: clientes do PR sem show há 6 meses que funcionam domingo"
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value)}
            disabled={pending}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="botao-principal"
            onClick={onInterpretar}
            disabled={pending || pergunta.trim().length < 3}
          >
            {pending ? 'Interpretando…' : 'Interpretar pergunta'}
          </button>
          <p className="ajuda">Você confirma os critérios antes de qualquer busca.</p>
        </div>
      </div>

      {erro && <div role="alert" className="alerta alerta-vermelho text-sm"><p className="font-semibold text-vermelho">Não deu para continuar</p><p className="mt-1 text-texto-suave">{erro}</p></div>}

      {traducao && !resultado && (
        <div className="painel grid gap-3">
          <h2 className="font-semibold">Entendi assim</h2>
          <p className="text-sm"><strong>Módulo:</strong> {traducao.modulo.toUpperCase()}</p>
          <p className="text-sm"><strong>Critérios:</strong> {traducao.filtrosEntendidos}</p>
          {traducao.oQueFicouDeFora && <p className="text-sm text-amarelo"><strong>Ficou de fora:</strong> {traducao.oQueFicouDeFora}</p>}

          {chips.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Critérios (clique para remover):</p>
              <div className="flex flex-wrap gap-2">
                {chips.map((c) => (
                  <button
                    key={c.chave}
                    className="rounded-full border border-borda bg-superficie-2 px-3 py-1 text-sm hover:bg-vermelho/10 hover:border-vermelho/30 transition"
                    onClick={() => onRemoverChip(c.chave)}
                  >
                    {c.label}: {c.valor}
                  </button>
                ))}
              </div>
            </div>
          )}

          <pre className="text-xs bg-superficie-2 p-2 rounded overflow-auto">{JSON.stringify(traducao.filtros, null, 2)}</pre>

          <div className="flex flex-wrap gap-2 items-center">
            <button
              className="botao-principal"
              onClick={onConfirmar}
              disabled={pending}
            >
              {pending ? 'Buscando…' : 'Confirmar e buscar'}
            </button>
            <button
              className="botao-secundario"
              onClick={() => { setTraducao(null); setChips([]); }}
              disabled={pending}
            >
              Ajustar pergunta
            </button>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="nome-filtro-assistente">Nome do filtro salvo</label>
              <input
                id="nome-filtro-assistente"
                type="text"
                className="campo min-h-10 w-full min-w-[180px] text-sm sm:w-auto"
                placeholder="Nome do filtro salvo"
                value={nomeFiltroSalvo}
                onChange={(e) => setNomeFiltroSalvo(e.target.value)}
                disabled={pending}
              />
              <button
                className="botao-secundario min-h-10 px-3 text-sm"
                onClick={onSalvarFiltro}
                disabled={pending || salvandoFiltro || !nomeFiltroSalvo.trim()}
              >
                {salvandoFiltro ? 'Salvando…' : 'Salvar filtro'}
              </button>
            </div>
          </div>
        </div>
      )}

      {resultado && (
        <div className="painel grid gap-3">
          <h2 className="text-xl font-semibold">Resultado</h2>
          <p className="text-sm"><strong>Origem:</strong> {resultado.origem}</p>
          <p className="text-sm"><strong>Encontrados:</strong> {Array.isArray(resultado.dados) ? resultado.dados.length : 0}</p>
          <Link className="text-sm font-semibold text-acento underline underline-offset-2" href={resultado.linkTela}>Abrir na tela {resultado.modulo}</Link>
          <details className="rounded-xl border border-borda bg-superficie-2/60 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-texto">Ver dados retornados</summary>
            <pre className="mt-3 max-h-96 overflow-auto rounded-xl bg-superficie p-3 text-xs">{JSON.stringify(resultado.dados.slice(0, 50), null, 2)}</pre>
          </details>
          <div>
            <button
              className="botao-secundario"
              onClick={() => { setResultado(null); setStatusLimite(null); }}
            >
              Nova busca
            </button>
          </div>
        </div>
      )}

      {mostrarHistorico && historico !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-texto/20 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Histórico do Assistente" onKeyDown={(e) => { if (e.key === 'Escape') fecharHistorico(); }} onMouseDown={(e) => { if (e.target === e.currentTarget) fecharHistorico(); }}>
          <div className="flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-camada border border-borda bg-superficie shadow-flutuante animar-entrada">
            <div className="flex items-center justify-between gap-3 border-b border-borda px-4 py-4 sm:px-5">
              <div>
                <h2 className="text-xl font-semibold">Histórico do assistente</h2>
                <p className="text-sm text-texto-suave">Últimos 12 meses, visível só para administrador.</p>
              </div>
              <button autoFocus className="botao-secundario min-h-10 min-w-10 px-0" onClick={fecharHistorico} aria-label="Fechar histórico">✕</button>
            </div>
            <div className="overflow-auto p-4 sm:p-5">
              {historico.length === 0 ? (
                <p className="estado-vazio text-texto-suave">Nenhum registro nos últimos 12 meses.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[44rem] text-sm">
                    <thead>
                      <tr className="border-b border-borda text-left text-texto-suave">
                        <th className="pb-3 pr-4 font-semibold">Data/Hora</th>
                        <th className="pb-3 pr-4 font-semibold">Usuário</th>
                        <th className="pb-3 pr-4 font-semibold">Módulo</th>
                        <th className="pb-3 pr-4 font-semibold">Pergunta</th>
                        <th className="pb-3 pr-4 font-semibold">Filtros entendidos</th>
                        <th className="pb-3 text-right font-semibold">Tokens</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historico.map((r) => (
                        <tr key={r.id} className="border-b border-borda/60 align-top">
                          <td className="py-3 pr-4 whitespace-nowrap">{new Date(r.criadoEm).toLocaleString('pt-BR')}</td>
                          <td className="py-3 pr-4">{r.usuarioNome}</td>
                          <td className="py-3 pr-4 uppercase">{r.modulo}</td>
                          <td className="max-w-xs py-3 pr-4 text-texto">{r.pergunta}</td>
                          <td className="max-w-md py-3 pr-4 text-texto-suave">{r.filtrosEntendidos}</td>
                          <td className="py-3 text-right tabular-nums">{r.tokensUsados}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}