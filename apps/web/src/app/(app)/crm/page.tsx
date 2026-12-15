import type { Metadata } from 'next';
import Link from 'next/link';
import { ehAdministrador, tem } from '@djboss/core';
import { DIAS_SEMANA, listarClientes, listarEtiquetas, listarFiltros, type CriteriosFiltro } from '@djboss/crm';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { apagarFiltroAcao, salvarFiltroAcao } from './acoes';
import { AbasCrm, BarraCompletude, Etiqueta } from './componentes';

export const metadata: Metadata = { title: 'CRM' };

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const ehId = (v: string) => /^[0-9a-f-]{36}$/.test(v);

/** Critérios de um filtro salvo como endereço da lista. */
function enderecoDoFiltro(c: CriteriosFiltro): string {
  const p = new URLSearchParams();
  if (c.termo) p.set('busca', c.termo);
  if (c.cidade) p.set('cidade', c.cidade);
  if (c.uf) p.set('uf', c.uf);
  if (c.etiquetaId) p.set('etiqueta', c.etiquetaId);
  if (c.estagioId) p.set('estagio', c.estagioId);
  if (c.dia) p.set('dia', c.dia);
  if (c.semShowMeses) p.set('semShow', String(c.semShowMeses));
  if (c.incompletos) p.set('incompletos', '1');
  const q = p.toString();
  return q ? `/crm?${q}` : '/crm';
}

export default async function PaginaCrm({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('crm');
  const sp = await searchParams;
  const termo = um(sp.busca).slice(0, 80);
  const cidade = um(sp.cidade).slice(0, 100);
  const uf = um(sp.uf).slice(0, 2).toUpperCase();
  const etiquetaId = ehId(um(sp.etiqueta)) ? um(sp.etiqueta) : '';
  const estagioId = ehId(um(sp.estagio)) ? um(sp.estagio) : '';
  const dia = DIAS_SEMANA.some((d) => d.valor === um(sp.dia)) ? um(sp.dia) : '';
  const semShowNum = Number(um(sp.semShow));
  const semShow = Number.isInteger(semShowNum) && semShowNum >= 1 && semShowNum <= 120 ? semShowNum : 0;
  const incompletos = um(sp.incompletos) === '1';
  const admin = ehAdministrador(acesso);
  const editar = tem(acesso, 'crm', 'editar');

  const [lista, grupos, filtros] = await Promise.all([
    listarClientes(db(), acesso, {
      termo,
      cidade,
      uf,
      etiquetaId: etiquetaId || undefined,
      estagioId: estagioId || undefined,
      dia: dia || undefined,
      semShowMeses: semShow || undefined,
      incompletos,
    }),
    listarEtiquetas(db(), acesso),
    listarFiltros(db(), acesso),
  ]);
  const estagios = grupos.find((g) => g.grupo === 'estagio')?.etiquetas ?? [];
  const filtrando = Boolean(termo || cidade || uf || etiquetaId || estagioId || dia || semShow || incompletos);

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

      {filtros.length > 0 && (
        <nav aria-label="Filtros salvos" className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-texto-suave">Meus filtros:</span>
          {filtros.map((f) => (
            <Link key={f.id} href={enderecoDoFiltro(f.criterios)} className="chip">
              {f.nome}
            </Link>
          ))}
        </nav>
      )}

      <form className="painel mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="search" aria-label="Filtrar clientes">
        <label className="block sm:col-span-2">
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
          <span className="rotulo">Abre no dia</span>
          <select name="dia" defaultValue={dia} className="campo">
            <option value="">Qualquer dia</option>
            {DIAS_SEMANA.map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.texto}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Sem show há (meses)</span>
          <input name="semShow" defaultValue={semShow || ''} inputMode="numeric" className="campo" placeholder="Ex.: 6" />
        </label>
        <label className="block">
          <span className="rotulo">Estágio</span>
          <select name="estagio" defaultValue={estagioId} className="campo">
            <option value="">Todos</option>
            {estagios.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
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
        <p className="ajuda sm:col-span-2 lg:col-span-4">
          &quot;Sem show há&quot; conta só shows confirmados, inclusive os já marcados para frente. Quem nunca teve show entra.
        </p>
      </form>

      {filtrando && (
        <details className="painel mb-4">
          <summary className="cursor-pointer font-semibold">Salvar este filtro</summary>
          <Formulario acao={salvarFiltroAcao} rotulo="Salvar filtro" className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
            <label className="block">
              <span className="rotulo">Nome do filtro</span>
              <input name="nome" required maxLength={80} className="campo" placeholder="Ex.: Paraná, sem show há 6 meses" />
            </label>
            <input type="hidden" name="busca" value={termo} />
            <input type="hidden" name="cidade" value={cidade} />
            <input type="hidden" name="uf" value={uf} />
            <input type="hidden" name="etiqueta" value={etiquetaId} />
            <input type="hidden" name="estagio" value={estagioId} />
            <input type="hidden" name="dia" value={dia} />
            <input type="hidden" name="semShow" value={semShow || ''} />
            <input type="hidden" name="incompletos" value={incompletos ? '1' : ''} />
          </Formulario>
        </details>
      )}

      {filtros.length > 0 && (
        <details className="mb-4">
          <summary className="cursor-pointer text-sm font-semibold text-texto-suave">Apagar filtros salvos</summary>
          <ul className="mt-2 grid gap-2">
            {filtros.map((f) => (
              <li key={f.id} className="painel flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-semibold">{f.nome}</span>
                <Formulario acao={apagarFiltroAcao} rotulo="Apagar" variante="perigo" className="grid">
                  <input type="hidden" name="id" value={f.id} />
                </Formulario>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="mb-2 text-sm text-texto-suave">
        {lista.length === 1 ? '1 cliente' : `${lista.length} clientes`}
        {lista.length === 500 && ' (mostrando os 500 primeiros; use a busca para achar os demais)'}
      </p>

      {lista.length === 0 ? (
        <div className="estado-vazio">
          <p className="text-lg font-semibold">{filtrando ? 'Nenhum cliente com esses filtros.' : 'Nenhum cliente ainda.'}</p>
          <p className="mt-1 text-texto-suave">{filtrando ? 'Tente outro termo ou limpe os filtros.' : 'Cadastre o primeiro cliente para começar sua carteira.'}</p>
          {filtrando && (
            <Link href="/crm" className="botao-secundario mt-4">
              Limpar filtros
            </Link>
          )}
          {!filtrando && editar && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href="/crm/novo" className="botao-principal">
                Novo cliente
              </Link>
              <Link href="/crm/importar" className="botao-secundario">
                Importar planilha
              </Link>
            </div>
          )}
        </div>
      ) : (
        <ul className="painel divide-y divide-borda overflow-hidden p-0">
          {lista.map((c) => (
            <li key={c.id}>
              <Link href={`/crm/${c.id}`} className="grid gap-2 px-4 py-3 transition-colors hover:bg-superficie-2 sm:grid-cols-[1fr_12rem] sm:items-center sm:gap-4">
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
