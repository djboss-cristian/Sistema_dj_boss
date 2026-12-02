import type { Metadata } from 'next';
import { CabecalhoPagina, EmBreve } from '@/components/cabecalho-pagina';
import { exigirModulo } from '@/lib/sessao';

export const metadata: Metadata = { title: 'CRM' };

export default async function PaginaCrm() {
  await exigirModulo('crm');
  return (
    <>
      <CabecalhoPagina titulo="CRM" ajuda="Clientes, casas e negociações da sua carteira." />
      <EmBreve fase={5} oQueVem="Ficha do cliente, funil em colunas, holds, busca de dobras, simulador e contratos." />
    </>
  );
}
