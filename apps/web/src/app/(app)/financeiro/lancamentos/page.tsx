import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { hojeEmSaoPaulo, listarCaixas, listarLancamentos, type FiltrosLancamento, type StatusExibido } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR, mesDaUrl } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { NOMES_TIPO, SeletorMes, SeloStatus, Valor } from '../componentes';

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
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const todos = um(sp.mes) === 'todos';
  const mes = mesDaUrl(todos ? undefined : sp.mes, hoje);
  const caixaId = um(sp.caixa);
  const tipo = um(sp.tipo);
  const status = um(sp.status);
  const busca = um(sp.busca).slice(0, 80);
  const faturaId = /^[0-9a-f-]{36}$/.test(um(sp.fatura)) ? um(sp.fatura) : '';

  const filtros: FiltrosLancamento = {
    faturaId: faturaId || undefined,
    mes: todos ? undefined : mes,
    caixaId: /^[0-9a-f-]{36}$/.test(caixaId) ? caixaId : undefined,
    tipo: (TIPOS as readonly string[]).includes(tipo) ? (tipo as FiltrosLancamento['tipo']) : undefined,
    status: STATUS.some((s) => s.valor === status) ? (status as StatusExibido) : undefined,
    busca: busca || undefined,
    hoje,
  };
  const [lista, caixas] = await Promise.all([listarLancamentos(db(), acesso, filtros), listarCaixas(db(), acesso)]);
  const outros = Object.fromEntries(
    Object.entries({ caixa: caixaId, tipo, status, busca, fatura: faturaId }).filter(([, v]) => v),
  ) as Record<string, string>;

  const entradas = lista
    .filter((l) => l.tipo === 'receita' && l.status !== 'cancelado')
    .reduce((s, l) => s + (l.valorCentavos ?? 0), 0);
  const despesas = lista
    .filter((l) => l.tipo === 'despesa' && l.status !== 'cancelado')
    .reduce((s, l) => s + (l.valorCentavos ?? 0), 0);

  return (
    <>
      <CabecalhoPagina
        titulo="Lançamentos"
        ajuda="Tudo o que entra e sai, pelo mês de competência. Nada é apagado: o que foi cancelado continua aqui, com o motivo."
        acao={
          tem(acesso, 'financeiro', 'editar') && (
            <Link href="/financeiro/novo" className="botao-principal w-full sm:w-auto">
              Novo lançamento
            </Link>
          )
        }
      />

      <form className="painel mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" role="search" aria-label="Filtrar lançamentos">
        <input type="hidden" name="mes" value={todos ? 'todos' : mes.slice(0, 7)} />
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
            <Link href={`/financeiro/lancamentos?mes=${todos ? 'todos' : mes.slice(0, 7)}`} className="botao-secundario">
              Limpar filtros
            </Link>
          )}
        </div>
      </form>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {todos ? (
          <p className="font-semibold">
            Todos os meses ·{' '}
            <Link href={`/financeiro/lancamentos?${new URLSearchParams(outros)}`} className="underline">
              voltar ao mês atual
            </Link>
          </p>
        ) : (
          <SeletorMes mes={mes} caminho="/financeiro/lancamentos" outros={outros} />
        )}
        <p className="text-sm text-texto-suave">
          Receitas <Valor centavos={entradas} className="font-semibold text-texto" /> · Despesas{' '}
          <Valor centavos={despesas} className="font-semibold text-texto" />
        </p>
      </div>

      {lista.length === 0 ? (
        <p className="painel text-texto-suave">Nenhum lançamento com esses filtros.</p>
      ) : (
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
              <li key={l.id}>
                <Link
                  href={`/financeiro/lancamentos/${l.id}`}
                  className="grid gap-1 px-4 py-3 hover:bg-superficie-2 sm:grid-cols-[6rem_1fr_auto] sm:items-center sm:gap-4"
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
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
