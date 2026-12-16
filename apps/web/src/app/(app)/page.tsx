import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { aparelhosRecentes, contarNegacoesRecentes, dataHora, ehAdministrador } from '@djboss/core';
import { resumoSemanal, type ResumoSemanal } from '@djboss/relatorios';
import { alertasDoCrm, lembretesDoCrm } from '@djboss/crm';
import { alertasDeRepasse, podeVerAgenda, resumoDeEventos } from '@djboss/eventos';
import {
  avisosDeConsentimento,
  formatarReais,
  hojeEmSaoPaulo,
  itensDeConfiguracao,
  lerPreferencia,
  listarMetas,
  nomeDoEscopo,
  resumoDoPainel,
  saldosPorCaixa,
  type Escopo,
  type ItemAPagar,
  type ResumoPainel,
} from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { BotaoSaldos } from '@/components/saldos';
import { db } from '@/lib/db';
import { diaMes } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { tem } from '@djboss/core';
import { LinhaShow } from './eventos/componentes';
import { PREF_QUADRO_METAS } from './financeiro/abas';
import { QuadroConquistas } from './financeiro/metas/quadro';
import { CartaoResumo } from '@/components/dashboard/CartaoResumo';
import { AbrirNoCaixa } from '@/components/dashboard/AbrirNoCaixa';
import { PainelDoCaixa } from '@/components/dashboard/PainelDoCaixa';
import { Lista } from '@/components/dashboard/Lista';
import type { ReactNode } from 'react';
import { normalizarWidgetsPainel, PREF_PAINEL_WIDGETS, type WidgetPainelId } from './painel-widgets';
import { PersonalizarPainel } from './personalizar-painel';

export const metadata: Metadata = { title: 'Painel do dia' };

