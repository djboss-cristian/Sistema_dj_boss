import type { Metadata } from 'next';
import Link from 'next/link';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Formulario } from '@/components/formulario';
import { exigirModulo } from '@/lib/sessao';
import { criarClienteAcao } from '../acoes';

export const metadata: Metadata = { title: 'Novo cliente' };

export default async function PaginaNovoCliente() {
  await exigirModulo('crm', 'editar');
  return (
    <>
      <p className="mb-2">
        <Link href="/crm" className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ CRM
        </Link>
      </p>
      <CabecalhoPagina
        titulo="Novo cliente"
        ajuda="Só o nome é obrigatório. O resto você completa na ficha. Se a casa já estiver na carteira de outro vendedor, o sistema avisa."
      />
      <div className="painel max-w-2xl">
        <Formulario acao={criarClienteAcao} rotulo="Cadastrar cliente" rotuloEnviando="Cadastrando…" limparAoSalvar={false}>
          <Campo rotulo="Nome do cliente ou da casa" nome="nome" required placeholder="Ex.: Casa de Shows Exemplo" />
          <div className="grid gap-4 sm:grid-cols-[1fr_6rem]">
            <Campo rotulo="Cidade" nome="cidade" />
            <Campo rotulo="UF" nome="uf" maxLength={2} className="campo uppercase" />
          </div>
          <Campo rotulo="CNPJ" nome="cnpj" inputMode="numeric" placeholder="00.000.000/0000-00" ajuda="Com o CNPJ, a ficha busca os dados na Receita." />
          <fieldset className="grid gap-4 rounded-xl border border-borda p-4">
            <legend className="px-1 font-semibold">Contato (opcional)</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Responsável" nome="responsavel" />
              <Campo rotulo="Cargo" nome="cargo" placeholder="Ex.: sócio, produtor" />
            </div>
            <Campo rotulo="WhatsApp" nome="whatsapp" inputMode="tel" placeholder="(11) 98765-4321" />
          </fieldset>
        </Formulario>
      </div>
    </>
  );
}
