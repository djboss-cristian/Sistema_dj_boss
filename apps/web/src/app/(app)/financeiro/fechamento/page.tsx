import type { Metadata } from 'next';
import Link from 'next/link';
import { detalheFechamentoConta, fechamentoMensalPorConta, hojeEmSaoPaulo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';

export const metadata: Metadata = { title: 'Fechamento mensal' };

function mesAnterior(mes: string) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a!, m! - 2, 1));
  return d.toISOString().slice(0, 7);
}
function mesSeguinte(mes: string) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a!, m!, 1));
  return d.toISOString().slice(0, 7);
}
function nomeMes(mes: string) {
  const [a, m] = mes.split('-').map(Number);
  const nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  return `${nomes[(m ?? 1) - 1]} de ${a}`;
}

export default async function PaginaFechamento({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const acesso = await exigirModulo('financeiro');
  const sp = await searchParams;
  const escopo = await escopoAtual();
  const hoje = hojeEmSaoPaulo();
  const mesParam = Array.isArray(sp.mes) ? sp.mes[0] : sp.mes;
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : hoje.slice(0, 7);

  const fechamento = await fechamentoMensalPorConta(db(), acesso, { escopo, mes });
  const detalhes = await Promise.all(
    fechamento.contas.map((c) => detalheFechamentoConta(db(), acesso, { escopo, mes, contaId: c.contaId })),
  );
  const detalhePorConta = new Map(detalhes.map((d) => [d.contaId, d]));

  const temDiferenca = fechamento.contas.some((c) => c.diferencaCentavos !== 0);
  const tudoConciliado = fechamento.contas.every((c) => c.movimentosNaoConciliados === 0);

  return (
    <>
      <CabecalhoPagina
        titulo={`Fechamento mensal · ${escopo.toUpperCase()}`}
        ajuda="Compara o saldo calculado pelo sistema (abertura + entradas − saídas) com os movimentos do banco no mês. Se bater, o mês está fechado para aquela conta."
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Link
          href={`/financeiro/fechamento?mes=${mesAnterior(mes)}`}
          className="botao-secundario min-h-10 px-3"
          aria-label="Mês anterior"
        >
          ←
        </Link>
        <span className="min-w-[12rem] text-center font-semibold capitalize">{nomeMes(mes)}</span>
        <Link
          href={`/financeiro/fechamento?mes=${mesSeguinte(mes)}`}
          className="botao-secundario min-h-10 px-3"
          aria-label="Próximo mês"
        >
          →
        </Link>
        <Link href={`/financeiro/fechamento?mes=${hoje.slice(0, 7)}`} className="botao-secundario min-h-10 px-3 text-sm">
          Mês atual
        </Link>
      </div>

      {fechamento.contas.length === 0 ? (
        <p className="painel">Nenhuma conta ativa neste escopo. Cadastre uma conta em <Link href="/financeiro/cadastros" className="underline">Contas e cartões</Link>.</p>
      ) : (
        <div className="grid gap-4">
          {fechamento.contas.map((c) => {
            const bateu = c.diferencaCentavos === 0;
            return (
              <section key={c.contaId} className="painel" aria-labelledby={`conta-${c.contaId}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 id={`conta-${c.contaId}`} className="text-xl font-semibold">
                      {c.contaApelido}
                    </h2>
                    <p className="text-sm text-texto-suave">
                      {c.banco} · •••• {c.ultimosDigitos}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-semibold ${
                      bateu ? 'bg-verde/10 text-verde' : 'bg-amarelo/10 text-amarelo'
                    }`}
                  >
                    {bateu ? 'Bateu' : 'Diferença a conferir'}
                  </span>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[28rem] text-sm">
                    <tbody className="divide-y divide-borda">
                      <tr>
                        <td className="py-2 text-texto-suave">Saldo de abertura</td>
                        <td className="py-2 text-right font-semibold"><Valor centavos={c.saldoAberturaCentavos} /></td>
                      </tr>
                      <tr>
                        <td className="py-2 text-texto-suave">+ Entradas no mês (sistema)</td>
                        <td className="py-2 text-right font-semibold text-verde"><Valor centavos={c.entradasCentavos} /></td>
                      </tr>
                      <tr>
                        <td className="py-2 text-texto-suave">− Saídas no mês (sistema)</td>
                        <td className="py-2 text-right font-semibold"><Valor centavos={c.saidasCentavos} /></td>
                      </tr>
                      <tr className="border-t-2 border-borda">
                        <td className="py-2 font-semibold">= Saldo final (sistema)</td>
                        <td className="py-2 text-right font-bold"><Valor centavos={c.saldoSistemaCentavos} /></td>
                      </tr>
                      <tr>
                        <td className="py-2 text-texto-suave">Saldo pelo banco (abertura + movimentos do extrato)</td>
                        <td className="py-2 text-right font-semibold"><Valor centavos={c.saldoBancoCentavos} /></td>
                      </tr>
                      <tr className={bateu ? '' : 'bg-amarelo/5'}>
                        <td className="py-2 font-semibold">Diferença (sistema − banco)</td>
                        <td className={`py-2 text-right font-bold ${bateu ? 'text-verde' : 'text-amarelo'}`}>
                          <Valor centavos={c.diferencaCentavos} />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 flex flex-wrap gap-3 text-sm text-texto-suave">
                  <span>Movimentos no banco: {c.movimentosConciliados + c.movimentosNaoConciliados}</span>
                  <span>Conciliados: {c.movimentosConciliados}</span>
                  <span className={c.movimentosNaoConciliados > 0 ? 'font-semibold text-amarelo' : ''}>
                    Pendentes: {c.movimentosNaoConciliados}
                  </span>
                </div>

                {(c.movimentosNaoConciliados > 0 || !bateu) && (
                  <div className="mt-3">
                    <Link href={`/financeiro/conciliacao?mes=${mes}`} className="botao-secundario text-sm">
                      Abrir conciliação deste mês
                    </Link>
                  </div>
                )}

                {(() => {
                  const det = detalhePorConta.get(c.contaId);
                  if (!det) return null;
                  const pendentesBanco = det.banco.filter((m) => m.classe === 'pendente');
                  const sistemaSemBanco = det.sistema; // referência: lançamentos pagos no período
                  return (
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <details className="rounded-xl border border-borda bg-superficie-2/30 p-3">
                        <summary className="cursor-pointer font-semibold">
                          Movimentos do banco ({det.banco.length}) · pendentes {pendentesBanco.length}
                        </summary>
                        {det.banco.length === 0 ? (
                          <p className="ajuda mt-2">Nenhum movimento importado do banco neste mês para esta conta.</p>
                        ) : (
                          <ul className="mt-2 divide-y divide-borda text-sm">
                            {det.banco.map((m) => (
                              <li key={m.id} className="flex items-baseline justify-between gap-3 py-2">
                                <div className="min-w-0">
                                  <p className="truncate">
                                    <span className="mr-2 text-texto-suave">{dataBR(m.data)}</span>
                                    {m.descricao}
                                  </p>
                                  <p className={`text-xs ${m.classe === 'pendente' ? 'text-amarelo' : 'text-texto-suave'}`}>
                                    {m.classe === 'pendente' ? 'Pendente de conciliação' : m.classe === 'conciliada' ? 'Conciliado' : m.classe}
                                    {m.lancamentoId ? ' · vinculado a lançamento' : ''}
                                  </p>
                                </div>
                                <Valor centavos={m.valorCentavos} className={`shrink-0 font-semibold ${m.valorCentavos > 0 ? 'text-verde' : ''}`} />
                              </li>
                            ))}
                          </ul>
                        )}
                      </details>

                      <details className="rounded-xl border border-borda bg-superficie-2/30 p-3">
                        <summary className="cursor-pointer font-semibold">
                          Lançamentos pagos no sistema ({sistemaSemBanco.length})
                        </summary>
                        {sistemaSemBanco.length === 0 ? (
                          <p className="ajuda mt-2">Nenhum lançamento pago no sistema neste mês para esta conta.</p>
                        ) : (
                          <ul className="mt-2 divide-y divide-borda text-sm">
                            {sistemaSemBanco.map((m) => (
                              <li key={`${m.tipo}-${m.id}-${m.data}`} className="flex items-baseline justify-between gap-3 py-2">
                                <div className="min-w-0">
                                  <p className="truncate">
                                    <span className="mr-2 text-texto-suave">{dataBR(m.data)}</span>
                                    {m.tipo === 'adiantamento' || m.tipo === 'acerto' ? (
                                      <span>{m.descricao}</span>
                                    ) : (
                                      <Link href={`/financeiro/lancamentos/${m.id}`} className="underline">
                                        {m.descricao}
                                      </Link>
                                    )}
                                  </p>
                                  <p className="text-xs text-texto-suave capitalize">{m.tipo.replace('_', ' ')}</p>
                                </div>
                                <Valor centavos={m.valorCentavos} className={`shrink-0 font-semibold ${m.valorCentavos > 0 ? 'text-verde' : ''}`} />
                              </li>
                            ))}
                          </ul>
                        )}
                      </details>
                    </div>
                  );
                })()}
              </section>
            );
          })}

          <section className="painel bg-superficie-2/40" aria-labelledby="total-fechamento">
            <h2 id="total-fechamento" className="text-lg font-semibold">Total do escopo</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm">
              <div>
                <p className="text-texto-suave">Entradas (sistema)</p>
                <p className="font-semibold text-verde"><Valor centavos={fechamento.totalEntradas} /></p>
              </div>
              <div>
                <p className="text-texto-suave">Saídas (sistema)</p>
                <p className="font-semibold"><Valor centavos={fechamento.totalSaidas} /></p>
              </div>
              <div>
                <p className="text-texto-suave">Saldo final (sistema)</p>
                <p className="font-bold"><Valor centavos={fechamento.totalSaldoSistema} /></p>
              </div>
              <div>
                <p className="text-texto-suave">Diferença total</p>
                <p className={`font-bold ${fechamento.totalDiferenca === 0 ? 'text-verde' : 'text-amarelo'}`}>
                  <Valor centavos={fechamento.totalDiferenca} />
                </p>
              </div>
            </div>
            {tudoConciliado && !temDiferenca && (
              <p className="mt-3 text-sm font-semibold text-verde">Tudo conciliado e batendo neste mês.</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
