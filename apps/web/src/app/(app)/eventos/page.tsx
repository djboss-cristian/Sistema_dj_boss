import type { Metadata } from 'next';
import { CabecalhoPagina, EmBreve } from '@/components/cabecalho-pagina';
import { exigirModulo } from '@/lib/sessao';

export const metadata: Metadata = { title: 'Eventos e agenda' };

export default async function PaginaEventos() {
  await exigirModulo('eventos');
  return (
    <>
      <CabecalhoPagina titulo="Eventos e agenda" ajuda="Todos os shows, por dia, semana e mês." />
      <EmBreve fase={3} oQueVem="Shows com status verde, amarelo e cinza, dobras, margem por show, comissão e repasse de quarta." />
    </>
  );
}
