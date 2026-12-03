import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { opcoesDeCliente } from '@djboss/crm';
import { obterModelo, obterRota, podeEditarSimulador, veAnaliseInterna } from '@djboss/simulador';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';
import { salvarSimulacaoAcao } from '../acoes';
import { CamposSimulador, type ValoresSimulador } from '../campos';

export const metadata: Metadata = { title: 'Nova simulação' };

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const ehId = (v: string) => /^[0-9a-f-]{36}$/.test(v);

export default async function PaginaNovaSimulacao({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await obterAcesso();
  if (!podeEditarSimulador(acesso)) notFound();
  const sp = await searchParams;
  const rotaId = um(sp.rota);
  const modeloId = um(sp.modelo);
  const [rota, modelo, clientes] = await Promise.all([
    ehId(rotaId) ? obterRota(db(), acesso, rotaId) : null,
    ehId(modeloId) ? obterModelo(db(), acesso, modeloId) : null,
    opcoesDeCliente(db(), acesso),
  ]);

  const v: ValoresSimulador = {
    ...(rota && {
      origem: rota.origem,
      destino: rota.destino,
      segundaCidade: rota.segundaCidade,
      distanciaKm: rota.distanciaKm,
      pedagios: rota.pedagios,
      transporte: 'carro',
    }),
    ...(modelo && { outros: modelo.itens }),
  };

  return (
    <>
      <CabecalhoPagina
        titulo="Nova simulação"
        ajuda={
          [rota && `Rota "${rota.nome}" carregada.`, modelo && `Modelo "${modelo.nome}" carregado em Outros.`].filter(Boolean).join(' ') ||
          'Preencha a rota, o transporte, a equipe e o cachê. Hospedagem não entra: é do contratante.'
        }
        acao={
          <Link href="/crm/simulador" className="botao-secundario w-full sm:w-auto">
            Voltar
          </Link>
        }
      />
      <div className="painel">
        <Formulario acao={salvarSimulacaoAcao} rotulo="Salvar e ver a simulação" limparAoSalvar={false}>
          <CamposSimulador v={v} clientes={clientes} veAnalise={veAnaliseInterna(acesso)} />
        </Formulario>
      </div>
    </>
  );
}
