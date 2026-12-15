import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { buscarDobras, RAIO_PADRAO_KM, showsParaDobra, situacaoDasCidades, type ResultadoDobra } from '@djboss/crm';
import type { ClasseMargem } from '@djboss/eventos';
import { hojeEmSaoPaulo, lerConfiguracao, paraCentavos } from '@djboss/financeiro';
import { veredito } from '@djboss/simulador';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { corrigirLocalizacaoAcao, localizarCidadesAcao } from '../acoes';
import { AbasCrm } from '../componentes';

export const metadata: Metadata = { title: 'Dobras' };

const COR: Record<ClasseMargem, string> = {
  vale: 'border-verde/60 bg-verde/10 text-verde',
  ressalva: 'border-amarelo/60 bg-amarelo/10 text-amarelo',
  nao_vale: 'border-vermelho/60 bg-vermelho/10 text-vermelho',
};
const porcentagem = (bp: number) => `${(bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const SITUACAO = { osm: 'Localizada', manual: 'Corrigida à mão', nao_achada: 'Não achada', pendente: 'Ainda não buscada' } as const;

export default async function PaginaDobras({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('crm');
  const sp = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const financeiro = tem(acesso, 'financeiro', 'ver');
  const editar = tem(acesso, 'crm', 'editar');

  const raioConfig = await lerConfiguracao(db(), 'crm_raio_dobra_km').catch(() => RAIO_PADRAO_KM);
  const raioPadrao = typeof raioConfig === 'number' ? raioConfig : RAIO_PADRAO_KM;
  const showId = /^[0-9a-f-]{36}$/.test(um(sp.show)) ? um(sp.show) : '';
  const raio = um(sp.raio) ? Number(um(sp.raio)) : raioPadrao;
  const semShow = um(sp.semShow) ? Number(um(sp.semShow)) : 6;
  const kmL = um(sp.kmL).slice(0, 6);
  const preco = um(sp.preco).slice(0, 12);

  const [shows, cidades] = await Promise.all([showsParaDobra(db(), acesso, hoje), situacaoDasCidades(db(), acesso)]);

  let resultado: ResultadoDobra | null = null;
  let erro = '';
  if (showId) {
    try {
      resultado = await buscarDobras(db(), acesso, showId, {
        raioKm: raio,
        semShowMeses: semShow,
        hoje,
        kmPorLitro: financeiro ? kmL : undefined,
        precoLitroCentavos: financeiro && preco ? paraCentavos(preco) : null,
      });
    } catch (e) {
      erro = e instanceof Error ? e.message : 'Não foi possível buscar agora.';
    }
  }

  const pendentes = cidades.filter((c) => c.situacao === 'pendente').length;
  const problemas = cidades.filter((c) => c.situacao === 'nao_achada' || c.situacao === 'pendente');

  return (
    <>
      <CabecalhoPagina
        titulo="Dobras"
        ajuda="A partir de um show confirmado, casas da sua carteira perto da cidade, abertas no dia e sem show recente. Distância em linha reta."
      />
      <AbasCrm atual="/crm/dobras" />

      <form className="painel mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Buscar dobra">
        <label className="block sm:col-span-2">
          <span className="rotulo">Show confirmado</span>
          <select name="show" defaultValue={showId} className="campo" required>
            <option value="">Escolha o show</option>
            {shows.map((s) => (
              <option key={s.id} value={s.id}>
                {dataBR(s.data)} · {s.nome} · {s.cidade}
                {s.uf ? `/${s.uf}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Raio (km)</span>
          <input name="raio" defaultValue={raio} inputMode="numeric" className="campo" />
        </label>
        <label className="block">
          <span className="rotulo">Sem show há (meses)</span>
          <input name="semShow" defaultValue={semShow} inputMode="numeric" className="campo" />
        </label>
        {financeiro && (
          <>
            <label className="block">
              <span className="rotulo">Consumo do carro (km/l)</span>
              <input name="kmL" defaultValue={kmL} inputMode="decimal" className="campo" placeholder="Ex.: 9,5" />
            </label>
            <label className="block">
              <span className="rotulo">Preço do litro (R$)</span>
              <input name="preco" defaultValue={preco} inputMode="decimal" className="campo" placeholder="Ex.: 6,29" />
            </label>
            <p className="ajuda sm:col-span-2 lg:col-span-2 lg:self-end">
              Com consumo e preço, cada casa ganha a margem do simulador (cachê do último show confirmado dela; deslocamento extra estimado em linha reta, ida e volta).
            </p>
          </>
        )}
        <div className="sm:col-span-2 lg:col-span-4">
          <button type="submit" className="botao-principal w-full sm:w-auto">
            Buscar casas
          </button>
        </div>
      </form>

      {shows.length === 0 && (
        <div className="estado-vazio mb-4">
          <p className="text-lg font-semibold">Nenhum show confirmado de hoje em diante para partir.</p>
          <p className="mt-1 text-texto-suave">Cadastre um show confirmado na agenda para usar a busca de dobras.</p>
        </div>
      )}
      {erro && <p className="painel mb-4 font-semibold text-vermelho">{erro}</p>}

      {resultado && (
        <section className="mb-6">
          <h2 className="mb-1 text-lg font-bold">
            Perto de {resultado.show.cidade}
            {resultado.show.uf ? `/${resultado.show.uf}` : ''} em {dataBR(resultado.show.data)} ({resultado.show.diaSemana})
          </h2>
          {!resultado.origemLocalizada && (
            <p className="mb-2 font-semibold text-amarelo">A cidade do show ainda não tem localização. Corrija à mão abaixo e busque de novo.</p>
          )}
          {financeiro && !resultado.margemCalculada && (
            <p className="ajuda mb-2">Informe consumo e preço do litro para ver a margem e o marcador de cada casa.</p>
          )}
          {resultado.casas.length === 0 ? (
        <div className="estado-vazio">
          <p className="text-lg font-semibold">Nenhuma casa com esses critérios dentro de {raio} km.</p>
          <p className="mt-1 text-texto-suave">Tente um raio maior, outro show ou baixe o número de meses sem show.</p>
        </div>
          ) : (
            <ul className="painel divide-y divide-borda overflow-hidden p-0">
              {resultado.casas.map((c) => (
                <li key={c.id}>
                  <Link href={`/crm/${c.id}`} className="grid gap-1 px-4 py-3 transition-colors hover:bg-superficie-2 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
                    <span className="min-w-0">
                      <span className="block font-semibold">{c.nome}</span>
                      <span className="block text-sm text-texto-suave">
                        {[
                          `${c.cidade}${c.uf ? `/${c.uf}` : ''}`,
                          `${c.distanciaKm} km`,
                          c.ultimoShow ? `último show em ${dataBR(c.ultimoShow)}` : 'nunca teve show',
                          !c.diasInformados && 'dias de funcionamento não informados',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      {c.cacheReferenciaCentavos != null && <Valor centavos={c.cacheReferenciaCentavos} className="text-sm text-texto-suave" />}
                      {c.classe && c.margemBp != null ? (
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-sm font-bold ${COR[c.classe]}`}>
                          {porcentagem(c.margemBp)} · {veredito(c.classe)}
                        </span>
                      ) : (
                        resultado.margemCalculada && <span className="text-sm text-texto-suave">sem cachê de referência</span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {resultado.semLocalizacao.length > 0 && (
            <div className="mt-3 painel">
              <p className="font-semibold">Sem localização ({resultado.semLocalizacao.length})</p>
              <p className="ajuda">Estas casas passariam nos filtros, mas a cidade ainda não tem localização.</p>
              <ul className="mt-1 text-sm">
                {resultado.semLocalizacao.map((c) => (
                  <li key={c.id}>
                    <Link href={`/crm/${c.id}`} className="underline">
                      {c.nome}
                    </Link>{' '}
                    <span className="text-texto-suave">{c.cidade ? `${c.cidade}${c.uf ? `/${c.uf}` : ''}` : 'sem cidade'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-1 text-lg font-bold">Localização das cidades</h2>
        <p className="ajuda mb-2">
          Para medir a distância, cada cidade é buscada uma vez no mapa público OpenStreetMap. Só o nome da cidade e a UF saem do sistema.
        </p>
        <div className="painel grid gap-4">
          <p>
            {cidades.length} {cidades.length === 1 ? 'cidade' : 'cidades'} na carteira · {pendentes} ainda não {pendentes === 1 ? 'buscada' : 'buscadas'} ·{' '}
            {cidades.filter((c) => c.situacao === 'nao_achada').length} não achadas
          </p>
          {editar && pendentes > 0 && (
            <Formulario acao={localizarCidadesAcao} rotulo="Localizar cidades" rotuloEnviando="Localizando (1 por segundo)…" variante="secundario">
              <p className="ajuda">Busca até 20 cidades por vez, uma por segundo.</p>
            </Formulario>
          )}
          {problemas.length > 0 && (
            <details>
              <summary className="cursor-pointer font-semibold">Cidades sem localização ({problemas.length})</summary>
              <ul className="mt-2 grid gap-1 text-sm">
                {problemas.map((c) => (
                  <li key={`${c.cidade}|${c.uf}`}>
                    {c.cidade}
                    {c.uf ? `/${c.uf}` : ''} · <span className="text-texto-suave">{SITUACAO[c.situacao]}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {editar && (
            <details>
              <summary className="cursor-pointer font-semibold">Corrigir uma cidade à mão</summary>
              <Formulario acao={corrigirLocalizacaoAcao} rotulo="Salvar localização" className="mt-3 grid gap-3 sm:grid-cols-[1fr_5rem_1fr] sm:items-end">
                <label className="block">
                  <span className="rotulo">Cidade</span>
                  <input name="cidade" required maxLength={100} className="campo" />
                </label>
                <label className="block">
                  <span className="rotulo">UF</span>
                  <input name="uf" maxLength={2} className="campo uppercase" />
                </label>
                <label className="block">
                  <span className="rotulo">Latitude, longitude</span>
                  <input name="coordenadas" required className="campo" placeholder="-25.4284, -49.2733" />
                </label>
              </Formulario>
            </details>
          )}
        </div>
      </section>
    </>
  );
}
