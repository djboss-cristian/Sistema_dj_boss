import type { Metadata } from 'next';
import { ehAdministrador, listarFuncoes, listarGrupos } from '@djboss/core';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { FichaPessoa, VoltarParaLista } from '../componentes';

export const metadata: Metadata = { title: 'Nova pessoa' };

export default async function PaginaNovaPessoa() {
  const acesso = await exigirModulo('producao', 'editar');
  const [grupos, funcoes] = await Promise.all([listarGrupos(db(), acesso), listarFuncoes(db(), acesso)]);
  return (
    <>
      <CabecalhoPagina titulo="Nova pessoa" ajuda="Só o nome é obrigatório. O resto pode ficar para depois." acao={<VoltarParaLista />} />
      <div className="max-w-2xl">
        <FichaPessoa grupos={grupos} funcoes={funcoes} administrador={ehAdministrador(acesso)} />
      </div>
    </>
  );
}
