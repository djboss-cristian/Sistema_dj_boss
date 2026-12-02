import type { Metadata } from 'next';
import { CabecalhoPagina, EmBreve } from '@/components/cabecalho-pagina';
import { exigirModulo } from '@/lib/sessao';

export const metadata: Metadata = { title: 'Produção' };

export default async function PaginaProducao() {
  await exigirModulo('producao');
  return (
    <>
      <CabecalhoPagina titulo="Produção" ajuda="A ficha de cada show: contatos, transporte, hospedagem e checklists." />
      <EmBreve fase={4} oQueVem="Ficha do evento em quadro, botões de WhatsApp e Waze, versão do grupo sem cachê e PDF." />
    </>
  );
}
