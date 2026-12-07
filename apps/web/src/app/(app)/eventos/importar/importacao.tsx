'use client';
import Link from 'next/link';
import { startTransition, useActionState } from 'react';
import type { CAMPOS_SYSTEM_ONE as CamposSystemOne, LinhaPreviaSystemOne, MapaColunas } from '@djboss/eventos';
import { importarSystemOneAcao, previaSystemOneAcao, type EstadoSystemOne } from './acoes';

type Campos = typeof CamposSystemOne;

const SITUACAO: Record<LinhaPreviaSystemOne['situacao'], { texto: string; cor: string }> = {
  novo: { texto: 'Novo', cor: 'text-verde' },
  atualiza: { texto: 'Atualiza', cor: 'text-couro' },
  igual: { texto: 'Sem mudança', cor: 'text-texto-suave' },
  antes_do_corte: { texto: 'Antes do corte', cor: 'text-texto-suave' },
  erro: { texto: 'Com erro', cor: 'text-vermelho' },
};
const STATUS = { verde: 'Confirmado', amarelo: 'Reserva', cinza: 'Cancelado' } as const;

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function aoEnviar(acao: (f: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    startTransition(() => acao(f));
  };
}

/** Escolha de colunas (o mesmo conjunto vai na prévia e na confirmação). */
function CamposColunas({ campos, colunas, mapa }: { campos: Campos; colunas: string[]; mapa: MapaColunas }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {campos.map(({ campo, rotulo, obrigatorio }) => (
        <label key={campo} className="block">
          <span className="rotulo">
            {rotulo}
            {obrigatorio ? '' : ' (opcional)'}
          </span>
          <select name={`coluna_${campo}`} defaultValue={mapa[campo] == null ? '' : String(mapa[campo])} className="campo">
            <option value="">{obrigatorio ? 'Escolha a coluna' : 'Não importar'}</option>
            {colunas.map((c, i) => (
              <option key={i} value={i}>
                {c || `Coluna ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

/** Envio do arquivo → colunas → prévia → confirmação. A prévia não grava nada. */
export function ImportacaoSystemOne({ campos }: { campos: Campos }) {
  const [estado, verPrevia, lendo] = useActionState<EstadoSystemOne, FormData>(previaSystemOneAcao, {});
  const linhas = estado.previa?.linhas ?? [];
  const conta = (s: LinhaPreviaSystemOne['situacao']) => linhas.filter((l) => l.situacao === s).length;
  const aGravar = conta('novo') + conta('atualiza');
  const temTabela = Boolean(estado.colunas?.length);

  return (
    <div className="grid gap-4">
      <form onSubmit={aoEnviar(verPrevia)} className="painel grid max-w-2xl gap-3">
        <label className="block">
          <span className="rotulo">Arquivo exportado do System One (.xlsx ou .csv)</span>
          <input type="file" name="arquivo" required accept=".xlsx,.csv" className="campo py-2" />
        </label>
        <div>
          <button type="submit" disabled={lendo} className="botao-principal w-full sm:w-auto">
            {lendo ? 'Lendo…' : 'Ler arquivo'}
          </button>
        </div>
        <p aria-live="polite" className="min-h-5 text-sm">
          {estado.erro && !temTabela && <span className="font-semibold text-vermelho">{estado.erro}</span>}
        </p>
      </form>

      {temTabela && (
        <section className="painel" aria-labelledby="t-colunas">
          <h2 id="t-colunas" className="text-xl font-bold">
            Colunas do arquivo
          </h2>
          <p className="mt-1 text-sm text-texto-suave">
            Arquivo <span className="font-semibold text-texto">{estado.nomeArquivo}</span>. Confira qual coluna é cada informação. A escolha fica
            guardada para a próxima vez.
          </p>
          {!!estado.ignoradas?.length && (
            <p className="mt-2 text-sm">
              Colunas de contato ignoradas (dados da agência não são importados): {estado.ignoradas.join(', ')}.
            </p>
          )}
          {/* A key refaz os campos a cada arquivo novo. */}
          <form key={estado.tabela} onSubmit={aoEnviar(verPrevia)} className="mt-3 grid gap-3">
            <input type="hidden" name="tabela" value={estado.tabela} />
            <CamposColunas campos={campos} colunas={estado.colunas!} mapa={estado.mapa!} />
            <div>
              <button type="submit" disabled={lendo} className="botao-secundario w-full sm:w-auto">
                {lendo ? 'Atualizando…' : 'Atualizar prévia'}
              </button>
            </div>
            <p aria-live="polite" className="min-h-5 text-sm">
              {estado.erro && <span className="font-semibold text-vermelho">{estado.erro}</span>}
            </p>
          </form>
        </section>
      )}

      {estado.previa && (
        <section className="painel" aria-labelledby="t-previa">
          <h2 id="t-previa" className="text-xl font-bold">
            Prévia
          </h2>
          <p className="mt-1 text-sm">
            {conta('novo')} novos · {conta('atualiza')} para atualizar · {conta('igual')} sem mudança · {conta('antes_do_corte')} antes do corte ·{' '}
            {conta('erro')} com erro. Só novos e atualizações serão gravados.
          </p>
          <div className="mt-3 max-h-[32rem] overflow-auto rounded-xl border border-borda">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-superficie-2">
                <tr>
                  <th className="px-3 py-2">Linha</th>
                  <th className="px-3 py-2">Show</th>
                  <th className="px-3 py-2">Status e cachê</th>
                  <th className="px-3 py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {linhas.map((l) => (
                  <tr key={l.linha} className="align-top">
                    <td className="px-3 py-2 text-texto-suave">{l.linha}</td>
                    <td className="px-3 py-2">
                      {l.show ? (
                        <>
                          <span className="font-semibold">
                            {dataBR(l.show.data).slice(0, 5)} - {l.show.nome}
                          </span>
                          <span className="block text-texto-suave">
                            {l.show.cidade}
                            {l.show.uf ? `/${l.show.uf}` : ''}
                            {l.show.local ? ` · ${l.show.local}` : ''}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {l.show ? (
                        <>
                          {STATUS[l.show.status]}
                          <span className="block text-texto-suave">{l.show.cacheCentavos == null ? 'sem cachê' : reais(l.show.cacheCentavos)}</span>
                          {(l.show.ajudaCustoCentavos ?? 0) > 0 && <span className="block text-texto-suave">ajuda {reais(l.show.ajudaCustoCentavos ?? 0)}</span>}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className={`px-3 py-2 font-semibold ${SITUACAO[l.situacao].cor}`}>
                      {SITUACAO[l.situacao].texto}
                      {l.situacao === 'novo' && l.historico && (
                        <span className="block font-normal text-texto-suave">Histórico: entra na agenda sem lançar cachê e comissão.</span>
                      )}
                      {l.situacao === 'atualiza' && l.eventoId && (
                        <Link href={`/eventos/${l.eventoId}`} className="block font-normal underline">
                          Ver o show
                        </Link>
                      )}
                      {l.mudancas?.map((m) => (
                        <span key={m.campo} className="block font-normal text-texto">
                          {m.campo}: {m.de} → {m.para}
                        </span>
                      ))}
                      {l.motivo && <span className="block font-normal text-texto-suave">{l.motivo}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Confirmar key={`${estado.tabela}|${JSON.stringify(estado.mapa)}`} campos={campos} estado={estado} aGravar={aGravar} />
        </section>
      )}
    </div>
  );
}

function Confirmar({ campos, estado, aGravar }: { campos: Campos; estado: EstadoSystemOne; aGravar: number }) {
  const [resultado, importar, importando] = useActionState(importarSystemOneAcao, {});
  if (resultado.ok && !resultado.erro) {
    return (
      <p className="mt-4 font-semibold text-pasto" aria-live="polite">
        {resultado.ok}{' '}
        <Link href="/eventos" className="underline">
          Ver a agenda
        </Link>
      </p>
    );
  }
  return (
    <form onSubmit={aoEnviar(importar)} className="mt-4 grid gap-2">
      <input type="hidden" name="tabela" value={estado.tabela} />
      <input type="hidden" name="nomeArquivo" value={estado.nomeArquivo} />
      {campos.map(({ campo }) => (
        <input key={campo} type="hidden" name={`coluna_${campo}`} value={estado.mapa?.[campo] == null ? '' : String(estado.mapa[campo])} />
      ))}
      <div>
        <button type="submit" disabled={importando || aGravar === 0} className="botao-principal w-full sm:w-auto">
          {importando ? 'Importando…' : aGravar === 0 ? 'Nada para gravar' : `Importar ${aGravar} ${aGravar === 1 ? 'show' : 'shows'}`}
        </button>
      </div>
      <p aria-live="polite" className="min-h-5 text-sm">
        {resultado.erro && <span className="font-semibold text-vermelho">{resultado.erro}</span>}
      </p>
    </form>
  );
}
