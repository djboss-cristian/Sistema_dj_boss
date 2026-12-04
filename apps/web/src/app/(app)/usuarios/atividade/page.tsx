import type { Metadata } from 'next';
import Link from 'next/link';
import { NOMES_MODULO, dataHora, listarAtividade, listarUsuarios, type AreaAtividade } from '@djboss/core';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirAdministradorOu404 } from '@/lib/sessao';

export const metadata: Metadata = { title: 'Atividade' };

const AREAS: { valor: AreaAtividade; texto: string }[] = [
  { valor: 'financeiro', texto: NOMES_MODULO.financeiro },
  { valor: 'crm', texto: NOMES_MODULO.crm },
  { valor: 'eventos', texto: NOMES_MODULO.eventos },
  { valor: 'producao', texto: NOMES_MODULO.producao },
  { valor: 'acessos', texto: 'Acessos' },
];
const VERBO = { entrou: 'entrou', criou: 'criou', editou: 'editou', apagou: 'apagou', restaurou: 'restaurou', exportou: 'exportou' };
const dataReal = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && (() => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  })();

const dia = (d: Date) => d.toISOString().slice(0, 10);
const valor = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');

export default async function PaginaAtividade({ searchParams }: PageProps<'/usuarios/atividade'>) {
  const acesso = await exigirAdministradorOu404();
  const q = await searchParams;

  const hoje = new Date();
  const deInformado = dataReal(valor(q.de)) ? valor(q.de) : dia(new Date(hoje.getTime() - 6 * 86_400_000));
  const ateInformado = dataReal(valor(q.ate)) ? valor(q.ate) : dia(hoje);
  const [de, ate] = deInformado <= ateInformado ? [deInformado, ateInformado] : [ateInformado, deInformado];
  const usuarioId = valor(q.pessoa);
  const area = AREAS.find((a) => a.valor === valor(q.area))?.valor;
  const pagina = Math.max(0, Number.parseInt(valor(q.pagina), 10) || 0);

  const [pessoas, { itens, temMais }] = await Promise.all([
    listarUsuarios(db(), acesso),
    listarAtividade(db(), acesso, { usuarioId: usuarioId || undefined, area, de, ate, pagina }),
  ]);

  const ligacao = (p: number) => {
    const params = new URLSearchParams({ de, ate, pagina: String(p) });
    if (usuarioId) params.set('pessoa', usuarioId);
    if (area) params.set('area', area);
    return `/usuarios/atividade?${params}`;
  };

  return (
    <>
      <CabecalhoPagina
        titulo="Atividade"
        ajuda="Quem fez o quê e quando. Mostra o que mudou, nunca os valores. Por padrão, os últimos 7 dias."
        acao={
          <Link href="/usuarios" className="botao-secundario">
            Voltar aos usuários
          </Link>
        }
      />

      <form method="get" className="painel mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
        <label>
          <span className="rotulo">Pessoa</span>
          <select name="pessoa" defaultValue={usuarioId} className="campo">
            <option value="">Todas</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="rotulo">Área</span>
          <select name="area" defaultValue={area ?? ''} className="campo">
            <option value="">Todas</option>
            {AREAS.map((a) => (
              <option key={a.valor} value={a.valor}>
                {a.texto}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="rotulo">De</span>
          <input type="date" name="de" defaultValue={de} className="campo" />
        </label>
        <label>
          <span className="rotulo">Até</span>
          <input type="date" name="ate" defaultValue={ate} className="campo" />
        </label>
        <button type="submit" className="botao-principal">
          Filtrar
        </button>
      </form>

      {itens.length === 0 ? (
        <p className="painel">Nenhuma atividade neste período.</p>
      ) : (
        <ul className="painel divide-y divide-borda">
          {itens.map((i, n) => (
            <li key={n} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
              <span>
                <span className="font-semibold">{i.quem}</span> {VERBO[i.acao]} <span className="font-semibold">{i.oQue}</span>
              </span>
              <span className="text-sm text-texto-suave">{dataHora(i.quando)}</span>
            </li>
          ))}
        </ul>
      )}

      {(pagina > 0 || temMais) && (
        <nav className="mt-4 flex justify-between gap-3" aria-label="Páginas">
          {pagina > 0 ? (
            <Link href={ligacao(pagina - 1)} className="botao-secundario">
              Mais recentes
            </Link>
          ) : (
            <span />
          )}
          {temMais && (
            <Link href={ligacao(pagina + 1)} className="botao-secundario">
              Mais antigas
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