export default async function PainelDoDia() {
  const acesso = await obterAcesso();
  const aparelhoAtual = (await cookies()).get('djb_aparelho')?.value ?? '';
  const novos = await aparelhosRecentes(db(), acesso.usuarioId, aparelhoAtual);
  const primeiroNome = acesso.nome.split(' ')[0];
  const verFinanceiro = tem(acesso, 'financeiro', 'ver');
  const hoje = hojeEmSaoPaulo();
  const revisarAcessos = ehAdministrador(acesso) && Number(hoje.slice(8, 10)) <= 7;
  const [caixas, quadro, shows, alertasRepasse, crm, lembretes, consentimentos, resumo, itensConfig, widgetsSalvos] = await Promise.all([
    verFinanceiro
      ? Promise.all(
          (['pj', 'pf'] as const).map(async (escopo) => {
            const [resumo, saldos] = await Promise.all([resumoDoPainel(db(), acesso, hoje, escopo), saldosPorCaixa(db(), acesso, escopo)]);
            return { escopo, resumo, saldoCentavos: saldos.reduce((s, c) => s + c.saldoCentavos, 0) };
          }),
        )
      : null,
    verFinanceiro
      ? lerPreferencia(db(), acesso.usuarioId, PREF_QUADRO_METAS, false).then((ligado) =>
          ligado ? listarMetas(db(), acesso, { concluidas: true }) : null,
        )
      : null,
    podeVerAgenda(acesso) ? resumoDeEventos(db(), acesso, hoje) : null,
    alertasDeRepasse(db(), acesso, hoje),
    tem(acesso, 'crm', 'ver') ? alertasDoCrm(db(), acesso, { hoje }) : null,
    lembretesDoCrm(db(), acesso, hoje),
    avisosDeConsentimento(db(), acesso, hoje),
    resumoSemanal(db(), acesso, hoje),
    // Itens a configurar (só admin)
    ehAdministrador(acesso) ? itensDeConfiguracao(db(), acesso) : Promise.resolve([]),
    lerPreferencia<unknown>(db(), acesso.usuarioId, PREF_PAINEL_WIDGETS, []),
  ]);
  const negacoes = ehAdministrador(acesso) ? await contarNegacoesRecentes(db(), acesso, { dias: 7 }).catch(() => null) : null;
  const segunda = new Date(`${hoje}T12:00:00Z`).getUTCDay() === 1;
  const widgets = normalizarWidgetsPainel(widgetsSalvos);
  const temResumo = Boolean(resumo.resultados || resumo.contas || resumo.shows || resumo.alertas.length > 0);
  const disponiveis: WidgetPainelId[] = [
    ...(temResumo ? (['resumo_semana'] as const) : []),
    ...(caixas ? (['financeiro'] as const) : []),
    ...(quadro ? (['metas'] as const) : []),
    ...(shows ? (['proximos_shows', 'reservas'] as const) : []),
    ...(crm && (crm.holds.length > 0 || crm.parados.length > 0) ? (['crm_alertas'] as const) : []),
    ...(lembretes.posVenda.length > 0 || lembretes.parcerias.length > 0 ? (['pos_venda'] as const) : []),
    ...(tem(acesso, 'assistente', 'ver') ? (['assistente_cta'] as const) : []),
    ...(ehAdministrador(acesso) && itensConfig.length > 0 ? (['config_pendencias'] as const) : []),
    ...(negacoes && negacoes.total > 0 ? (['seguranca'] as const) : []),
  ];
  const visiveis = widgets.filter((w) => disponiveis.includes(w.id) && !w.oculto).map((w) => w.id);
  const mostrar = (id: WidgetPainelId) => visiveis.includes(id);

  return (
    <>
      <CabecalhoPagina
        titulo={`Olá, ${primeiroNome}`}
        ajuda="O que precisa de atenção hoje: contas, shows dos próximos 7 dias, reservas com prazo, recebimentos, holds e negociações paradas."
        acao={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <PersonalizarPainel valor={widgets} disponiveis={disponiveis} />
            {tem(acesso, 'financeiro', 'editar') && (
              <Link href="/financeiro/novo" className="botao-principal w-full sm:w-auto">
                Novo lançamento
              </Link>
            )}
          </div>
        }
      />

      {novos.length > 0 && (
        <div role="alert" className="alerta alerta-amarelo mb-6 animar-entrada">
          <p className="font-semibold">Sua conta foi acessada de um aparelho novo</p>
          <ul className="mt-1 text-sm text-texto-suave">
            {novos.map((a) => (
              <li key={a.primeiroAcesso.toISOString()}>
                {a.descricao}, em {dataHora(a.primeiroAcesso)}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm">Se não foi você, troque a senha e avise o administrador.</p>
        </div>
      )}

      {revisarAcessos && (
        <Link href="/usuarios" className="alerta alerta-amarelo mb-6 block animar-entrada">
          <span className="block font-semibold">Revisão mensal de acessos</span>
          <span className="block text-sm text-texto-suave">
            Confira quem está ativo e as permissões de cada pessoa. Desligue quem não trabalha mais com você. Toque para abrir Usuários.
          </span>
        </Link>
      )}

      {(() => {
        const blocos: Partial<Record<WidgetPainelId, ReactNode>> = {
          resumo_semana: temResumo ? <CartaoResumo key="resumo_semana" r={resumo} aberto={segunda} /> : null,
          financeiro: caixas ? (
            <section key="financeiro" className="mb-6 grid gap-4">
              {consentimentos.length > 0 && (
                <div role="status" className="grid gap-2">
                  {consentimentos.map((c) => (
                    <AbrirNoCaixa
                      key={c.conexaoId}
                      escopo={c.escopo}
                      destino="/financeiro/bancos"
                      className={`alerta ${c.situacao === 'vencido' ? 'alerta-vermelho' : 'alerta-amarelo'}`}
                    >
                      <span className={`block font-semibold ${c.situacao === 'vencido' ? 'text-vermelho' : ''}`}>
                        {c.situacao === 'vencido'
                          ? `Banco ${c.nome}: autorização vencida`
                          : `Banco ${c.nome}: autorização vence ${c.dias === 0 ? 'hoje' : `em ${c.dias} dia${c.dias === 1 ? '' : 's'}`}`}
                      </span>
                      <span className="block text-sm text-texto-suave">
                        {c.situacao === 'vencido'
                          ? 'A busca de movimentos está pausada. Os já importados continuam guardados. Toque para renovar.'
                          : `Válida até ${diaMes(c.expiraEm)}. Toque para renovar em Bancos.`}
                      </span>
                    </AbrirNoCaixa>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-texto-suave">Empresa e pessoal ficam separados: cada lado mostra só o próprio caixa.</p>
                <BotaoSaldos />
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                {caixas.map((c) => (
                  <PainelDoCaixa key={c.escopo} {...c} hoje={hoje} />
                ))}
              </div>
            </section>
          ) : null,
          metas: quadro ? (
            <div key="metas" className="mb-6">
              <QuadroConquistas metas={quadro} />
            </div>
          ) : null,
          proximos_shows: shows ? (
            <section key="proximos_shows" className="painel mb-4" aria-label="Próximos shows">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold">Próximos 7 dias</h2>
                <Link href="/eventos" className="text-sm font-semibold text-texto-suave underline-offset-2 hover:text-texto hover:underline">
                  Agenda ›
                </Link>
              </div>
              {shows.proximos.length === 0 ? (
                <p className="mt-3 text-texto-suave">Nenhum show nos próximos 7 dias.</p>
              ) : (
                <ul className="mt-3 grid gap-2">
                  {shows.proximos.map((e) => (
                    <li key={e.id}>
                      <LinhaShow e={e} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null,
          reservas: shows ? (
            <div key="reservas" className="mb-4 grid content-start gap-4 lg:grid-cols-2">
              {alertasRepasse.length > 0 && (
                <Link href="/financeiro/recebimentos" className="alerta alerta-vermelho block">
                  <p className="font-semibold text-vermelho">Recebimento de quarta sem correspondência</p>
                  <ul className="mt-1 text-sm text-texto-suave">
                    {alertasRepasse.map((a) => (
                      <li key={a.tipo + a.quarta}>
                        {a.tipo === 'sem_repasse'
                          ? `Quarta ${diaMes(a.quarta)}: ${formatarReais(a.esperadoCentavos)} esperados, sem recebimento registrado.`
                          : `Quarta ${diaMes(a.quarta)}: diferença de ${formatarReais(Math.abs(a.diferencaCentavos))} ${a.diferencaCentavos > 0 ? 'a mais' : 'a menos'}.`}
                      </li>
                    ))}
                  </ul>
                </Link>
              )}
              <section className={`painel ${alertasRepasse.length > 0 ? '' : 'lg:col-span-2'}`} aria-label="Reservas com prazo">
                <h2 className="text-xl font-semibold">Reservas com prazo</h2>
                {shows.reservasVencendo.length === 0 ? (
                  <p className="mt-3 text-texto-suave">Nenhuma reserva com prazo vencido ou vencendo nos próximos 3 dias.</p>
                ) : (
                  <ul className="mt-3 grid gap-2">
                    {shows.reservasVencendo.map((e) => (
                      <li key={e.id}>
                        <LinhaShow e={e} />
                        {e.prazoReserva! < hoje && <p className="mt-1 text-sm font-semibold text-vermelho">Prazo vencido em {diaMes(e.prazoReserva!)}: confirme ou cancele.</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : null,
          crm_alertas: crm && (crm.holds.length > 0 || crm.parados.length > 0) ? (
            <div key="crm_alertas" className="mb-4 grid gap-4 lg:grid-cols-2">
              {crm.holds.length > 0 && (
                <section className="painel" aria-label="Datas seguradas vencendo">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="text-xl font-semibold">Holds vencendo</h2>
                    <Link href="/crm/funil" className="text-sm font-semibold text-texto-suave underline-offset-2 hover:text-texto hover:underline">
                      Funil ›
                    </Link>
                  </div>
                  <ul className="mt-2 divide-y divide-borda">
                    {crm.holds.map((h) => (
                      <li key={h.id}>
                        <Link href={`/crm/negociacao/${h.negociacaoId}`} className="block py-2.5 transition-colors hover:text-acento">
                          <span className="font-semibold">{h.titulo}</span> <span className="text-texto-suave">· {h.clienteNome}</span>
                          <span className={`block text-sm ${h.vencido ? 'font-semibold text-vermelho' : 'text-texto-suave'}`}>
                            Show {diaMes(h.data)} ·{' '}
                            {h.vencido ? `hold venceu em ${diaMes(h.validade)}: confirme ou libere` : h.validade === hoje ? 'hold vence hoje' : `hold vale até ${diaMes(h.validade)}`}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {crm.parados.length > 0 && (
                <section className="painel" aria-label="Negociações paradas">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="text-xl font-semibold">Negociações paradas</h2>
                    <Link href="/crm/funil" className="text-sm font-semibold text-texto-suave underline-offset-2 hover:text-texto hover:underline">
                      Funil ›
                    </Link>
                  </div>
                  <ul className="mt-2 divide-y divide-borda">
                    {crm.parados.map((n) => (
                      <li key={n.id}>
                        <Link href={`/crm/negociacao/${n.id}`} className="flex items-baseline justify-between gap-3 py-2.5 transition-colors hover:text-acento">
                          <span className="min-w-0">
                            <span className="font-semibold">{n.titulo}</span> <span className="text-texto-suave">· {n.clienteNome}</span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold text-amarelo">{n.dias} dias</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : null,
          pos_venda: lembretes.posVenda.length > 0 || lembretes.parcerias.length > 0 ? (
            <section key="pos_venda" className="painel mb-4" aria-label="Pós-venda e parcerias">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold">Pós-venda e parcerias</h2>
                <Link href="/crm/reativacao" className="text-sm font-semibold text-texto-suave underline-offset-2 hover:text-texto hover:underline">
                  Reativação ›
                </Link>
              </div>
              <ul className="mt-2 divide-y divide-borda">
                {lembretes.posVenda.map((p) => (
                  <li key={p.eventoId}>
                    <Link href={`/eventos/${p.eventoId}#t-posvenda`} className="block py-2.5 transition-colors hover:text-acento">
                      <span className="font-semibold">Pós-venda: {p.clienteNome}</span>
                      <span className="block text-sm text-texto-suave">
                        {p.nome} · show em {diaMes(p.data)}
                      </span>
                    </Link>
                  </li>
                ))}
                {lembretes.parcerias.map((p) => (
                  <li key={p.clienteId}>
                    <Link href={`/crm/${p.clienteId}`} className="block py-2.5 transition-colors hover:text-acento">
                      <span className="font-semibold">Parceria: {p.nome}</span>
                      <span className="block text-sm text-texto-suave">
                        {p.situacao.datasNoAno} de 3 datas em {p.situacao.ano}
                        {p.situacao.janela ? ` · próxima entre ${diaMes(p.situacao.janela.de)} e ${diaMes(p.situacao.janela.ate)}` : ' · marcar a primeira data'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
          assistente_cta: tem(acesso, 'assistente', 'ver') ? (
            <Link key="assistente_cta" href="/assistente" className="alerta alerta-acento mb-4 block">
              <span className="block font-semibold">Assistente com IA</span>
              <span className="block text-sm text-texto-suave">
                Pergunte em linguagem natural: "clientes do PR sem show há 6 meses", "despesas PJ previstas dezembro", "shows verde em Curitiba"
              </span>
            </Link>
          ) : null,
          seguranca: negacoes && negacoes.total > 0 ? (
            <section key="seguranca" className="painel mb-4" aria-label="Segurança">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold">Segurança</h2>
                <Link href="/usuarios/atividade" className="text-sm font-semibold text-texto-suave underline-offset-2 hover:text-texto hover:underline">
                  Atividade ›
                </Link>
              </div>
              <p className="mt-2 font-semibold text-vermelho">
                {negacoes!.total} {negacoes!.total === 1 ? 'tentativa de acesso negada' : 'tentativas de acesso negada'} nos últimos 7 dias
              </p>
              <ul className="mt-1 flex flex-wrap gap-2 text-sm text-texto-suave">
                {negacoes!.porMotivo.map((m) => (
                  <li key={m.motivo} className="chip bg-superficie-2">
                    {m.motivo.replaceAll('_', ' ')}: {m.quantidade}
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
          config_pendencias: ehAdministrador(acesso) && itensConfig.length > 0 ? (
            <details key="config_pendencias" className="painel mb-4 border-amarelo/35">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <span className="text-lg font-semibold">Itens a configurar</span>
                <span className="chip bg-amarelo/10 text-amarelo">{itensConfig.filter(i => i.status === 'a_preencher').length} pendentes</span>
              </summary>
              <p className="ajuda mb-4 mt-2">
                Preencha estes itens para o sistema funcionar completo. Cada link leva direto ao campo.
              </p>
              <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                {itensConfig.filter(i => i.status === 'a_preencher').map((item) => (
                  <Link
                    key={item.chave}
                    href={`/configuracao?secao=${item.secao}`}
                    className="painel painel-interativo p-3"
                  >
                    <p className="text-sm font-semibold">{item.rotulo}</p>
                    <p className="mt-1 text-xs text-texto-suave">{item.definicao.ajuda || 'Sem descrição'}</p>
                    {item.definicao.tipo === 'valor_mensal' && item.definicao.referencia && (
                      <p className="mt-1 text-xs text-texto-suave">Referência: {item.definicao.referencia}</p>
                    )}
                  </Link>
                ))}
              </div>
            </details>
          ) : null,
        };

        const ordem = visiveis.length > 0 ? visiveis : disponiveis.filter((id) => blocos[id]);
        const conteudo = ordem.map((id) => blocos[id]).filter(Boolean);
        return conteudo.length > 0 ? conteudo : (
          <div className="estado-vazio">
            <p className="text-lg font-semibold">Seu painel está vazio</p>
            <p className="mt-1 text-texto-suave">Use “Personalizar painel” para mostrar os blocos que fazem sentido para você.</p>
          </div>
        );
      })()}
    </>
  );
}
