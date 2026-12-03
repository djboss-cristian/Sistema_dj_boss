'use client';
import Link from 'next/link';
import { startTransition, useActionState } from 'react';
import { importarClientesAcao, previaImportacaoAcao, type EstadoImportacao } from '../acoes';

const SITUACAO = {
  novo: { texto: 'Novo', cor: 'text-verde' },
  duplicado: { texto: 'Já cadastrado', cor: 'text-amarelo' },
  erro: { texto: 'Com erro', cor: 'text-vermelho' },
} as const;

/** 5547999990101 → (47) 99999-0101 (mesma regra do core, sem levar o pacote para o navegador). */
function telefone(t: string | null) {
  if (!t) return '';
  const d = t.startsWith('55') ? t.slice(2) : t;
  const n = d.slice(2);
  return `(${d.slice(0, 2)}) ${n.length === 9 ? `${n.slice(0, 5)}-${n.slice(5)}` : `${n.slice(0, 4)}-${n.slice(4)}`}`;
}

function aoEnviar(acao: (f: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    startTransition(() => acao(f));
  };
}

/** Envio da planilha → prévia → confirmação. A prévia não grava nada. */
export function Importacao() {
  const [previa, verPrevia, lendo] = useActionState<EstadoImportacao, FormData>(previaImportacaoAcao, {});
  const linhas = previa.previa?.linhas ?? [];
  const novos = linhas.filter((l) => l.situacao === 'novo').length;

  return (
    <div className="grid gap-4">
      <form onSubmit={aoEnviar(verPrevia)} className="painel grid max-w-2xl gap-3">
        <label className="block">
          <span className="rotulo">Planilha (.xlsx ou .csv)</span>
          <input type="file" name="planilha" required accept=".xlsx,.csv" className="campo py-2" />
        </label>
        <div>
          <button type="submit" disabled={lendo} className="botao-principal w-full sm:w-auto">
            {lendo ? 'Lendo…' : 'Ver prévia'}
          </button>
        </div>
        <p aria-live="polite" className="min-h-5 text-sm">
          {previa.erro && <span className="font-semibold text-vermelho">{previa.erro}</span>}
        </p>
      </form>

      {previa.previa && (
        <section className="painel" aria-labelledby="t-previa">
          <h2 id="t-previa" className="text-xl font-bold">
            Prévia
          </h2>
          <p className="mt-1 text-sm">
            {novos} {novos === 1 ? 'novo' : 'novos'} · {linhas.filter((l) => l.situacao === 'duplicado').length} já cadastrados ·{' '}
            {linhas.filter((l) => l.situacao === 'erro').length} com erro. Só os novos serão importados.
          </p>
          <div className="mt-3 max-h-[28rem] overflow-auto rounded-xl border border-borda">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-superficie-2">
                <tr>
                  <th className="px-3 py-2">Linha</th>
                  <th className="px-3 py-2">Nome</th>
                  <th className="px-3 py-2">Telefone</th>
                  <th className="px-3 py-2">CNPJ</th>
                  <th className="px-3 py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {linhas.map((l) => (
                  <tr key={l.linha}>
                    <td className="px-3 py-2 text-texto-suave">{l.linha}</td>
                    <td className="px-3 py-2 font-semibold">{l.nome || '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{telefone(l.telefone)}</td>
                    <td className="px-3 py-2">{l.cnpj ?? ''}</td>
                    <td className={`px-3 py-2 font-semibold ${SITUACAO[l.situacao].cor}`}>
                      {SITUACAO[l.situacao].texto}
                      {l.motivo && <span className="block font-normal text-texto-suave">{l.motivo}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Nova prévia = nova confirmação (o resultado da anterior não fica na tela). */}
          <Confirmar key={previa.tabela} tabela={previa.tabela ?? ''} novos={novos} />
        </section>
      )}
    </div>
  );
}

function Confirmar({ tabela, novos }: { tabela: string; novos: number }) {
  const [resultado, importar, importando] = useActionState<EstadoImportacao, FormData>(importarClientesAcao, {});
  if (resultado.ok && !resultado.erro) {
    return (
      <p className="mt-4 font-semibold text-pasto" aria-live="polite">
        {resultado.ok}{' '}
        <Link href="/crm?incompletos=1" className="underline">
          Ver os importados
        </Link>
      </p>
    );
  }
  return (
    <form onSubmit={aoEnviar(importar)} className="mt-4 grid gap-2">
      <input type="hidden" name="tabela" value={tabela} />
      <div>
        <button type="submit" disabled={importando || novos === 0} className="botao-principal w-full sm:w-auto">
          {importando ? 'Importando…' : novos === 0 ? 'Nada novo para importar' : `Importar ${novos} ${novos === 1 ? 'cliente' : 'clientes'}`}
        </button>
      </div>
      <p aria-live="polite" className="min-h-5 text-sm">
        {resultado.erro && <span className="font-semibold text-vermelho">{resultado.erro}</span>}
      </p>
    </form>
  );
}
