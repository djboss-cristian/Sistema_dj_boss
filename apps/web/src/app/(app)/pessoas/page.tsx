import type { Metadata } from 'next';
import Link from 'next/link';
import { ehAdministrador, listarGrupos, listarPessoas, tem, type Acesso } from '@djboss/core';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { ChipAcesso, ChipFicha, MoverPara } from './componentes';

export const metadata: Metadata = { title: 'Pessoas' };

export default async function PaginaPessoas({ searchParams }: { searchParams: Promise<{ grupo?: string; q?: string }> }) {
  const acesso = await exigirModulo('producao');
  const { grupo = 'todos', q = '' } = await searchParams;
  const editar = ehAdministrador(acesso) || tem(acesso, 'producao', 'editar');
  const [grupos, todas] = await Promise.all([listarGrupos(db(), acesso), listarPessoas(db(), acesso, { busca: q })]);

  const semGrupo = todas.filter((p) => !p.grupoId);
  const abas = [
    { chave: 'todos', nome: 'Todos', total: todas.length },
    ...grupos.map((g) => ({ chave: g.id, nome: g.nome, total: todas.filter((p) => p.grupoId === g.id).length })),
    ...(semGrupo.length > 0 ? [{ chave: 'sem', nome: 'Sem grupo', total: semGrupo.length }] : []),
  ];
  const lista = grupo === 'todos' ? todas : grupo === 'sem' ? semGrupo : todas.filter((p) => p.grupoId === grupo);
  const href = (chave: string) => {
    const par = new URLSearchParams();
    if (chave !== 'todos') par.set('grupo', chave);
    if (q) par.set('q', q);
    const s = par.toString();
    return s ? `/pessoas?${s}` : '/pessoas';
  };
  const nomeGrupo = (id: string | null) => grupos.find((g) => g.id === id)?.nome ?? 'Sem grupo';

  return (
    <>
      <CabecalhoPagina
        titulo="Pessoas"
        ajuda="Equipe e músicos, por grupo. Abra a ficha para completar os dados."
        acao={
          editar && (
            <Link href="/pessoas/nova" className="botao-principal">
              Nova pessoa
            </Link>
          )
        }
      />

      <form action="/pessoas" method="get" role="search" className="mb-4 flex flex-wrap items-end gap-2">
        {grupo !== 'todos' && <input type="hidden" name="grupo" value={grupo} />}
        <label className="block min-w-0 flex-1">
          <span className="rotulo">Buscar por nome</span>
          <input type="search" name="q" defaultValue={q} className="campo" placeholder="Nome ou nome artístico" />
        </label>
        <button type="submit" className="botao-secundario">
          Buscar
        </button>
      </form>

      <nav aria-label="Grupos" className="mb-4">
        <ul className="flex gap-1 overflow-x-auto pb-1">
          {abas.map((a) => (
            <li key={a.chave} className="shrink-0">
              <Link
                href={href(a.chave)}
                aria-current={grupo === a.chave ? 'page' : undefined}
                className="flex min-h-11 items-center gap-2 rounded-full px-3.5 text-[0.95rem] font-semibold text-texto-suave hover:bg-superficie-2/80 hover:text-texto aria-[current=page]:bg-acento-suave aria-[current=page]:text-acento"
              >
                {a.nome}
                <span className="rounded-full bg-superficie-2 px-2 text-xs">{a.total}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {lista.length === 0 ? (
        <div className="painel py-10 text-center">
          <p className="text-lg font-semibold">{q ? 'Ninguém com esse nome.' : 'Nenhuma pessoa neste grupo ainda.'}</p>
          {editar && !q && (
            <Link href="/pessoas/nova" className="botao-secundario mt-4">
              Cadastrar a primeira
            </Link>
          )}
        </div>
      ) : (
        <ul className="grid gap-3">
          {lista.map((p) => (
            <li key={p.id} className="painel">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/pessoas/${p.id}`} className="text-lg font-semibold hover:text-acento">
                    {p.nomeArtistico || p.nomeCompleto}
                  </Link>
                  <p className="text-sm text-texto-suave">
                    {[p.nomeArtistico ? p.nomeCompleto : null, p.funcao, nomeGrupo(p.grupoId)].filter(Boolean).join(' · ')}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <ChipAcesso temAcesso={p.temAcesso} />
                    <ChipFicha faltando={p.faltando} />
                  </div>
                </div>
                {editar && <MoverPara id={p.id} grupoId={p.grupoId} grupos={grupos} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
