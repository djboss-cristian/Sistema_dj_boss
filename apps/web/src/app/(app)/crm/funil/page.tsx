import type { Metadata } from 'next';
import { ehAdministrador, tem } from '@djboss/core';
import { listarFunil, opcoesDeCliente, ORIGENS } from '@djboss/crm';
import { formatarReais, hojeEmSaoPaulo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { AbasCrm } from '../componentes';
import { FormNegociacao } from '../negociacao/campos';
import { criarNegociacaoAcao } from '../acoes';
import { Formulario } from '@/components/formulario';
import { QuadroFunil, type ColunaQuadro } from './quadro';

export const metadata: Metadata = { title: 'Funil' };

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function PaginaFunil({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('crm');
  const sp = await searchParams;
  const clientePreSelecionado = /^[0-9a-f-]{36}$/.test(um(sp.cliente)) ? um(sp.cliente) : '';
  const editar = tem(acesso, 'crm', 'editar');
  const admin = ehAdministrador(acesso);
  const [colunas, clientes] = await Promise.all([listarFunil(db(), acesso, { hoje: hojeEmSaoPaulo() }), editar ? opcoesDeCliente(db(), acesso) : Promise.resolve([])]);

  const quadro: ColunaQuadro[] = colunas.map((c) => ({
    etapa: c.etapa,
    texto: c.texto,
    negociacoes: c.negociacoes.map((n) => ({
      id: n.id,
      titulo: n.titulo,
      clienteNome: n.clienteNome,
      local: n.cidade ? `${n.cidade}${n.uf ? `/${n.uf}` : ''}` : '',
      carteiraNome: admin ? n.carteiraNome : null,
      dataDesejada: n.dataDesejada ? dataBR(n.dataDesejada) : null,
      valor: n.valorCentavos != null ? formatarReais(n.valorCentavos) : null,
      valorCentavos: n.valorCentavos ?? null,
      parado: n.parado,
      diasParado: n.diasParado,
      holdsAtivos: n.holdsAtivos,
      semProximoPasso: n.semProximoPasso,
      atividadeAtrasada: n.atividadeAtrasada,
    })),
  }));
  const total = quadro.reduce((s, c) => s + c.negociacoes.length, 0);

  return (
    <>
      <CabecalhoPagina
        titulo="Funil"
        ajuda="Arraste a negociação para a próxima etapa (ou use “Mover para”). Cada mudança fica guardada com a data. Fechadas e perdidas somem do quadro 60 dias depois."
      />
      <AbasCrm atual="/crm/funil" />

      {editar && (
        <details className="painel mb-4" open={Boolean(clientePreSelecionado) || total === 0}>
          <summary className="cursor-pointer font-semibold">Nova negociação</summary>
          <div className="mt-3">
            {clientes.length === 0 ? (
              <p className="text-texto-suave">Cadastre um cliente no CRM antes de abrir uma negociação.</p>
            ) : (
              <Formulario acao={criarNegociacaoAcao} rotulo="Abrir negociação" rotuloEnviando="Abrindo…">
                <label className="block">
                  <span className="rotulo">Cliente</span>
                  <select name="clienteId" required defaultValue={clientePreSelecionado} className="campo">
                    <option value="">Escolha o cliente</option>
                    {clientes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                        {c.cidade ? ` (${c.cidade})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <FormNegociacao origens={ORIGENS.map((o) => ({ valor: o.valor, texto: o.texto }))} />
              </Formulario>
            )}
          </div>
        </details>
      )}

      <QuadroFunil colunas={quadro} podeEditar={editar} />
    </>
  );
}
