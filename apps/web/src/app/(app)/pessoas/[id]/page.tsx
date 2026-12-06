import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ehAdministrador, listarFuncoes, listarGrupos, listarPerfis, obterPessoa, tem } from '@djboss/core';
import { BotaoApagar } from '@/components/apagar';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { DarAcesso } from '../dar-acesso';
import { ChipAcesso, ChipFicha, FichaPessoa, VoltarParaLista } from '../componentes';

export const metadata: Metadata = { title: 'Ficha da pessoa' };

export default async function PaginaPessoa({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await exigirModulo('producao');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const pessoa = await obterPessoa(db(), acesso, id).catch(() => null);
  if (!pessoa) notFound();
  const editar = ehAdministrador(acesso) || tem(acesso, 'producao', 'editar');

  const cabecalho = (
    <CabecalhoPagina
      titulo={pessoa.nomeArtistico || pessoa.nomeCompleto}
      ajuda={pessoa.funcao ?? 'Sem função definida'}
      acao={<VoltarParaLista />}
    />
  );
  const chips = (
    <div className="mb-4 flex flex-wrap gap-2">
      <ChipAcesso temAcesso={pessoa.temAcesso} />
      <ChipFicha faltando={pessoa.faltando} />
    </div>
  );

  if (!editar) {
    const linhas: [string, string | null][] = [
      ['Nome completo', pessoa.nomeCompleto],
      ['CPF', pessoa.cpf],
      ['Nascimento', pessoa.nascimento ? dataBR(pessoa.nascimento) : null],
      ['E-mail', pessoa.email],
      ['WhatsApp', pessoa.whatsapp],
      ['Endereço', pessoa.endereco],
    ];
    return (
      <>
        {cabecalho}
        {chips}
        <dl className="painel grid max-w-2xl gap-3">
          {linhas.map(([rotulo, valor]) => (
            <div key={rotulo}>
              <dt className="rotulo">{rotulo}</dt>
              <dd>{valor || 'Não informado'}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }

  const admin = ehAdministrador(acesso);
  const [grupos, funcoes, perfis] = await Promise.all([
    listarGrupos(db(), acesso),
    listarFuncoes(db(), acesso),
    admin && !pessoa.temAcesso ? listarPerfis(db(), acesso) : Promise.resolve([]),
  ]);
  return (
    <>
      {cabecalho}
      {chips}
      <div className="max-w-2xl">
        <FichaPessoa pessoa={pessoa} grupos={grupos} funcoes={funcoes} administrador={admin} />
        {admin && !pessoa.temAcesso && <DarAcesso id={pessoa.id} faltando={pessoa.faltando} perfis={perfis} />}
        {admin && !pessoa.temAcesso && (
          <section className="painel mt-4">
            <h2 className="text-lg font-bold">Apagar pessoa</h2>
            <p className="ajuda mb-3 mt-1">Só o administrador apaga. Vai para a Lixeira e dá para desfazer. Quem tem acesso ao sistema não pode ser apagado.</p>
            <BotaoApagar tipo="pessoa" id={pessoa.id} voltarPara="/pessoas" />
          </section>
        )}
      </div>
    </>
  );
}
