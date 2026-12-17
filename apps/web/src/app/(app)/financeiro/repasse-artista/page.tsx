import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { listarArtistasParaRepasse, listarRepassesArtista, listarContas, listarCaixas, tiposDoEscopo, formatarReais, hojeEmSaoPaulo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { artistaAtual, escopoAtual } from '@/lib/escopo';
import { exigirModulo } from '@/lib/sessao';
import { registrarRepasseArtistaAcao } from './acoes';

export const metadata: Metadata = { title: 'Repasses de artista' };

function etiquetaStatus(status: string | null) {
  if (!status) return { texto: 'Não registrado', classe: 'bg-superficie-2 text-texto-suave' };
  if (status === 'pago') return { texto: 'Pago', classe: 'bg-verde-suave text-verde' };
  if (status === 'cancelado') return { texto: 'Cancelado', classe: 'bg-superficie-2 text-texto-suave' };
  return { texto: 'Previsto', classe: 'bg-azul-suave text-azul' };
}

export default async function PaginaRepasseArtista() {
  const acesso = await exigirModulo('financeiro');
  const escopo = await escopoAtual();
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const hoje = hojeEmSaoPaulo();
  const artista = await artistaAtual();

  const [artistas, repasses, caixas, contas] = await Promise.all([
    listarArtistasParaRepasse(db(), acesso),
    listarRepassesArtista(db(), acesso, artista || null),
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
  ]);

  const caixasDoEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const contasDoEscopo = contas.filter((c) => caixasDoEscopo.has(c.caixaId));
  const totalPrevisto = repasses.filter((r) => r.status === 'previsto').reduce((s, r) => s + r.valorCentavos, 0);
  const totalPago = repasses.filter((r) => r.status === 'pago').reduce((s, r) => s + r.valorCentavos, 0);

  return (
    <>
      <CabecalhoPagina
        titulo={`Repasses de artista · ${escopo.toUpperCase()}`}
        ajuda="Repasse da agência para cada artista (divisão de lucros / percentual do contrato). O valor é registrado manualmente e vira um lançamento de despesa na categoria Repasse a Artista (PJ), auditável."
      />
      {artista && (
        <p className="ajuda mb-4">
          Mostrando só os repasses de <strong>{artistas.find((a) => a.id === artista)?.nomeArtistico ?? artistas.find((a) => a.id === artista)?.nomeCompleto ?? 'um artista'}</strong> (artista ativo no
          cabeçalho). Escolha &quot;Todos&quot; no seletor para ver tudo.
        </p>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="painel">
          <p className="text-xs text-texto-suave">Artistas cadastrados</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{artistas.length}</p>
        </div>
        <div className="painel">
          <p className="text-xs text-texto-suave">Previsto</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{formatarReais(totalPrevisto)}</p>
        </div>
        <div className="painel">
          <p className="text-xs text-texto-suave">Total pago</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{formatarReais(totalPago)}</p>
        </div>
      </div>

      {artistas.length === 0 ? (
        <div className="painel max-w-prose">
          <p className="font-semibold">Nenhum artista cadastrado.</p>
          <p className="mt-1 text-texto-suave">
            Cadastre uma pessoa com tipo <strong>Artista</strong> em{' '}
            <Link className="link" href="/pessoas/nova">Pessoas → Nova pessoa</Link> (seção “Dados de artista / agência”), com regime, documento e percentual da agência.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {artistas.map((a) => {
            const doArtista = repasses.filter((r) => r.artistaId === a.id);
            const previstos = doArtista.filter((r) => r.status === 'previsto').reduce((s, r) => s + r.valorCentavos, 0);
            const pagos = doArtista.filter((r) => r.status === 'pago').reduce((s, r) => s + r.valorCentavos, 0);
            const pct = a.percentualAgenciaBp != null ? `${(a.percentualAgenciaBp / 100).toFixed(1).replace('.', ',')}%` : 'Percentual não definido';

            return (
              <section key={a.id} className="painel">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {a.nomeArtistico || a.nomeCompleto}
                      {a.nomeArtistico ? <span className="text-texto-suave font-normal"> ({a.nomeCompleto})</span> : null}
                    </h2>
                    <p className="text-sm text-texto-suave">
                      {pct}
                      {a.pix ? <> · Pix: <span className="font-mono text-texto">{a.pix}</span></> : ' · Pix não cadastrado'}
                    </p>
                  </div>
                  <span className="inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-azul-suave text-azul">
                    {doArtista.length} {doArtista.length === 1 ? 'repasse' : 'repasses'}
                  </span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-borda bg-superficie-2/50 p-3">
                    <p className="text-xs text-texto-suave">Previsto</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{formatarReais(previstos)}</p>
                  </div>
                  <div className="rounded-xl border border-borda bg-superficie-2/50 p-3">
                    <p className="text-xs text-texto-suave">Pago</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{formatarReais(pagos)}</p>
                  </div>
                </div>

                {podeEditar && escopo === 'pj' && (
                  <details className="mt-4">
                    <summary className="cursor-pointer text-sm font-medium text-acento">Registrar repasse para {a.nomeArtistico || a.nomeCompleto.split(' ')[0]}</summary>
                    <div className="mt-3">
                      <Formulario acao={registrarRepasseArtistaAcao} rotulo="Registrar repasse" rotuloEnviando="Registrando..." classeBotao="text-sm">
                        <input type="hidden" name="artistaId" value={a.id} />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="bloco-campo">
                            <span className="etiqueta-campo">Valor (R$)</span>
                            <input className="campo" name="valor" inputMode="decimal" placeholder="0,00" required />
                          </label>
                          <label className="bloco-campo">
                            <span className="etiqueta-campo">Conta de saída (opcional)</span>
                            <select className="campo" name="contaId" defaultValue="">
                              <option value="">Sem conta</option>
                              {contasDoEscopo.map((c) => <option key={c.id} value={c.id}>{c.apelido}</option>)}
                            </select>
                          </label>
                          <label className="bloco-campo">
                            <span className="etiqueta-campo">Competência (AAAA-MM-DD)</span>
                            <input className="campo" type="text" placeholder="2026-12-01" name="competencia" />
                          </label>
                          <label className="bloco-campo">
                            <span className="etiqueta-campo">Vencimento</span>
                            <input className="campo" type="date" name="vencimento" defaultValue={hoje} required />
                          </label>
                        </div>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Descrição</span>
                          <input className="campo" name="descricao" defaultValue="Repasse da agência" />
                        </label>
                      </Formulario>
                    </div>
                  </details>
                )}

                {doArtista.length > 0 && (
                  <div className="mt-4 rounded-xl border border-borda p-3">
                    <p className="text-sm font-medium">Histórico</p>
                    <ul className="mt-2 space-y-1 text-sm text-texto-suave">
                      {doArtista.map((r) => {
                        const st = etiquetaStatus(r.status);
                        return (
                          <li key={r.id} className="flex flex-wrap justify-between gap-2">
                            <span>
                              {r.vencimento.split('-').reverse().join('/')} — {r.descricao}
                              {r.dataPagamento ? ` · pago em ${r.dataPagamento.split('-').reverse().join('/')}` : ''}
                            </span>
                            <span className="flex items-center gap-2">
                              <span className="tabular-nums">{formatarReais(r.valorCentavos)}</span>
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${st.classe}`}>{st.texto}</span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
