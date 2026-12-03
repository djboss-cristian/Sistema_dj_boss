'use client';
import { startTransition, useActionState } from 'react';
import type { MapaExtrato } from '@djboss/financeiro';
import { importarCsvAcao, previaCsvAcao, type EstadoCsv } from './acoes';

const CAMPOS: { campo: keyof MapaExtrato; rotulo: string; vazio: string }[] = [
  { campo: 'data', rotulo: 'Data', vazio: 'Escolha a coluna' },
  { campo: 'descricao', rotulo: 'Descrição', vazio: 'Escolha a coluna' },
  { campo: 'valor', rotulo: 'Valor (com sinal: negativo é saída)', vazio: 'Não usar (entrada e saída separadas)' },
  { campo: 'entrada', rotulo: 'Entrada (crédito)', vazio: 'Não usar' },
  { campo: 'saida', rotulo: 'Saída (débito)', vazio: 'Não usar' },
];

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function aoEnviar(acao: (f: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    startTransition(() => acao(f));
  };
}

function Colunas({ colunas, mapa, ocultas = false }: { colunas: string[]; mapa: MapaExtrato; ocultas?: boolean }) {
  if (ocultas) {
    return CAMPOS.map(({ campo }) => <input key={campo} type="hidden" name={`coluna_${campo}`} value={mapa[campo] == null ? '' : String(mapa[campo])} />);
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {CAMPOS.map(({ campo, rotulo, vazio }) => (
        <label key={campo} className="block">
          <span className="rotulo">{rotulo}</span>
          <select name={`coluna_${campo}`} defaultValue={mapa[campo] == null ? '' : String(mapa[campo])} className="campo">
            <option value="">{vazio}</option>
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

/** Extrato em CSV ou planilha: arquivo → colunas → prévia (não grava) → importar para conferir. */
export function ExtratoCsv({ contas }: { contas: { id: string; apelido: string }[] }) {
  const [estado, verPrevia, lendo] = useActionState<EstadoCsv, FormData>(previaCsvAcao, {});
  const p = estado.previa;
  const temTabela = Boolean(estado.colunas?.length);

  return (
    <div className="grid gap-3">
      <form onSubmit={aoEnviar(verPrevia)} className="grid gap-3">
        <label className="block">
          <span className="rotulo">Arquivo do extrato (.csv ou .xlsx)</span>
          <input type="file" name="arquivo" required accept=".csv,.xlsx" className="campo py-2" />
        </label>
        <div>
          <button type="submit" disabled={lendo} className="botao-secundario w-full sm:w-auto">
            {lendo ? 'Lendo…' : 'Ler extrato'}
          </button>
        </div>
        {estado.erro && !temTabela && (
          <p aria-live="polite" className="text-sm font-semibold text-vermelho">
            {estado.erro}
          </p>
        )}
      </form>

      {temTabela && (
        <form key={estado.tabela} onSubmit={aoEnviar(verPrevia)} className="grid gap-3 border-t border-borda pt-3">
          <p className="text-sm text-texto-suave">
            Arquivo <span className="font-semibold text-texto">{estado.nomeArquivo}</span>. Confira as colunas. Use a coluna de valor ou, se o banco
            separa, as de entrada e saída.
          </p>
          <input type="hidden" name="tabela" value={estado.tabela} />
          <input type="hidden" name="nomeArquivo" value={estado.nomeArquivo} />
          <Colunas colunas={estado.colunas!} mapa={estado.mapa!} />
          <div>
            <button type="submit" disabled={lendo} className="botao-secundario w-full sm:w-auto">
              {lendo ? 'Atualizando…' : 'Atualizar prévia'}
            </button>
          </div>
          {estado.erro && (
            <p aria-live="polite" className="text-sm font-semibold text-vermelho">
              {estado.erro}
            </p>
          )}
        </form>
      )}

      {p && (
        <div className="grid gap-2 border-t border-borda pt-3" aria-label="Prévia do extrato">
          <p className="text-sm font-semibold">
            Prévia: {p.novas} {p.novas === 1 ? 'movimento novo' : 'movimentos novos'} · {p.repetidas} já importado{p.repetidas === 1 ? '' : 's'} ·{' '}
            {p.erros.length} com erro. Nada foi gravado ainda.
          </p>
          <div className="max-h-72 overflow-auto rounded-xl border border-borda">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-superficie-2">
                <tr>
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Descrição</th>
                  <th className="px-3 py-2 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {p.transacoes.map((t) => (
                  <tr key={t.idExterno} className={t.jaImportada ? 'text-texto-suave' : ''}>
                    <td className="px-3 py-1.5 whitespace-nowrap">{dataBR(t.data)}</td>
                    <td className="px-3 py-1.5">
                      {t.descricao}
                      {t.jaImportada && <span className="block text-xs">Já importado</span>}
                    </td>
                    <td className={`px-3 py-1.5 text-right whitespace-nowrap ${t.valorCentavos > 0 ? 'text-verde' : ''}`}>
                      {t.valorCentavos > 0 ? '+' : '−'} {reais(Math.abs(t.valorCentavos))}
                    </td>
                  </tr>
                ))}
                {p.erros.map((e) => (
                  <tr key={`erro-${e.linha}`} className="text-vermelho">
                    <td className="px-3 py-1.5">Linha {e.linha}</td>
                    <td className="px-3 py-1.5" colSpan={2}>
                      {e.motivo}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Confirmar key={`${estado.tabela}|${JSON.stringify(estado.mapa)}`} estado={estado} contas={contas} novas={p.novas} />
        </div>
      )}
    </div>
  );
}

function Confirmar({ estado, contas, novas }: { estado: EstadoCsv; contas: { id: string; apelido: string }[]; novas: number }) {
  const [r, importar, importando] = useActionState(importarCsvAcao, {});
  if (r.ok && !r.erro) {
    return (
      <p aria-live="polite" className="font-semibold text-pasto">
        {r.ok}
      </p>
    );
  }
  return (
    <form onSubmit={aoEnviar(importar)} className="grid gap-3">
      <input type="hidden" name="tabela" value={estado.tabela} />
      <Colunas colunas={estado.colunas!} mapa={estado.mapa!} ocultas />
      <label className="block max-w-sm">
        <span className="rotulo">Conta do extrato</span>
        <select name="contaId" className="campo" defaultValue="">
          <option value="">Não informar</option>
          {contas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.apelido}
            </option>
          ))}
        </select>
      </label>
      <div>
        <button type="submit" disabled={importando || novas === 0} className="botao-principal w-full sm:w-auto">
          {importando ? 'Importando…' : novas === 0 ? 'Nada novo para importar' : `Importar ${novas} ${novas === 1 ? 'movimento' : 'movimentos'} para conferir`}
        </button>
      </div>
      {r.erro && (
        <p aria-live="polite" className="text-sm font-semibold text-vermelho">
          {r.erro}
        </p>
      )}
    </form>
  );
}
