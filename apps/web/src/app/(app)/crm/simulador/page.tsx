import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { tem } from '@djboss/core';
import { listarModelos, listarRotas, listarSimulacoes, podeEditarSimulador, podeUsarSimulador } from '@djboss/simulador';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { AbasCrm } from '../componentes';
import { desativarModeloAcao, desativarRotaAcao } from './acoes';

export const metadata: Metadata = { title: 'Simulador' };

export default async function PaginaSimulador() {
  const acesso = await obterAcesso();
  if (!podeUsarSimulador(acesso)) notFound();
  const editar = podeEditarSimulador(acesso);
  const [simulacoes, rotas, modelos] = await Promise.all([listarSimulacoes(db(), acesso), listarRotas(db(), acesso), listarModelos(db(), acesso)]);

  return (
    <>
      <CabecalhoPagina
        titulo="Simulador"
        ajuda={
          tem(acesso, 'financeiro', 'ver')
            ? 'Custos do show, comissão, imposto, rateio do custo fixo e a margem com o marcador. A proposta em PDF leva só o cachê e o que está incluído.'
            : 'Monte a simulação do show e gere a proposta em PDF para o contratante.'
        }
        acao={
          editar && (
            <Link href="/crm/simulador/novo" className="botao-principal w-full sm:w-auto">
              Nova simulação
            </Link>
          )
        }
      />
      {tem(acesso, 'crm', 'ver') && <AbasCrm atual="/crm/simulador" />}

      <section className="mb-6">
        <h2 className="mb-2 text-lg font-bold">Simulações</h2>
        {simulacoes.length === 0 ? (
          <div className="painel">
            <p className="font-semibold">Nenhuma simulação ainda.</p>
            {editar && (
              <p className="mt-1 text-texto-suave">
                Comece em <Link href="/crm/simulador/novo" className="underline">Nova simulação</Link>.
              </p>
            )}
          </div>
        ) : (
          <ul className="painel divide-y divide-borda overflow-hidden p-0">
            {simulacoes.map((s) => (
              <li key={s.id}>
                <Link href={`/crm/simulador/${s.id}`} className="grid gap-1 px-4 py-3 hover:bg-superficie-2 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
                  <span className="min-w-0">
                    <span className="block font-semibold">{s.titulo}</span>
                    <span className="block text-sm text-texto-suave">
                      {[dataBR(s.data), s.clienteNome, `por ${s.autor}`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <Valor centavos={s.cacheCentavos} className="font-semibold" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-lg font-bold">Rotas salvas</h2>
          {rotas.length === 0 ? (
            <p className="painel text-texto-suave">Nenhuma rota salva. Ao salvar uma simulação, dê um nome à rota para guardá-la com os pedágios.</p>
          ) : (
            <ul className="painel divide-y divide-borda p-0">
              {rotas.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block font-semibold">{r.nome}</span>
                    <span className="block text-sm text-texto-suave">
                      {r.origem} → {r.destino}
                      {r.segundaCidade ? ` → ${r.segundaCidade}` : ''} · {r.distanciaKm} km
                    </span>
                  </span>
                  {editar && (
                    <span className="flex flex-wrap items-start gap-2">
                      <Link href={`/crm/simulador/novo?rota=${r.id}`} className="botao-secundario">
                        Usar
                      </Link>
                      <Formulario acao={desativarRotaAcao} rotulo="Retirar" variante="secundario" className="grid">
                        <input type="hidden" name="id" value={r.id} />
                      </Formulario>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="mb-2 text-lg font-bold">Modelos da aba Outros</h2>
          {modelos.length === 0 ? (
            <p className="painel text-texto-suave">Nenhum modelo salvo. Ao salvar uma simulação, dê um nome ao modelo para guardar os custos de Outros.</p>
          ) : (
            <ul className="painel divide-y divide-borda p-0">
              {modelos.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block font-semibold">{m.nome}</span>
                    <span className="block text-sm text-texto-suave">
                      {(m.itens as { nome: string }[]).map((i) => i.nome).join(', ')}
                    </span>
                  </span>
                  {editar && (
                    <span className="flex flex-wrap items-start gap-2">
                      <Link href={`/crm/simulador/novo?modelo=${m.id}`} className="botao-secundario">
                        Usar
                      </Link>
                      <Formulario acao={desativarModeloAcao} rotulo="Retirar" variante="secundario" className="grid">
                        <input type="hidden" name="id" value={m.id} />
                      </Formulario>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
