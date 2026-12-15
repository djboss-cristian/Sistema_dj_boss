import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import {
  hojeEmSaoPaulo,
  listarCaixas,
  listarCategorias,
  listarCentrosCusto,
  listarLancamentos,
  parametrosDoPeriodo,
  periodoDaUrl,
  tiposDoEscopo,
  type FiltrosLancamento,
  type StatusExibido,
} from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { EdicaoEmLote } from './edicao-em-lote';
import { FiltroPeriodo, NOMES_TIPO, nomeDoPeriodo, SeloStatus, Valor } from '../componentes';

export const metadata: Metadata = { title: 'Lançamentos' };

const TIPOS = ['receita', 'despesa', 'transferencia', 'pagamento_fatura'] as const;
const STATUS: { valor: StatusExibido; texto: string }[] = [
  { valor: 'previsto', texto: 'Previsto' },
  { valor: 'atrasado', texto: 'Atrasado' },
  { valor: 'pendente_valor', texto: 'Pendente de valor' },
  { valor: 'pago', texto: 'Pago' },
  { valor: 'cancelado', texto: 'Cancelado' },
];

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function PaginaLancamentos({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const faturaPedida = /^[0-9a-f-]{36}$/.test(um(sp.fatura));
  // Compras de uma fatura: de qualquer mês, a menos que a pessoa escolha um período.
  const periodo = periodoDaUrl(faturaPedida && !sp.mes && !sp.periodo && !sp.p && !sp.de ? { periodo: 'tudo' } : sp, hoje);
  const caixaId = um(sp.caixa);
  const tipo = um(sp.tipo);
  const status = um(sp.status);
  const busca = um(sp.busca).slice(0, 80);
  const faturaId = /^[0-9a-f-]{36}$/.test(um(sp.fatura)) ? um(sp.fatura) : '';

  const filtros: FiltrosLancamento = {
    faturaId: faturaId || undefined,
    de: periodo.de ?? undefined,
    ate: periodo.ate ?? undefined,
    escopo,
    caixaId: /^[0-9a-f-]{36}$/.test(caixaId) ? caixaId : undefined,
    tipo: (TIPOS as readonly string[]).includes(tipo) ? (tipo as FiltrosLancamento['tipo']) : undefined,
    status: STATUS.some((s) => s.valor === status) ? (status as StatusExibido) : undefined,
    busca: busca || undefined,
    hoje,
  };
  const [lista, todosCaixas, categorias, centros] = await Promise.all([
    listarLancamentos(db(), acesso, filtros),
    listarCaixas(db(), acesso),
    podeEditar ? listarCategorias(db(), acesso) : [],
    podeEditar ? listarCentrosCusto(db(), acesso) : [],
  ]);
  const caixas = todosCaixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo));
  const outros = Object.fromEntries(
    Object.entries({ caixa: caixaId, tipo, status, busca, fatura: faturaId }).filter(([, v]) => v),
  ) as Record<string, string>;
  const doPeriodo = parametrosDoPeriodo(periodo);

  const entradas = lista
    .filter((l) => l.tipo === 'receita' && l.status !== 'cancelado')
    .reduce((s, l) => s + (l.valorCentavos ?? 0), 0);
  const despesas = lista
    .filter((l) => l.tipo === 'despesa' && l.status !== 'cancelado')
    .reduce((s, l) => s + (l.valorCentavos ?? 0), 0);

  const ListaComEdicao = ({ children }: { children: React.ReactNode }) =>
    podeEditar ? (
      <EdicaoEmLote
        hoje={hoje}
        categorias={categorias.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo as 'receita' | 'despesa', subcategorias: c.subcategorias }))}
        centros={centros.map((c) => ({ id: c.id, nome: c.nome }))}
      >
        {children}
      </EdicaoEmLote>
    ) : (
      <>{children}</>
    );

  return (
    <>
      <CabecalhoPagina
        titulo={`Lançamentos · ${escopo.toUpperCase()}`}
        ajuda="Tudo o que entra e sai deste caixa, pelo mês de competência. Nada é apagado: o que foi cancelado continua aqui, com o motivo."
      />

      <FiltroPeriodo caminho="/financeiro/lancamentos" periodo={periodo} hoje={hoje} outros={outros} />

      <form className="painel mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" role="search" aria-label="Filtrar lançamentos">
        {Object.entries(doPeriodo).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {faturaId && <input type="hidden" name="fatura" value={faturaId} />}
        <label className="block lg:col-span-2">
          <span className="rotulo">Buscar na descrição</span>
          <input name="busca" defaultValue={busca} className="campo" placeholder="Ex.: combustível" />
        </label>
        <label className="block">
          <span className="rotulo">Caixa</span>
          <select name="caixa" defaultValue={caixaId} className="campo">
            <option value="">Todos</option>
            {caixas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Tipo</span>
          <select name="tipo" defaultValue={tipo} className="campo">
            <option value="">Todos</option>
            {TIPOS.map((t) => (
              <option key={t} value={t}>
                {NOMES_TIPO[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Situação</span>
          <select name="status" defaultValue={status} className="campo">
            <option value="">Todas</option>
            {STATUS.map((s) => (
              <option key={s.valor} value={s.valor}>
                {s.texto}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-5">
          <button type="submit" className="botao-secundario">
            Filtrar
          </button>
          {Object.keys(outros).length > 0 && (
            <Link href={`/financeiro/lancamentos?${new URLSearchParams(doPeriodo)}`} className="botao-secundario">
              Limpar filtros
            </Link>
          )}
        </div>
      </form>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold">{nomeDoPeriodo(periodo)}</p>
        <p className="text-sm text-texto-suave">
          Receitas <Valor centavos={entradas} className="font-semibold text-texto" /> · Despesas{' '}
          <Valor centavos={despesas} className="font-semibold text-texto" />
        </p>
      </div>

      {lista.length === 0 ? (
        <div className="estado-vazio">
          <p className="text-lg font-semibold">Nenhum lançamento com esses filtros.</p>
          <p className="mt-1 text-texto-suave">Mude o período ou limpe os filtros para ver mais resultados.</p>
        </div>
      ) : (
        <ListaComEdicao>
        <ul className="painel divide-y divide-borda overflow-hidden p-0">
          {lista.map((l) => {
            const sinal = l.tipo === 'receita' ? '+' : l.tipo === 'transferencia' ? undefined : '-';
            const detalhe = [
              NOMES_TIPO[l.tipo],
              l.categoriaNome,
              l.tipo === 'transferencia' ? `${l.caixaNome} → ${l.caixaDestinoNome}` : l.caixaNome,
              l.cartaoApelido && `Cartão ${l.cartaoApelido}`,
              l.parcelaTotal && `Parcela ${l.parcelaNumero}/${l.parcelaTotal}`,
            ].filter(Boolean);
            return (
              <li key={l.id} className="flex items-stretch">
                {podeEditar && (
                  <label className="flex shrink-0 items-center px-3" title="Selecionar para editar vários">
                    {(l.tipo === 'receita' || l.tipo === 'despesa') && !l.ajusteDeId ? (
                      <input type="checkbox" name="ids" value={l.id} className="h-5 w-5" aria-label={`Selecionar ${l.descricao}`} />
                    ) : (
                      <span className="inline-block h-5 w-5" aria-hidden />
                    )}
                  </label>
                )}
                <div className="min-w-0 flex-1">
                <Link
                  href={`/financeiro/lancamentos/${l.id}`}
                  className="grid gap-1 px-4 py-3 transition-colors hover:bg-superficie-2 sm:grid-cols-[6rem_1fr_auto] sm:items-center sm:gap-4"
                >
                  <span className="text-sm text-texto-suave">{dataBR(l.vencimento)}</span>
                  <span className="min-w-0">
                    <span className={`block font-semibold ${l.status === 'cancelado' ? 'text-cinza line-through' : ''}`}>{l.descricao}</span>
                    <span className="block truncate text-sm text-texto-suave">{detalhe.join(' · ')}</span>
                  </span>
                  <span className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1">
                    <Valor
                      centavos={l.valorCentavos}
                      sinal={sinal}
                      className={`font-semibold ${l.tipo === 'receita' ? 'text-verde' : ''}`}
                    />
                    <SeloStatus status={l.statusExibido} />
                  </span>
                </Link>
                {podeEditar && l.statusExibido === 'atrasado' && l.tipo === 'despesa' && !l.cartaoId && !l.ajusteDeId && (
                  <p className="px-4 pb-3 text-right">
                    <Link href={`/financeiro/lancamentos/${l.id}?juros=1#pagar-com-juros`} className="text-sm font-semibold underline">
                      Pagar com juros
                    </Link>
                  </p>
                )}
                </div>
              </li>
            );
          })}
        </ul>
        </ListaComEdicao>
      )}
    </>
  );
}
