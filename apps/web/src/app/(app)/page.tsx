import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { aparelhosRecentes, dataHora, tem } from '@djboss/core';
import { alertasDoCrm } from '@djboss/crm';
import { alertasDeRepasse, podeVerAgenda, resumoDeEventos } from '@djboss/eventos';
import { formatarReais, hojeEmSaoPaulo, resumoDoPainel, type ItemAPagar } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { diaMes } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { LinhaShow } from './eventos/componentes';
import { Valor } from './financeiro/componentes';

export const metadata: Metadata = { title: 'Painel do dia' };

export default async function PainelDoDia() {
  const acesso = await obterAcesso();
  const aparelhoAtual = (await cookies()).get('djb_aparelho')?.value ?? '';
  const novos = await aparelhosRecentes(db(), acesso.usuarioId, aparelhoAtual);
  const primeiroNome = acesso.nome.split(' ')[0];
  const verFinanceiro = tem(acesso, 'financeiro', 'ver');
  const hoje = hojeEmSaoPaulo();
  const [resumo, shows, alertasRepasse, crm] = await Promise.all([
    verFinanceiro ? resumoDoPainel(db(), acesso, hoje) : null,
    podeVerAgenda(acesso) ? resumoDeEventos(db(), acesso, hoje) : null,
    alertasDeRepasse(db(), acesso, hoje),
    tem(acesso, 'crm', 'ver') ? alertasDoCrm(db(), acesso, { hoje }) : null,
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo={`Olá, ${primeiroNome}`}
        ajuda="O que precisa de atenção hoje: contas, shows dos próximos 7 dias, reservas com prazo, repasses, holds e negociações paradas."
        acao={
          tem(acesso, 'financeiro', 'editar') && (
            <Link href="/financeiro/novo" className="botao-principal w-full sm:w-auto">
              Novo lançamento
            </Link>
          )
        }
      />

      {novos.length > 0 && (
        <div role="alert" className="mb-6 rounded-2xl border-2 border-amarelo bg-amarelo/10 p-4">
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

      {resumo && (
        <>
          {(resumo.itensSemValor > 0 || resumo.orcamentosAtingidos.length > 0) && (
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              {resumo.itensSemValor > 0 && (
                <Link href="/financeiro/lancamentos?mes=todos&status=pendente_valor" className="rounded-2xl border-2 border-amarelo/70 bg-amarelo/10 p-4 hover:bg-amarelo/15">
                  <p className="font-semibold">
                    {resumo.itensSemValor === 1 ? '1 despesa sem valor' : `${resumo.itensSemValor} despesas sem valor`}
                  </p>
                  <p className="text-sm text-texto-suave">Até informar o valor, elas não entram nos totais. Toque para preencher.</p>
                </Link>
              )}
              {resumo.orcamentosAtingidos.length > 0 && (
                <Link href="/financeiro/orcamento" className="rounded-2xl border-2 border-vermelho/60 bg-vermelho/10 p-4 hover:bg-vermelho/15">
                  <p className="font-semibold text-vermelho">Orçamento atingido</p>
                  <p className="text-sm text-texto-suave">{resumo.orcamentosAtingidos.map((o) => `${o.nome} (${o.percentual}%)`).join(', ')}</p>
                </Link>
              )}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Lista
              titulo="A pagar"
              vazio="Nenhuma conta vencida nem vencendo nos próximos 7 dias."
              atrasados={resumo.pagarAtrasadas}
              proximos={resumo.pagarProximas}
              hoje={hoje}
            />
            <Lista
              titulo="A receber"
              vazio="Nenhum recebimento vencido nem previsto para os próximos 7 dias."
              atrasados={resumo.receberAtrasadas}
              proximos={resumo.receberProximas}
              hoje={hoje}
              receber
            />
          </div>
        </>
      )}

      {shows && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="painel" aria-label="Próximos shows">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-bold">Próximos 7 dias</h2>
              <Link href="/eventos" className="text-sm font-semibold text-texto-suave hover:underline">
                Agenda ›
              </Link>
            </div>
            {shows.proximos.length === 0 ? (
              <p className="mt-2 text-texto-suave">Nenhum show nos próximos 7 dias.</p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {shows.proximos.map((e) => (
                  <li key={e.id}>
                    <LinhaShow e={e} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="grid content-start gap-4">
            {alertasRepasse.length > 0 && (
              <Link href="/financeiro/repasses" className="rounded-2xl border-2 border-vermelho/60 bg-vermelho/10 p-4 hover:bg-vermelho/15">
                <p className="font-semibold text-vermelho">Repasse de quarta sem correspondência</p>
                <ul className="mt-1 text-sm text-texto-suave">
                  {alertasRepasse.map((a) => (
                    <li key={a.tipo + a.quarta}>
                      {a.tipo === 'sem_repasse'
                        ? `Quarta ${diaMes(a.quarta)}: ${formatarReais(a.esperadoCentavos)} esperados, sem repasse registrado.`
                        : `Quarta ${diaMes(a.quarta)}: diferença de ${formatarReais(Math.abs(a.diferencaCentavos))} ${a.diferencaCentavos > 0 ? 'a mais' : 'a menos'}.`}
                    </li>
                  ))}
                </ul>
              </Link>
            )}
            <section className="painel" aria-label="Reservas com prazo">
              <h2 className="text-xl font-bold">Reservas com prazo</h2>
              {shows.reservasVencendo.length === 0 ? (
                <p className="mt-2 text-texto-suave">Nenhuma reserva com prazo vencido ou vencendo nos próximos 3 dias.</p>
              ) : (
                <ul className="mt-2 grid gap-2">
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
        </div>
      )}

      {crm && (crm.holds.length > 0 || crm.parados.length > 0) && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {crm.holds.length > 0 && (
            <section className="painel" aria-label="Datas seguradas vencendo">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-bold">Holds vencendo</h2>
                <Link href="/crm/funil" className="text-sm font-semibold text-texto-suave hover:underline">
                  Funil ›
                </Link>
              </div>
              <ul className="mt-2 divide-y divide-borda">
                {crm.holds.map((h) => (
                  <li key={h.id}>
                    <Link href={`/crm/negociacao/${h.negociacaoId}`} className="block py-2 hover:underline">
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
                <h2 className="text-xl font-bold">Negociações paradas</h2>
                <Link href="/crm/funil" className="text-sm font-semibold text-texto-suave hover:underline">
                  Funil ›
                </Link>
              </div>
              <ul className="mt-2 divide-y divide-borda">
                {crm.parados.map((n) => (
                  <li key={n.id}>
                    <Link href={`/crm/negociacao/${n.id}`} className="flex items-baseline justify-between gap-3 py-2 hover:underline">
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
      )}
    </>
  );
}

function Lista({
  titulo,
  vazio,
  atrasados,
  proximos,
  hoje,
  receber = false,
}: {
  titulo: string;
  vazio: string;
  atrasados: ItemAPagar[];
  proximos: ItemAPagar[];
  hoje: string;
  receber?: boolean;
}) {
  const itens = [...atrasados, ...proximos];
  const total = itens.reduce((s, i) => s + i.valorCentavos, 0);
  return (
    <section className="painel" aria-label={titulo}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-bold">{titulo}</h2>
        {itens.length > 0 && <Valor centavos={total} className="font-semibold" />}
      </div>
      {itens.length === 0 ? (
        <p className="mt-2 text-texto-suave">{vazio}</p>
      ) : (
        <ul className="mt-2 divide-y divide-borda">
          {itens.map((i) => {
            const atrasado = i.vencimento < hoje;
            return (
              <li key={i.id}>
                <Link
                  href={i.tipo === 'fatura' ? '/financeiro/cartoes' : `/financeiro/lancamentos/${i.id}`}
                  className="flex items-baseline justify-between gap-3 py-2 hover:underline"
                >
                  <span className="min-w-0">
                    <span className={`mr-2 text-sm font-semibold ${atrasado ? 'text-vermelho' : 'text-texto-suave'}`}>
                      {atrasado ? `Atrasado · ${diaMes(i.vencimento)}` : i.vencimento === hoje ? 'Hoje' : diaMes(i.vencimento)}
                    </span>
                    {i.descricao}
                  </span>
                  <Valor centavos={i.valorCentavos} className={`font-semibold ${receber ? 'text-verde' : ''}`} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
