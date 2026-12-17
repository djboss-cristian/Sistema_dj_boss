import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { listarFuncionariosParaPagamento, listarCaixas, listarContas, tiposDoEscopo, hojeEmSaoPaulo, formatarReais, historicoValesDaPessoa } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirModulo } from '@/lib/sessao';
import {
  lancarSalarioAcao,
  informarValorSalarioAcao,
  pagarSalarioAcao,
  adiantarFuncionarioAcao,
  emprestarFuncionarioAcao,
  pagarConsolidadoAcao,
} from './acoes';

export const metadata: Metadata = { title: 'Pagamento de funcionário' };

function etiquetaStatus(status: string | null) {
  if (!status) return { texto: 'Não lançado', classe: 'bg-superficie-2 text-texto-suave' };
  if (status === 'pago') return { texto: 'Pago', classe: 'bg-verde-suave text-verde' };
  if (status === 'atrasado') return { texto: 'Atrasado', classe: 'bg-vermelho-suave text-vermelho' };
  if (status === 'cancelado') return { texto: 'Cancelado', classe: 'bg-superficie-2 text-texto-suave' };
  if (status === 'pendente_valor') return { texto: 'Pendente de valor', classe: 'bg-ambar-suave text-ambar' };
  return { texto: 'Previsto', classe: 'bg-azul-suave text-azul' };
}

