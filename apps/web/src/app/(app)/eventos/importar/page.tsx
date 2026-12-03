import type { Metadata } from 'next';
import Link from 'next/link';
import { CAMPOS_SYSTEM_ONE, importacoesSystemOne } from '@djboss/eventos';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataHora } from '@djboss/core';
import { exigirAdministradorOu404 } from '@/lib/sessao';
import { ImportacaoSystemOne } from './importacao';

export const metadata: Metadata = { title: 'Importar do System One' };

export default async function PaginaImportarSystemOne() {
  const acesso = await exigirAdministradorOu404();
  const anteriores = await importacoesSystemOne(db(), acesso);
  return (
    <>
      <p className="mb-2">
        <Link href="/eventos" className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ Agenda
        </Link>
      </p>
      <CabecalhoPagina
        titulo="Importar do System One"
        ajuda="Traga os shows exportados do System One em .xlsx ou .csv. Primeiro você vê a prévia; nada é gravado até confirmar."
      />
      <div className="painel mb-4 max-w-prose text-sm">
        <p className="font-semibold">Como funciona</p>
        <ul className="mt-1 list-disc pl-5 text-texto-suave">
          <li>Entram só dados dos shows: data, nome, cidade, local, status, cachê e o nome do contratante.</li>
          <li>Telefone, e-mail, documento e responsável de contratantes e casas nunca são importados, mesmo que estejam no arquivo.</li>
          <li>Show já cadastrado (mesmo código, ou mesma data, cidade e nome parecido) é atualizado só se for de 01/11/2026 em diante.</li>
          <li>Show novo anterior a 01/11/2026 entra como histórico, sem lançar cachê e comissão no financeiro.</li>
          <li>Importar o mesmo arquivo de novo não duplica nada. Até 2.000 linhas por vez.</li>
        </ul>
      </div>
      <ImportacaoSystemOne campos={CAMPOS_SYSTEM_ONE} />
      {anteriores.length > 0 && (
        <section className="painel mt-4 max-w-2xl" aria-labelledby="t-anteriores">
          <h2 id="t-anteriores" className="text-lg font-bold">
            Importações anteriores
          </h2>
          <ul className="mt-2 grid gap-2 text-sm">
            {anteriores.map((i) => (
              <li key={i.id} className="border-t border-borda pt-2">
                <span className="font-semibold">{i.nomeArquivo}</span>
                <span className="block text-texto-suave">
                  {dataHora(i.importadoEm)} · {i.criados} criados, {i.atualizados} atualizados, {i.ignorados} pulados
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
