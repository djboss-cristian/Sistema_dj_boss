import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { tem } from '@djboss/core';
import {
  formatarReais,
  gastosDoAdiantamento,
  hojeEmSaoPaulo,
  listarCaixas,
  listarCategorias,
  listarContas,
  situacaoDoAdiantamento,
} from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { acertarAdiantamentoAcao, lancarGastoAcao } from '../acoes';

export const metadata: Metadata = { title: 'Adiantamento' };

const RESUMO = {
  a_devolver: (v: number) => `Sobra ${formatarReais(v)} a devolver.`,
  a_completar: (v: number) => `Faltam ${formatarReais(v)} a completar.`,
  zerado: () => 'Os gastos fecham com o valor entregue.',
} as const;

/** O que o acerto vai fazer, mostrado junto do botão antes do clique. */
const ACERTO = {
  a_devolver: (v: number) => `A devolver ${formatarReais(v)}: entra na conta escolhida.`,
  a_completar: (v: number) => `A completar ${formatarReais(v)}: sai da conta escolhida.`,
  zerado: () => 'Nada a devolver nem a completar: o acerto só fecha o adiantamento.',
} as const;

export default async function PaginaAdiantamento({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await exigirModulo('financeiro');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await situacaoDoAdiantamento(db(), acesso, id).catch((e: unknown) => {
    if (e instanceof Error && e.message === 'Adiantamento não encontrado.') notFound();
    throw e;
  });
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const gastos = await gastosDoAdiantamento(db(), acesso, id);
  const hoje = hojeEmSaoPaulo();
  const [categorias, contas, caixas] = podeEditar && !s.acertado ? await Promise.all([listarCategorias(db(), acesso), listarContas(db(), acesso), listarCaixas(db(), acesso)]) : [[], [], []];
  const caixaDoAdiantamento = s.caixaId;
  const contasDoCaixa = contas.filter((c) => c.caixaId === caixaDoAdiantamento);
  const escopoCategoria = caixas.find((c) => c.id === caixaDoAdiantamento)?.tipo === 'pessoal_pf' ? 'pf' : 'pj';
  const despesas = categorias.filter((c) => c.tipo === 'despesa' && c.escopo === escopoCategoria);

  return (
    <>
      <p className="mb-2">
        <Link href="/financeiro/adiantamentos" className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ Adiantamentos
        </Link>
      </p>
      <CabecalhoPagina titulo={s.pessoaNome} ajuda={`${s.descricao} · entregue em ${dataBR(s.data)}`} />
      <section className="painel mb-6 max-w-3xl" aria-label="Saldo">
        <dl className="grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-texto-suave">Entregue</dt>
            <dd className="tabular-nums text-lg font-semibold">{formatarReais(s.valorCentavos)}</dd>
          </div>
          <div>
            <dt className="text-sm text-texto-suave">Gastos</dt>
            <dd className="tabular-nums text-lg font-semibold">{formatarReais(s.gastoCentavos)}</dd>
          </div>
          <div>
            <dt className="text-sm text-texto-suave">{s.saldoCentavos < 0 ? 'A completar' : 'A devolver'}</dt>
            <dd className="tabular-nums text-lg font-semibold">{formatarReais(Math.abs(s.saldoCentavos))}</dd>
          </div>
        </dl>
        <p className="mt-3 font-semibold">
          {RESUMO[s.situacao](Math.abs(s.saldoCentavos))}
          {s.acertado ? ' Adiantamento acertado.' : ''}
        </p>
      </section>

      <section className="mb-6 max-w-3xl" aria-label="Gastos">
        <h2 className="mb-2 text-lg font-bold">Gastos</h2>
        {gastos.length === 0 ? (
          <p className="painel text-texto-suave">Nenhum gasto lançado ainda.</p>
        ) : (
          <ul className="grid gap-2">
            {gastos.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 rounded-lg border border-borda px-3 py-2">
                <span className="min-w-0 truncate">
                  {g.descricao} <span className="text-sm text-texto-suave">· {dataBR(g.data)}</span>
                </span>
                <span className="tabular-nums">{formatarReais(g.valorCentavos)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {podeEditar && !s.acertado && (
        <div className="grid max-w-3xl gap-6">
          <section className="painel" aria-label="Lançar gasto">
            <h2 className="text-lg font-bold">Lançar gasto</h2>
            <Formulario acao={lancarGastoAcao} rotulo="Lançar gasto" rotuloEnviando="Lançando…" className="mt-3 grid gap-4">
              <input type="hidden" name="adiantamentoId" value={id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="rotulo">Descrição</span>
                  <input name="descricao" required className="campo" />
                </label>
                <label className="block">
                  <span className="rotulo">Categoria</span>
                  <select name="categoriaId" required defaultValue="" className="campo">
                    <option value="" disabled>
                      Escolha a categoria
                    </option>
                    {despesas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="rotulo">Valor</span>
                  <input name="valor" inputMode="decimal" required className="campo" placeholder="0,00" />
                </label>
                <label className="block">
                  <span className="rotulo">Data</span>
                  <input name="data" type="date" defaultValue={hoje} required className="campo" />
                </label>
              </div>
            </Formulario>
          </section>

          <section className="painel" aria-label="Acertar adiantamento">
            <h2 className="text-lg font-bold">Acertar adiantamento</h2>
            <p className="mt-1 text-texto-suave">
              Depois do acerto não entram mais gastos. Se sobrou dinheiro, ele volta para a conta; se faltou, o complemento sai da conta.
            </p>
            <Formulario acao={acertarAdiantamentoAcao} rotulo="Acertar adiantamento" rotuloEnviando="Acertando…" variante="secundario" limparAoSalvar={false} className="mt-3 grid gap-4">
              <input type="hidden" name="adiantamentoId" value={id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="rotulo">Data do acerto</span>
                  <input name="data" type="date" defaultValue={hoje} required className="campo" />
                </label>
                <label className="block">
                  <span className="rotulo">Conta do acerto</span>
                  <select name="contaId" required defaultValue="" className="campo">
                    <option value="" disabled>
                      Escolha a conta
                    </option>
                    {contasDoCaixa.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.apelido}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="font-semibold tabular-nums">{ACERTO[s.situacao](Math.abs(s.saldoCentavos))}</p>
            </Formulario>
          </section>
        </div>
      )}
    </>
  );
}
