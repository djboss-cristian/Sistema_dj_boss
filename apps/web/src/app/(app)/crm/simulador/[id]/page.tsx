import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { opcoesDeCliente } from '@djboss/crm';
import type { ClasseMargem } from '@djboss/eventos';
import { obterSimulacao, podeUsarSimulador, TRANSPORTES, veAnaliseInterna, veredito } from '@djboss/simulador';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { Valor } from '../../../financeiro/componentes';
import { salvarSimulacaoAcao } from '../acoes';
import { CamposSimulador } from '../campos';

export const metadata: Metadata = { title: 'Simulação' };

const COR: Record<ClasseMargem, string> = {
  vale: 'border-verde/60 bg-verde/10 text-verde',
  ressalva: 'border-amarelo/60 bg-amarelo/10 text-amarelo',
  nao_vale: 'border-vermelho/60 bg-vermelho/10 text-vermelho',
};
const porcentagem = (bp: number) => `${(bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

export default async function PaginaSimulacao({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await obterAcesso();
  if (!podeUsarSimulador(acesso)) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const s = await obterSimulacao(db(), acesso, id).catch(() => notFound());
  const e = s.entrada;
  const a = s.analise;
  let clientes = s.podeEditar ? await opcoesDeCliente(db(), acesso) : [];
  // Contratante de outra carteira já ligado: continua na lista para não sumir ao salvar.
  if (s.clienteId && !clientes.some((c) => c.id === s.clienteId)) clientes = [{ id: s.clienteId, nome: s.clienteNome ?? 'Contratante', cidade: null }, ...clientes];

  return (
    <>
      <CabecalhoPagina
        titulo={s.titulo}
        ajuda={[dataBR(e.data), `${e.origem} → ${e.destino}${e.segundaCidade ? ` → ${e.segundaCidade}` : ''}`, s.clienteNome].filter(Boolean).join(' · ')}
        acao={
          <div className="flex flex-wrap gap-2">
            <a href={`/crm/simulador/${s.id}/proposta`} className="botao-principal w-full sm:w-auto">
              Baixar proposta (PDF)
            </a>
            <Link href="/crm/simulador" className="botao-secundario w-full sm:w-auto">
              Voltar
            </Link>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div className="painel order-2 lg:order-1">
          {s.podeEditar ? (
            <Formulario acao={salvarSimulacaoAcao} rotulo="Salvar alterações" limparAoSalvar={false}>
              <input type="hidden" name="id" value={s.id} />
              <CamposSimulador v={{ ...e, titulo: s.titulo, clienteId: s.clienteId }} clientes={clientes} veAnalise={veAnaliseInterna(acesso)} />
            </Formulario>
          ) : (
            <p className="text-texto-suave">Você pode ver esta simulação e baixar a proposta, mas não alterá-la.</p>
          )}
        </div>

        <aside className="order-1 grid gap-4 lg:sticky lg:top-4 lg:order-2">
          <section className="painel">
            <h2 className="text-base font-bold">Proposta para o contratante</h2>
            <dl className="mt-2 grid gap-1 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-texto-suave">Cachê</dt>
                <dd><Valor centavos={e.cacheCentavos} className="font-semibold" /></dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-texto-suave">Transporte</dt>
                <dd>{TRANSPORTES.find((t) => t.valor === e.transporte)?.texto}</dd>
              </div>
            </dl>
            {e.incluso ? (
              <ul className="mt-2 list-disc pl-5 text-sm">
                {e.incluso
                  .split('\n')
                  .map((l) => l.replace(/^[-•*]\s*/, '').trim())
                  .filter(Boolean)
                  .map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
              </ul>
            ) : (
              <p className="ajuda mt-2">Sem itens em &quot;O que está incluído&quot;: a proposta sai só com cachê, data e cidade.</p>
            )}
          </section>

          {a && (
            <section className="painel">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold">Análise interna</h2>
                <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-sm font-bold ${COR[a.classe]}`}>
                  {porcentagem(a.margemBp)} · {veredito(a.classe)}
                </span>
              </div>
              <h3 className="mt-3 text-sm font-bold">Custos</h3>
              <dl className="mt-1 grid gap-1 text-sm">
                {a.linhas.map((l, i) => (
                  <div key={i}>
                    <div className="flex justify-between gap-3">
                      <dt className="text-texto-suave">{l.texto}</dt>
                      <dd><Valor centavos={l.valorCentavos} /></dd>
                    </div>
                    {l.nota && <p className="ajuda">{l.nota}</p>}
                  </div>
                ))}
              </dl>
              <dl className="mt-3 grid gap-1 border-t border-borda pt-2 text-sm">
                {(
                  [
                    ...(e.ajudaCustoCentavos > 0
                      ? [
                          ['Valor total', e.cacheCentavos, undefined],
                          ['Ajuda de custo', e.ajudaCustoCentavos, undefined],
                          ['Cachê artístico', e.cacheCentavos - e.ajudaCustoCentavos, undefined],
                        ]
                      : [['Cachê', e.cacheCentavos, undefined]]),
                    [`Comissão (${porcentagem(e.comissaoBp)}${e.ajudaCustoCentavos > 0 ? ' do cachê artístico' : ''})`, a.comissaoCentavos, '-'],
                    ['Custos do show', a.custosCentavos, '-'],
                    ...(a.aliquotaImpostoBp != null ? [[`Imposto estimado (${porcentagem(a.aliquotaImpostoBp)})`, a.impostoCentavos, '-']] : []),
                    [`Rateio do custo fixo (${a.showsConsiderados} ${a.showsConsiderados === 1 ? 'show' : 'shows'} no mês, com este)`, a.rateioCentavos ?? 0, '-'],
                  ] as [string, number, '-' | undefined][]
                ).map(([r, v, sinal]) => (
                  <div key={r} className="flex justify-between gap-3">
                    <dt className="text-texto-suave">{r}</dt>
                    <dd><Valor centavos={v} sinal={sinal} /></dd>
                  </div>
                ))}
                <div className="flex justify-between gap-3 border-t border-borda pt-1 font-bold">
                  <dt>Resultado</dt>
                  <dd><Valor centavos={a.resultadoCentavos} /></dd>
                </div>
              </dl>
              {a.rateioIncompleto && (
                <p className="mt-2 text-sm font-semibold text-amarelo">Há despesa fixa sem valor neste mês: o rateio está menor do que o real.</p>
              )}
              <p className="ajuda mt-2">
                Custo fixo do mês: <Valor centavos={a.custoFixoCentavos} />, dividido pelos shows confirmados e reservados do mês mais este.{' '}
                {a.aliquotaImpostoBp == null ? 'Imposto não calculado: a alíquota não foi definida na Configuração.' : 'Imposto pela alíquota da Configuração.'}{' '}
                Limites do marcador na Configuração.
              </p>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
