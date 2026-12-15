import type { Metadata } from 'next';
import Link from 'next/link';
import { tem, listarArtistas } from '@djboss/core';
import { opcoesDeCliente } from '@djboss/crm';
import { COMISSAO_PADRAO_BP, pessoasDoSistema, veFinanceiroDoShow, veTodosOsShows } from '@djboss/eventos';
import { hojeEmSaoPaulo, lerConfiguracao } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { criarEventoAcao } from '../acoes';
import { CamposEvento } from '../campos-evento';

export const metadata: Metadata = { title: 'Novo show' };

export default async function PaginaNovoShow() {
  const acesso = await exigirModulo('eventos', 'editar');
  const todos = veTodosOsShows(acesso);
  const pessoas = todos ? await pessoasDoSistema(db(), acesso) : undefined;
  const artistas = await listarArtistas(db(), acesso);
  const clientes = tem(acesso, 'crm', 'ver') ? await opcoesDeCliente(db(), acesso) : undefined;
  const verComissao = veFinanceiroDoShow(acesso);
  const padrao = verComissao ? await lerConfiguracao(db(), 'comissao_padrao_bp') : null;
  const comissaoPadraoBp = typeof padrao === 'number' ? padrao : COMISSAO_PADRAO_BP;
  return (
    <>
      <p className="mb-2">
        <Link href="/eventos" className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ Agenda
        </Link>
      </p>
      <CabecalhoPagina
        titulo="Novo show"
        ajuda="Confirmado (verde) com valor já entra no financeiro: o cachê artístico, a ajuda de custo e a comissão da agência, com vencimento na quarta do recebimento."
      />
      <div className="painel max-w-2xl">
        <Formulario acao={criarEventoAcao} rotulo="Salvar show" rotuloEnviando="Salvando…" limparAoSalvar={false}>
          <CamposEvento
            mostrarCache
            mostrarComissao={verComissao}
            comissaoPadraoBp={comissaoPadraoBp}
            vendedores={pessoas}
            artistas={artistas}
            clientes={clientes}
            hoje={hojeEmSaoPaulo()}
          />
        </Formulario>
        {!todos && <p className="ajuda mt-2">Você fica como vendedor deste show.</p>}
      </div>
    </>
  );
}
