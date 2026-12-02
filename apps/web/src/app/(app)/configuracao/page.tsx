import type { Metadata } from 'next';
import { CabecalhoPagina, EmBreve } from '@/components/cabecalho-pagina';
import { exigirModulo } from '@/lib/sessao';

export const metadata: Metadata = { title: 'Configuração' };

export default async function PaginaConfiguracao() {
  await exigirModulo('financeiro', 'editar');
  return (
    <>
      <CabecalhoPagina titulo="Configuração" ajuda="Valores que você preenche sem mexer no sistema: regime, contador, pró-labore e limites." />
      <EmBreve fase={2} oQueVem="Cada item com status a preencher ou preenchido, e os limites do marcador do simulador (60% e 50%)." />
    </>
  );
}
