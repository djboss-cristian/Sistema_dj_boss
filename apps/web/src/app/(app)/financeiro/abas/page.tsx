import type { Metadata } from 'next';
import { aplicarOrdem, lerPreferencia } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { ABAS_FINANCEIRO, CHAVES_ABAS, PREF_ABAS } from '../abas';
import { moverAbaAcao, restaurarAbasAcao } from '../acoes-gerais';

export const metadata: Metadata = { title: 'Organizar abas' };

export default async function PaginaAbas() {
  const acesso = await exigirModulo('financeiro');
  const ordem = aplicarOrdem(CHAVES_ABAS, await lerPreferencia<string[]>(db(), acesso.usuarioId, PREF_ABAS, []));

  return (
    <>
      <CabecalhoPagina
        titulo="Organizar abas"
        ajuda="Mude a ordem das abas do Financeiro com as setas. A ordem fica salva só para você."
      />
      <ol className="painel max-w-xl divide-y divide-borda p-0">
        {ordem.map((chave, i) => {
          const aba = ABAS_FINANCEIRO.find((a) => a.chave === chave)!;
          return (
            <li key={chave} className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="font-semibold">
                <span className="mr-3 inline-block w-5 text-right text-sm tabular-nums text-texto-suave">{i + 1}</span>
                {aba.texto}
              </span>
              <form action={moverAbaAcao} className="flex gap-1">
                <input type="hidden" name="aba" value={chave} />
                <button
                  type="submit"
                  name="direcao"
                  value="subir"
                  disabled={i === 0}
                  className="botao-secundario min-h-10 px-3"
                  aria-label={`Subir ${aba.texto}`}
                >
                  ↑
                </button>
                <button
                  type="submit"
                  name="direcao"
                  value="descer"
                  disabled={i === ordem.length - 1}
                  className="botao-secundario min-h-10 px-3"
                  aria-label={`Descer ${aba.texto}`}
                >
                  ↓
                </button>
              </form>
            </li>
          );
        })}
      </ol>
      <form action={restaurarAbasAcao} className="mt-4">
        <button type="submit" className="botao-secundario">
          Voltar à ordem padrão
        </button>
      </form>
    </>
  );
}