export default async function PaginaPagamentoFuncionario() {
  const acesso = await exigirModulo('financeiro');
  const escopo = await escopoAtual();
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const [funcionarios, caixas, contas] = await Promise.all([
    listarFuncionariosParaPagamento(db(), acesso, escopo),
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
  ]);

  const historicos = new Map(
    await Promise.all(
      funcionarios.map(async (f) => [f.pessoaId, await historicoValesDaPessoa(db(), acesso, f.pessoaId).catch(() => null)] as const),
    ),
  );
  const caixasDoEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const contasDoEscopo = contas.filter((c) => caixasDoEscopo.has(c.caixaId));
  const caixaPj = caixas.find((c) => c.tipo === 'operacional_pj') ?? caixas.find((c) => caixasDoEscopo.has(c.id));
  const hoje = hojeEmSaoPaulo();

  return (
    <>
      <CabecalhoPagina
        titulo={`Pagamento de funcionário · ${escopo.toUpperCase()}`}
        ajuda="Salários, adiantamentos e empréstimos da agência para funcionários. O salário é lançado como despesa da categoria Equipe. Adiantamentos/empréstimos ficam registrados para acerto (devolução ou desconto)."
      />

      {funcionarios.length === 0 ? (
        <div className="painel max-w-prose">
          <p className="font-semibold">Nenhum funcionário cadastrado.</p>
          <p className="mt-1 text-texto-suave">
            Cadastre pessoas com função em <Link className="link" href="/configuracao/pessoas">Configurações → Pessoas</Link> para aparecerem aqui.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {funcionarios.map((f) => {
            const status = etiquetaStatus(f.salarioDoMes?.status ?? null);
            const valorSalario = f.salarioDoMes?.valorCentavos ?? f.modeloSalario?.valorCentavos ?? f.funcaoValorPadraoCentavos;
            const temAdiantamentos = f.adiantamentos.length > 0;

            return (
              <section key={f.pessoaId} className="painel">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {f.nomeCompleto}
                      {f.nomeArtistico ? <span className="text-texto-suave font-normal"> ({f.nomeArtistico})</span> : null}
                    </h2>
                    <p className="text-sm text-texto-suave">
                      {f.funcaoNome ?? 'Sem função'}
                      {f.pix ? <> · Pix: <span className="font-mono text-texto">{f.pix}</span></> : ' · Pix não cadastrado'}
                    </p>
                  </div>
                  <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${status.classe}`}>{status.texto}</span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-borda bg-superficie-2/50 p-3">
                    <p className="text-xs text-texto-suave">Salário do mês</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{valorSalario != null ? formatarReais(valorSalario) : 'Valor não definido'}</p>
                    {f.salarioDoMes?.dataPagamento ? (
                      <p className="text-xs text-texto-suave">Pago em {f.salarioDoMes.dataPagamento.split('-').reverse().join('/')}</p>
                    ) : null}
                  </div>
                  <div className="rounded-xl border border-borda bg-superficie-2/50 p-3">
                    <p className="text-xs text-texto-suave">Adiantamentos em aberto</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{f.adiantamentos.length}</p>
                    {temAdiantamentos ? (
                      <p className="text-xs text-texto-suave">
                        Saldo total: {formatarReais(f.adiantamentos.reduce((s, a) => s + a.saldoCentavos, 0))}
                      </p>
                    ) : <p className="text-xs text-texto-suave">Nenhum</p>}
                  </div>
                  <div className="rounded-xl border border-borda bg-superficie-2/50 p-3">
                    <p className="text-xs text-texto-suave">A reembolsar</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{formatarReais(f.totalReembolsarCentavos)}</p>
                    {f.totalReembolsarCentavos > 0 ? (
                      <div className="flex flex-wrap gap-3">
                        <Link className="text-xs link" href="/financeiro/reembolsos">Ver reembolsos</Link>
                        <a
                          className="text-xs link"
                          href={`/financeiro/comprovantes?tipo=reembolso&pessoa=${f.pessoaId}&lancamentos=${f.reembolsoLancamentoIds.join(',')}&data=${hoje}`}
                          target="_blank"
                          rel="noopener"
                        >
                          Comprovante
                        </a>
                      </div>
                    ) : <p className="text-xs text-texto-suave">Nada pendente</p>}
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-acento/40 bg-superficie-2/50 p-3">
                  <p className="text-xs text-texto-suave">Pagamento deste mês (conta final)</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{formatarReais(f.contaDoPagamento.totalCentavos)}</p>
                  <p className="mt-1 text-xs text-texto-suave tabular-nums">
                    Salário {f.contaDoPagamento.salarioCentavos != null ? formatarReais(f.contaDoPagamento.salarioCentavos) : 'não definido'}
                    {' + '}reembolso {formatarReais(f.contaDoPagamento.reembolsoCentavos)}
                    {' − '}vale {formatarReais(f.contaDoPagamento.valeCentavos)}
                  </p>
                  <p className="mt-1 text-xs text-texto-suave">
                    {f.contaDoPagamento.valeCentavos > 0
                      ? 'O vale em aberto é descontado do salário. O reembolso é somado (ele pagou do bolso).'
                      : 'Sem vale a descontar. O reembolso, quando houver, é somado ao salário.'}
                  </p>
                  {podeEditar && (
                    <Formulario acao={pagarConsolidadoAcao} rotulo="Pagar tudo de uma vez" rotuloEnviando="Pagando..." classeBotao="text-sm mt-3">
                      <input type="hidden" name="pessoaId" value={f.pessoaId} />
                      <input type="hidden" name="lancamentoSalarioId" value={f.salarioDoMes?.status !== 'pago' ? f.salarioDoMes?.id ?? '' : ''} />
                      <label className="bloco-campo">
                        <span className="etiqueta-campo">Conta</span>
                        <select className="campo" name="contaId" required defaultValue="">
                          <option value="">Selecione...</option>
                          {contasDoEscopo.map((c) => <option key={c.id} value={c.id}>{c.apelido}</option>)}
                        </select>
                      </label>
                      <label className="bloco-campo">
                        <span className="etiqueta-campo">Data</span>
                        <input className="campo" type="date" name="dataPagamento" defaultValue={hoje} required />
                      </label>
                    </Formulario>
                  )}
                </div>

                {podeEditar && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {!f.salarioDoMes && (
                      <Formulario acao={lancarSalarioAcao} rotulo="Lançar salário do mês" rotuloEnviando="Lançando..." classeBotao="text-sm">
                        <input type="hidden" name="pessoaId" value={f.pessoaId} />
                      </Formulario>
                    )}

                    {f.salarioDoMes && f.salarioDoMes.status !== 'pago' && f.salarioDoMes.status !== 'cancelado' && (
                      <details className="w-full">
                        <summary className="cursor-pointer text-sm font-medium text-acento">Informar valor / Pagar salário</summary>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Formulario acao={informarValorSalarioAcao} rotulo="Salvar valor" rotuloEnviando="Salvando..." classeBotao="text-sm">
                            <input type="hidden" name="lancamentoId" value={f.salarioDoMes.id} />
                            <label className="bloco-campo">
                              <span className="etiqueta-campo">Valor do salário (R$)</span>
                              <input className="campo" name="valor" inputMode="decimal" placeholder="0,00" defaultValue={valorSalario != null ? (valorSalario / 100).toFixed(2).replace('.', ',') : ''} required />
                            </label>
                          </Formulario>
                          <Formulario acao={pagarSalarioAcao} rotulo="Marcar como pago" rotuloEnviando="Registrando..." classeBotao="text-sm">
                            <input type="hidden" name="lancamentoId" value={f.salarioDoMes.id} />
                            <label className="bloco-campo">
                              <span className="etiqueta-campo">Data do pagamento</span>
                              <input className="campo" type="date" name="dataPagamento" defaultValue={hoje} required />
                            </label>
                            <label className="bloco-campo">
                              <span className="etiqueta-campo">Conta (opcional)</span>
                              <select className="campo" name="contaId" defaultValue="">
                                <option value="">Sem conta</option>
                                {contasDoEscopo.map((c) => <option key={c.id} value={c.id}>{c.apelido}</option>)}
                              </select>
                            </label>
                          </Formulario>
                        </div>
                      </details>
                    )}
                  </div>
                )}

                {podeEditar && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm font-medium text-texto-suave hover:text-texto">
                      Adiantar / emprestar dinheiro para {f.nomeCompleto.split(' ')[0]}
                    </summary>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Formulario acao={adiantarFuncionarioAcao} rotulo="Registrar adiantamento" rotuloEnviando="Registrando..." classeBotao="text-sm">
                        <input type="hidden" name="pessoaId" value={f.pessoaId} />
                        <input type="hidden" name="caixaId" value={caixaPj?.id ?? ''} />
                        <p className="text-xs text-texto-suave mb-2">Adiantamento salarial (desconta/acerta depois).</p>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Valor (R$)</span>
                          <input className="campo" name="valor" inputMode="decimal" placeholder="0,00" required />
                        </label>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Data</span>
                          <input className="campo" type="date" name="data" defaultValue={hoje} required />
                        </label>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Conta de saída</span>
                          <select className="campo" name="contaId" required defaultValue="">
                            <option value="">Selecione...</option>
                            {contasDoEscopo.map((c) => <option key={c.id} value={c.id}>{c.apelido}</option>)}
                          </select>
                        </label>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Descrição</span>
                          <input className="campo" name="descricao" defaultValue="Adiantamento salarial" />
                        </label>
                      </Formulario>

                      <Formulario acao={emprestarFuncionarioAcao} rotulo="Registrar empréstimo" rotuloEnviando="Registrando..." classeBotao="text-sm">
                        <input type="hidden" name="pessoaId" value={f.pessoaId} />
                        <input type="hidden" name="caixaId" value={caixaPj?.id ?? ''} />
                        <p className="text-xs text-texto-suave mb-2">Empréstimo da agência (o funcionário devolve depois).</p>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Valor (R$)</span>
                          <input className="campo" name="valor" inputMode="decimal" placeholder="0,00" required />
                        </label>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Data</span>
                          <input className="campo" type="date" name="data" defaultValue={hoje} required />
                        </label>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Conta de saída</span>
                          <select className="campo" name="contaId" required defaultValue="">
                            <option value="">Selecione...</option>
                            {contasDoEscopo.map((c) => <option key={c.id} value={c.id}>{c.apelido}</option>)}
                          </select>
                        </label>
                        <label className="bloco-campo">
                          <span className="etiqueta-campo">Descrição</span>
                          <input className="campo" name="descricao" defaultValue="Empréstimo da agência" />
                        </label>
                      </Formulario>
                    </div>
                    {temAdiantamentos && (
                      <div className="mt-3 rounded-xl border border-borda p-3">
                        <p className="text-sm font-medium">Adiantamentos/empréstimos em aberto</p>
                        <ul className="mt-2 space-y-1 text-sm text-texto-suave">
                          {f.adiantamentos.map((a) => (
                            <li key={a.id} className="flex flex-wrap justify-between gap-2">
                              <span>{a.data.split('-').reverse().slice(0, 2).join('/')} — {a.descricao}</span>
                              <span className="tabular-nums">
                                {formatarReais(a.valorCentavos)} · saldo {formatarReais(a.saldoCentavos)} ({a.situacao === 'a_devolver' ? 'a devolver' : a.situacao === 'a_completar' ? 'a completar' : 'zerado'}) ·{' '}
                                <a className="link" href={`/financeiro/comprovantes?tipo=vale&id=${a.id}`} target="_blank" rel="noopener">Comprovante</a>
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-xs text-texto-suave">
                          Para acertar (devolução/complemento), use <Link className="link" href="/financeiro/adiantamentos">Adiantamentos</Link>.
                        </p>
                      </div>
                    )}
                    {(() => {
                      const h = historicos.get(f.pessoaId);
                      if (!h || h.vales.length === 0) return null;
                      return (
                        <div className="mt-3 rounded-xl border border-borda p-3">
                          <p className="text-sm font-medium">Histórico de vales</p>
                          <p className="mt-1 text-xs text-texto-suave">
                            {h.vales.length} vale(s) · recebido {formatarReais(h.totalRecebidoCentavos)} · gasto {formatarReais(h.totalGastoCentavos)} · saldo em aberto{' '}
                            <strong className={h.saldoAcumuladoCentavos > 0 ? 'text-vermelho' : h.saldoAcumuladoCentavos < 0 ? 'text-ambar' : 'text-verde'}>
                              {formatarReais(h.saldoAcumuladoCentavos)}
                            </strong>
                          </p>
                          <ul className="mt-2 space-y-1 text-sm text-texto-suave">
                            {h.vales.map((v) => (
                              <li key={v.id} className="flex flex-wrap justify-between gap-2">
                                <span>{v.data.split('-').reverse().slice(0, 2).join('/')} — {v.descricao}</span>
                                <span className="tabular-nums">
                                  {formatarReais(v.valorCentavos)} · saldo {formatarReais(v.saldoCentavos)} ·{' '}
                                  {v.acertado ? 'acertado' : v.situacao === 'a_devolver' ? 'a devolver' : v.situacao === 'a_completar' ? 'a completar' : 'zerado'}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })()}
                  </details>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
