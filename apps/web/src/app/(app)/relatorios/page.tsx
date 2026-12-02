import type { Metadata } from 'next';
import { CabecalhoPagina, EmBreve } from '@/components/cabecalho-pagina';
import { exigirModulo } from '@/lib/sessao';

export const metadata: Metadata = { title: 'Relatórios' };

export default async function PaginaRelatorios() {
  await exigirModulo('relatorios');
  return (
    <>
      <CabecalhoPagina titulo="Relatórios" ajuda="Resumos diários, semanais e mensais, e exportações." />
      <EmBreve fase={7} oQueVem="Relatórios, painel de dívidas, simulador de consórcio e exportação em PDF, XLSX e CSV." />
    </>
  );
}
