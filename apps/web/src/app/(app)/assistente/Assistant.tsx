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
          <h1 className="text-2xl font-semibold">Assistente</h1>
          <p className="text-sm text-texto-suave mt-1">
            Pergunte em linguagem natural. O assistente só traduz sua pergunta em filtros — nada é executado antes da sua confirmação.
            Não digite dados pessoais (telefone, e-mail, CPF etc.).
          </p>
        </div>
        {isAdmin && (
          <button
            className="rounded-lg border border-borda px-3 py-1.5 text-sm self-start"
            onClick={onCarregarHistorico}
            disabled={pending || mostrarHistorico}
          >
            Ver histórico (12 meses)
          </button>
        )}
      </div>

      {statusLimite && (
        <div className="rounded-lg border border-borda bg-superficie p-3 text-sm flex flex-wrap items-center gap-4">
          <span>Consultas no mês: <strong>{statusLimite.consultasRealizadas}/{statusLimite.limiteMaximo}</strong> ({statusLimite.consultasRestantes} restantes)</span>
          {statusLimite.atingiuLimite && <span className="text-vermelho font-medium">Limite atingido</span>}
        </div>
      )}

      <div className="space-y-2">
        <textarea
          className="w-full rounded-lg border border-borda bg-superficie p-3 min-h-24"
          placeholder="Ex.: clientes do PR sem show há 6 meses que funcionam domingo"
          value={pergunta}
          onChange={(e) => setPergunta(e.target.value)}
          disabled={pending}
        />
        <button
          className="rounded-lg bg-couro px-4 py-2 text-sobre-couro disabled:opacity-50"
          onClick={onInterpretar}
          disabled={pending || pergunta.trim().length < 3}
        >
          {pending ? 'Processando...' : 'Interpretar'}
        </button>
      </div>

      {erro && <div className="rounded-lg border border-vermelho/30 bg-vermelho/5 p-3 text-sm">{erro}</div>}

      {traducao && !resultado && (
        <div className="rounded-xl border border-borda bg-superficie p-4 space-y-3">
          <h2 className="font-semibold">Entendi assim</h2>
          <p className="text-sm"><strong>Módulo:</strong> {traducao.modulo.toUpperCase()}</p>
          <p className="text-sm"><strong>Critérios:</strong> {traducao.filtrosEntendidos}</p>
          {traducao.oQueFicouDeFora && <p className="text-sm text-amber-700"><strong>Ficou de fora:</strong> {traducao.oQueFicouDeFora}</p>}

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
              className="rounded-lg bg-couro px-4 py-2 text-sobre-couro disabled:opacity-50"
              onClick={onConfirmar}
              disabled={pending}
            >
              Confirmar e buscar
            </button>
            <button
              className="rounded-lg border border-borda px-4 py-2"
              onClick={() => { setTraducao(null); setChips([]); }}
              disabled={pending}
            >
              Ajustar pergunta
            </button>

            <div className="flex items-center gap-2 ml-auto">
              <input
                type="text"
                className="rounded-lg border border-borda bg-superficie px-3 py-1.5 text-sm min-w-[180px]"
                placeholder="Nome do filtro salvo"
                value={nomeFiltroSalvo}
                onChange={(e) => setNomeFiltroSalvo(e.target.value)}
                disabled={pending}
              />
              <button
                className="rounded-lg border border-borda px-3 py-1.5 text-sm disabled:opacity-50"
                onClick={onSalvarFiltro}
                disabled={pending || salvandoFiltro || !nomeFiltroSalvo.trim()}
              >
                {salvandoFiltro ? 'Salvando...' : 'Salvar filtro'}
              </button>
            </div>
          </div>
        </div>
      )}

      {resultado && (
        <div className="rounded-xl border border-borda bg-superficie p-4 space-y-3">
          <h2 className="font-semibold">Resultado</h2>
          <p className="text-sm"><strong>Origem:</strong> {resultado.origem}</p>
          <p className="text-sm"><strong>Encontrados:</strong> {Array.isArray(resultado.dados) ? resultado.dados.length : 0}</p>
          <Link className="text-sm underline" href={resultado.linkTela}>Abrir na tela {resultado.modulo}</Link>
          <pre className="text-xs bg-superficie-2 p-2 rounded overflow-auto max-h-96">{JSON.stringify(resultado.dados.slice(0, 50), null, 2)}</pre>
          <button
            className="rounded-lg border border-borda px-4 py-2"
            onClick={() => { setResultado(null); setStatusLimite(null); }}
          >
            Nova busca
          </button>
        </div>
      )}

      {mostrarHistorico && historico !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-preto/50 p-4">
          <div className="rounded-xl bg-superficie w-full max-w-4xl max-h-[80vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between border-b border-borda p-4">
              <h2 className="text-xl font-semibold">Histórico do Assistente (últimos 12 meses)</h2>
              <button className="rounded-lg p-1 hover:bg-superficie-2" onClick={fecharHistorico}>✕</button>
            </div>
            <div className="overflow-auto p-4">
              {historico.length === 0 ? (
                <p className="text-texto-suave text-center py-8">Nenhum registro nos últimos 12 meses.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-texto-suave border-b border-borda">
                      <th className="pb-2 pr-4">Data/Hora</th>
                      <th className="pb-2 pr-4">Usuário</th>
                      <th className="pb-2 pr-4">Módulo</th>
                      <th className="pb-2 pr-4">Pergunta</th>
                      <th className="pb-2 pr-4">Filtros entendidos</th>
                      <th className="pb-2">Tokens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historico.map((r) => (
                      <tr key={r.id} className="border-b border-borda/50">
                        <td className="py-2 pr-4 whitespace-nowrap">{new Date(r.criadoEm).toLocaleString('pt-BR')}</td>
                        <td className="py-2 pr-4">{r.usuarioNome}</td>
                        <td className="py-2 pr-4 uppercase">{r.modulo}</td>
                        <td className="py-2 pr-4 max-w-xs truncate">{r.pergunta}</td>
                        <td className="py-2 pr-4 max-w-md truncate">{r.filtrosEntendidos}</td>
                        <td className="py-2 text-right">{r.tokensUsados}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}