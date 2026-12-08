import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { showsParaLancamento } from '@djboss/eventos';
import {
  formatarReais,
  hojeEmSaoPaulo,
  listarAdiantamentos,
  listarCaixas,
  listarCentrosCusto,
  listarContas,
  pessoasParaPagoPor,
  tiposDoEscopo,
} from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { criarAdiantamentoAcao } from './acoes';

export const metadata: Metadata = { title: 'Adiantamentos' };

const ETIQUETA = { a_devolver: 'A devolver', a_completar: 'A completar', zerado: 'Sem diferença' } as const;

export default async function PaginaAdiantamentos() {
  const acesso = await exigirModulo('financeiro');
  const escopo = await escopoAtual();
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const hoje = hojeEmSaoPaulo();
  const lista = await listarAdiantamentos(db(), acesso, escopo);
  const [caixas, contas, pessoas, shows, centros] = podeEditar
    ? await Promise.all([
        listarCaixas(db(), acesso),
        listarContas(db(), acesso),
        pessoasParaPagoPor(db(), acesso),
        showsParaLancamento(db(), acesso, hoje),
        listarCentrosCusto(db(), acesso),
      ])
    : [[], [], [], [], []];
  const caixasDoEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const contasDoEscopo = contas.filter((c) => caixasDoEscopo.has(c.caixaId));

  return (
    <>
      <CabecalhoPagina
        titulo={`Adiantamentos · ${escopo.toUpperCase()}`}
        ajuda="Dinheiro entregue a uma pessoa para gastar em viagem. A entrega não é despesa: o custo são os gastos lançados. No fim, a sobra volta (a devolver) ou a diferença é paga (a completar)."
      />
      {lista.length === 0 ? (
        <div className="painel mb-6 max-w-prose">
          <p className="font-semibold">Nenhum adiantamento.</p>
          <p className="mt-1 text-texto-suave">Quando você entregar dinheiro para uma viagem, registre aqui.</p>
        </div>
      ) : (
        <ul className="mb-6 grid max-w-3xl gap-3">
          {lista.map((a) => (
            <li key={a.id}>
              <Link href={`/financeiro/adiantamentos/${a.id}`} className="painel flex flex-wrap items-center justify-between gap-3 hover:border-couro">
                <span className="min-w-0">
                  <span className="block font-semibold">{a.pessoaNome}</span>
                  <span className="block truncate text-sm text-texto-suave">
                    {a.descricao} · {dataBR(a.data)} · entregue {formatarReais(a.valorCentavos)}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block tabular-nums font-semibold">{formatarReais(Math.abs(a.saldoCentavos))}</span>
                  <span className="block text-sm text-texto-suave">
                    {ETIQUETA[a.situacao]}
                    {a.acertado ? ' · acertado' : ''}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {podeEditar && (
        <section className="painel max-w-3xl" aria-label="Novo adiantamento">
          <h2 className="text-lg font-bold">Novo adiantamento</h2>
          <Formulario acao={criarAdiantamentoAcao} rotulo="Registrar adiantamento" rotuloEnviando="Registrando…" className="mt-3 grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="rotulo">Pessoa</span>
                <select name="pessoaId" required defaultValue="" className="campo">
                  <option value="" disabled>
                    Escolha a pessoa
                  </option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="rotulo">Descrição</span>
                <input name="descricao" required className="campo" placeholder="Ex.: Viagem para o show em Goiânia" />
              </label>
              <label className="block">
                <span className="rotulo">Valor entregue</span>
                <input name="valor" inputMode="decimal" required className="campo" placeholder="0,00" />
              </label>
              <label className="block">
                <span className="rotulo">Data da entrega</span>
                <input name="data" type="date" defaultValue={hoje} required className="campo" />
              </label>
              <label className="block">
                <span className="rotulo">Conta de onde saiu</span>
                <select name="contaId" required defaultValue="" className="campo">
                  <option value="" disabled>
                    Escolha a conta
                  </option>
                  {contasDoEscopo.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.apelido}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="rotulo">Show ou centro de custo</span>
                <select name="destino" defaultValue="" className="campo">
                  <option value="">Nenhum</option>
                  {shows.length > 0 && (
                    <optgroup label="Shows">
                      {shows.map((s) => (
                        <option key={s.id} value={`evento:${s.id}`}>
                          {s.rotulo}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {centros.length > 0 && (
                    <optgroup label="Centros de custo">
                      {centros.map((c) => (
                        <option key={c.id} value={`centro:${c.id}`}>
                          {c.nome}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            </div>
          </Formulario>
        </section>
      )}
    </>
  );
}
