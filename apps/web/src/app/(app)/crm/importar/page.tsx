import type { Metadata } from 'next';
import Link from 'next/link';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { exigirModulo } from '@/lib/sessao';
import { Importacao } from './importacao';

export const metadata: Metadata = { title: 'Importar clientes' };

export default async function PaginaImportar() {
  await exigirModulo('crm', 'editar');
  return (
    <>
      <p className="mb-2">
        <Link href="/crm" className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ CRM
        </Link>
      </p>
      <CabecalhoPagina
        titulo="Importar planilha"
        ajuda="Traga sua lista de casas e contratantes em .xlsx ou .csv. Primeiro você vê a prévia; nada é gravado até confirmar."
      />
      <div className="painel mb-4 max-w-prose text-sm">
        <p className="font-semibold">Como a planilha deve estar</p>
        <ul className="mt-1 list-disc pl-5 text-texto-suave">
          <li>Primeira linha com os nomes das colunas. Precisa de uma coluna de nome (Nome, Casa, Cliente ou Contratante).</li>
          <li>Opcionais: Telefone ou WhatsApp, e CNPJ.</li>
          <li>Quem já está no sistema (mesmo telefone ou CNPJ) é pulado, em qualquer carteira.</li>
          <li>Os importados entram na sua carteira como cadastro incompleto, para completar depois.</li>
          <li>Até 2.000 linhas por vez.</li>
        </ul>
      </div>
      <Importacao />
    </>
  );
}
