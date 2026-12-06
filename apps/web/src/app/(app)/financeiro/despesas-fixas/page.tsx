import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { formatarReais, hojeEmSaoPaulo, listarCaixas, listarDespesasRecorrentes, NOMES_FORMA, tiposDoEscopo } from '@djboss/financeiro';
import { BotaoApagar } from '@/components/apagar';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { mesPorExtenso, valorParaCampo } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { alterarValorRecorrenteAcao, encerrarRecorrenteAcao } from '../acoes';
import { aplicarCorrecaoBalaoAcao, lancarAtrasadasAcao, salvarCorrecaoBalaoAcao } from '../acoes-ajustes';
import { NOMES_TIPO_DESPESA, Valor } from '../componentes';

export const metadata: Metadata = { title: 'Despesas fixas' };

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export default async function PaginaDespesasFixas() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const [todos, caixas] = await Promise.all([listarDespesasRecorrentes(db(), acesso), listarCaixas(db(), acesso)]);
  const doEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const modelos = todos.filter((m) => doEscopo.has(m.caixaId));
  const ativos = modelos.filter((m) => m.ativo);
  const encerrados = modelos.filter((m) => !m.ativo);

  return (
    <>
      <CabecalhoPagina
        titulo={`Despesas fixas · ${escopo.toUpperCase()}`}
        ajuda="Contas que se repetem: mensais, com prazo, parceladas e balões anuais. Os próximos 12 meses ficam sempre lançados. Sem valor, aparecem como pendentes."
        acao={
          podeEditar && (
            <Link href="/financeiro/novo?repeticao=fixa_mensal" className="botao-principal w-full sm:w-auto">
              Nova despesa fixa
            </Link>
          )
        }
      />

      {ativos.length === 0 && <p className="painel text-texto-suave">Nenhuma despesa fixa cadastrada.</p>}

      <ul className="grid gap-3">
        {ativos.map((m) => {
          const quando =
            m.tipo === 'balao_anual'
              ? `todo ano, dia ${m.diaVencimento} de ${MESES[(m.mesVencimento ?? 1) - 1]}`
              : `todo dia ${m.diaVencimento}`;
          const periodo = [
            `desde ${mesPorExtenso(m.inicio).toLowerCase()}`,
            m.termino && `até ${mesPorExtenso(m.termino).toLowerCase()}`,
            m.numeroParcelas && m.tipo === 'parcelada' && `${m.numeroParcelas} parcelas`,
          ].filter(Boolean);
          const valorTotal = m.tipo === 'parcelada' || m.tipo === 'balao_anual';
          return (
            <li key={m.id} className={`painel ${m.valorCentavos == null ? 'border-amarelo/60' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{m.descricao}</p>
                  <p className="text-sm text-texto-suave">
                    {NOMES_TIPO_DESPESA[m.tipo]} · {m.categoriaNome} · {m.caixaNome} · {NOMES_FORMA[m.formaPagamento]} · {quando}
                  </p>
                  <p className="text-sm text-texto-suave">{periodo.join(' · ')}</p>
                </div>
                <p className="text-right">
                  <Valor centavos={m.valorCentavos} className="text-lg font-bold" />
                  {valorTotal && m.valorCentavos != null && <span className="block text-xs text-texto-suave">valor total</span>}
                </p>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Link href={`/financeiro/lancamentos?mes=todos&busca=${encodeURIComponent(m.descricao)}`} className="font-semibold underline">
                  Ver lançamentos
                </Link>
              </div>
              {podeEditar && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <details>
                    <summary className="cursor-pointer text-sm font-semibold underline">
                      {m.valorCentavos == null ? 'Informar valor' : 'Mudar valor ou dia'}
                    </summary>
                    <Formulario acao={alterarValorRecorrenteAcao} rotulo="Salvar" limparAoSalvar={false} className="mt-3 grid gap-3">
                      <input type="hidden" name="id" value={m.id} />
                      <Campo
                        rotulo={valorTotal ? 'Valor total (R$)' : 'Valor por mês (R$)'}
                        nome="valor"
                        inputMode="decimal"
                        defaultValue={valorParaCampo(m.valorCentavos)}
                        required={m.tipo === 'parcelada'}
                      />
                      <Campo rotulo="Dia de vencimento" nome="dia" type="number" min={1} max={31} defaultValue={m.diaVencimento} />
                      <p className="ajuda">Muda os meses ainda não pagos, de hoje em diante (e os que estavam sem valor). Os pagos não mudam.</p>
                    </Formulario>
                  </details>
                  {m.tipo !== 'parcelada' && (
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold underline">Lançar parcelas atrasadas</summary>
                      <Formulario acao={lancarAtrasadasAcao} rotulo="Lançar atrasadas" limparAoSalvar={false} className="mt-3 grid gap-3">
                        <input type="hidden" name="id" value={m.id} />
                        <Campo rotulo="Primeiro mês atrasado" nome="de" type="month" max={hoje.slice(0, 7)} required />
                        <Campo rotulo="Último mês atrasado" nome="ate" type="month" max={hoje.slice(0, 7)} defaultValue={hoje.slice(0, 7)} required />
                        <p className="ajuda">
                          Entram como despesas vencidas, sem valor (&quot;a levantar&quot;). Depois é só informar o valor de cada uma. Mês que já existe não muda.
                        </p>
                      </Formulario>
                    </details>
                  )}
                  {m.tipo === 'balao_anual' && (
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold underline">Correção anual do balão</summary>
                      <p className="ajuda mt-2">
                        {m.correcaoForma
                          ? `Cadastrada: ${m.correcaoForma === 'percentual' ? `${(m.correcaoValor! / 100).toLocaleString('pt-BR')}% ao ano` : `mais ${formatarReais(m.correcaoValor!)} por ano`}.`
                          : 'Nenhuma correção cadastrada.'}
                        {m.correcaoCicloAplicado ? ` Última aplicada no ciclo ${m.correcaoCicloAplicado}.` : ''}
                      </p>
                      <Formulario acao={salvarCorrecaoBalaoAcao} rotulo="Salvar correção" limparAoSalvar={false} className="mt-3 grid gap-3">
                        <input type="hidden" name="id" value={m.id} />
                        <Escolha
                          rotulo="Forma"
                          nome="forma"
                          defaultValue={m.correcaoForma ?? 'percentual'}
                          opcoes={[
                            { valor: 'percentual', texto: 'Percentual (%)' },
                            { valor: 'valor', texto: 'Valor somado ao total do ano (R$)' },
                          ]}
                        />
                        <Campo
                          rotulo="Correção"
                          nome="valor"
                          inputMode="decimal"
                          placeholder="Ex.: 10 ou 1.500,00"
                          defaultValue={
                            m.correcaoValor == null ? '' : m.correcaoForma === 'percentual' ? String(m.correcaoValor / 100).replace('.', ',') : valorParaCampo(m.correcaoValor)
                          }
                          ajuda="Vazio apaga a correção."
                        />
                      </Formulario>
                      {m.correcaoForma && (
                        <Formulario acao={aplicarCorrecaoBalaoAcao} rotulo="Aplicar no próximo ciclo" variante="secundario" limparAoSalvar={false} className="mt-3 grid gap-2">
                          <input type="hidden" name="id" value={m.id} />
                          <p className="ajuda">
                            Gera as parcelas do próximo ciclo já corrigidas. As pagas e as do ciclo atual não mudam. Aplicar de novo no mesmo ciclo não muda nada.
                          </p>
                        </Formulario>
                      )}
                    </details>
                  )}
                  <div>
                    <BotaoApagar
                      tipo="despesa_modelo"
                      id={m.id}
                      rotulo="Apagar despesa fixa"
                      confirmar={{
                        titulo: 'Apagar esta despesa fixa?',
                        texto: (
                          <p>
                            <strong>{m.descricao}</strong> vai para a Lixeira junto com os meses ainda previstos. Os meses já pagos continuam no histórico.
                          </p>
                        ),
                      }}
                    />
                  </div>
                  <details>
                    <summary className="cursor-pointer text-sm font-semibold text-vermelho underline">Encerrar</summary>
                    <Formulario acao={encerrarRecorrenteAcao} rotulo="Encerrar despesa" variante="perigo" limparAoSalvar={false} className="mt-3 grid gap-3">
                      <input type="hidden" name="id" value={m.id} />
                      <Campo rotulo="Último mês que continua" nome="ultimoMes" type="month" defaultValue={hoje.slice(0, 7)} required />
                      <p className="ajuda">Os meses depois deste são cancelados, com o motivo. Nada é apagado.</p>
                    </Formulario>
                  </details>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {encerrados.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer font-semibold text-texto-suave">Encerradas ({encerrados.length})</summary>
          <ul className="mt-2 divide-y divide-borda">
            {encerrados.map((m) => (
              <li key={m.id} className="py-2 text-texto-suave">
                {m.descricao} · {NOMES_TIPO_DESPESA[m.tipo]} · até {m.termino ? mesPorExtenso(m.termino).toLowerCase() : '—'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
