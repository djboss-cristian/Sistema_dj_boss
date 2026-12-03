import type { Metadata } from 'next';
import Link from 'next/link';
import { ehAdministrador, tem } from '@djboss/core';
import { listarClientes, listarEtiquetas } from '@djboss/crm';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { AbasCrm, BarraCompletude, Etiqueta } from './componentes';

export const metadata: Metadata = { title: 'CRM' };

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function PaginaCrm({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('crm');
  const sp = await searchParams;
  const termo = um(sp.busca).slice(0, 80);
  const cidade = um(sp.cidade).slice(0, 100);
  const uf = um(sp.uf).slice(0, 2);
  const etiquetaId = /^[0-9a-f-]{36}$/.test(um(sp.etiqueta)) ? um(sp.etiqueta) : '';
  const incompletos = um(sp.incompletos) === '1';
  const admin = ehAdministrador(acesso);
  const editar = tem(acesso, 'crm', 'editar');

  const [lista, grupos] = await Promise.all([
    listarClientes(db(), acesso, { termo, cidade, uf, etiquetaId: etiquetaId || undefined, incompletos }),
    listarEtiquetas(db(), acesso),
  ]);
  const filtrando = Boolean(termo || cidade || uf || etiquetaId || incompletos);

  return (
    <>
      <CabecalhoPagina
        titulo="CRM"
        ajuda={
          admin
            ? 'Todos os clientes e casas, de todas as carteiras. Cliente repetido fica com quem cadastrou primeiro.'
            : 'Os clientes e casas da sua carteira. Só você e o administrador veem.'
        }
        acao={
          editar && (
            <div className="flex flex-wrap gap-2">
              <Link href="/crm/novo" className="botao-principal w-full sm:w-auto">
                Novo cliente
              </Link>
              <Link href="/crm/importar" className="botao-secundario w-full sm:w-auto">
                Importar planilha
              </Link>
              <Link href="/crm/etiquetas" className="botao-secundario w-full sm:w-auto">
                Etiquetas
              </Link>
            </div>
          )
        }
      />

      <AbasCrm atual="/crm" />

      <form className="painel mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_5rem_1.5fr]" role="search" aria-label="Filtrar clientes">
        <label className="block">
          <span className="rotulo">Buscar</span>
          <input name="busca" defaultValue={termo} className="campo" placeholder="Nome, nome fantasia ou razão social" />
        </label>
        <label className="block">
          <span className="rotulo">Cidade</span>
          <input name="cidade" defaultValue={cidade} className="campo" />
        </label>
        <label className="block">
          <span className="rotulo">UF</span>
          <input name="uf" defaultValue={uf} maxLength={2} className="campo uppercase" />
        </label>
        <label className="block">
          <span className="rotulo">Etiqueta</span>
          <select name="etiqueta" defaultValue={etiquetaId} className="campo">
            <option value="">Todas</option>
            {grupos
              .filter((g) => g.etiquetas.length)
              .map((g) => (
                <optgroup key={g.grupo} label={g.titulo}>
                  {g.etiquetas.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nome}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="incompletos" value="1" defaultChecked={incompletos} className="size-5" />
            <span>Só cadastros incompletos (importados)</span>
          </label>
          <button type="submit" className="botao-secundario">
            Filtrar
          </button>
          {filtrando && (
            <Link href="/crm" className="botao-secundario">
              Limpar filtros
            </Link>
          )}
        </div>
      </form>

      <p className="mb-2 text-sm text-texto-suave">
        {lista.length === 1 ? '1 cliente' : `${lista.length} clientes`}
        {lista.length === 500 && ' (mostrando os 500 primeiros; use a busca para achar os demais)'}
      </p>

      {lista.length === 0 ? (
        <div className="painel">
          <p className="font-semibold">{filtrando ? 'Nenhum cliente com esses filtros.' : 'Nenhum cliente ainda.'}</p>
          {!filtrando && editar && (
            <p className="mt-1 text-texto-suave">
              Cadastre o primeiro em <Link href="/crm/novo" className="underline">Novo cliente</Link> ou traga uma lista em{' '}
              <Link href="/crm/importar" className="underline">Importar planilha</Link>.
            </p>
          )}
        </div>
      ) : (
        <ul className="painel divide-y divide-borda overflow-hidden p-0">
          {lista.map((c) => (
            <li key={c.id}>
              <Link href={`/crm/${c.id}`} className="grid gap-2 px-4 py-3 hover:bg-superficie-2 sm:grid-cols-[1fr_12rem] sm:items-center sm:gap-4">
                <span className="min-w-0">
                  <span className="block font-semibold">
                    {c.nome}
                    {c.fantasia && c.fantasia !== c.nome && <span className="font-normal text-texto-suave"> ({c.fantasia})</span>}
                  </span>
                  <span className="block text-sm text-texto-suave">
                    {[c.cidade && `${c.cidade}${c.uf ? `/${c.uf}` : ''}`, admin && `Carteira: ${c.carteiraNome}`, c.cadastroIncompleto && 'Cadastro incompleto']
                      .filter(Boolean)
                      .join(' · ') || 'Sem cidade'}
                  </span>
                  {c.etiquetas.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {c.etiquetas.map((e) => (
                        <Etiqueta key={e.nome} nome={e.nome} cor={e.cor} />
                      ))}
                    </span>
                  )}
                </span>
                <BarraCompletude percentual={c.percentual} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
