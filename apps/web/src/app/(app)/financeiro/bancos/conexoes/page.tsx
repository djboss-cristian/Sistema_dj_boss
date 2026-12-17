import type { Metadata } from 'next';
import { ehAdministrador, dataHora } from '@djboss/core';
import {
  liberacaoVale,
  limitesLiberados,
  listarConexoes,
  listarSolicitacoes,
  resumoOpenFinance,
  situacaoConexoesDoTitular,
} from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, CampoCodigo2FA, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { decidirSolicitacaoAcao, solicitarConexaoAcao } from './acoes';

export const metadata: Metadata = { title: 'Conexões bancárias' };

const NOME_PROVEDOR: Record<string, string> = {
  pluggy: 'Open Finance (Pluggy)',
  sicredi_pj: 'API Sicredi PJ',
  inter_pj: 'API Inter Empresas',
  ofx: 'Arquivo OFX',
  csv: 'Arquivo CSV',
};

const NOME_SITUACAO: Record<string, string> = {
  pendente: 'Pendente',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  revogada: 'Revogada',
};

/**
 * Painel de conexões bancárias (comando mestre, Fases 3 a 5):
 * - o titular vê quanto já usa (1 PF + 1 PJ por padrão) e pede conexões extras;
 * - o administrador vê o resumo geral e decide os pedidos (sempre com o código de 2FA).
 * Nenhuma senha de banco aparece aqui; o consentimento é feito no ambiente do banco.
 */
export default async function PaginaConexoes() {
  const acesso = await exigirModulo('financeiro', 'ver');
  const admin = ehAdministrador(acesso);
  const hoje = new Date();
  const [situacao, solicitacoes, liberados, conexoes] = await Promise.all([
    situacaoConexoesDoTitular(db(), acesso),
    listarSolicitacoes(db(), acesso),
    limitesLiberados(db(), acesso.usuarioId),
    listarConexoes(db(), acesso),
  ]);
  const resumo = admin ? await resumoOpenFinance(db(), acesso, { hoje, porConexaoMesCentavos: 0 }) : null;
  const pendentes = solicitacoes.filter((s) => s.situacao === 'pendente');
  const outras = solicitacoes.filter((s) => s.situacao !== 'pendente');

  return (
    <>
      <CabecalhoPagina
        titulo="Conexões bancárias"
        ajuda="Por padrão, cada titular tem uma conexão PF e uma PJ. Precisa de mais? Peça aqui: o administrador decide e você recebe a resposta."
      />

      <section className="painel mb-6 grid gap-2" aria-label="Sua situação">
        <h2 className="text-xl font-bold">Sua situação</h2>
        <p>PF: {situacao.resumo.pf}</p>
        <p>PJ: {situacao.resumo.pj}</p>
        {(liberados.extrasPf ?? 0) > 0 || (liberados.extrasPj ?? 0) > 0 ? (
          <p className="text-sm text-texto-suave">
            Liberações extras válidas: {liberados.extrasPf ?? 0} PF, {liberados.extrasPj ?? 0} PJ.
          </p>
        ) : (
          <p className="text-sm text-texto-suave">Sem liberações extras no momento.</p>
        )}
        <p className="text-sm text-texto-suave">
          Conexões ativas no sistema: {conexoes.length}. O app nunca guarda senha de banco.
        </p>
      </section>

      {admin && resumo && (
        <section className="painel mb-6 grid gap-3" aria-label="Painel do administrador">
          <h2 className="text-xl font-bold">Painel de Open Finance (administrador)</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <p><span className="rotulo">Conexões ativas</span><br />{resumo.conexoes.total} ({resumo.conexoes.pf} PF, {resumo.conexoes.pj} PJ)</p>
            <p><span className="rotulo">Sem titular</span><br />{resumo.conexoes.semTitular}</p>
            <p><span className="rotulo">Consentimento vencido</span><br />{resumo.conexoes.expiradas}</p>
            <p><span className="rotulo">Com erro na busca</span><br />{resumo.conexoes.comErro}</p>
            <p><span className="rotulo">Pedidos pendentes</span><br />{resumo.solicitacoes.pendentes}</p>
            <p><span className="rotulo">Liberações válidas</span><br />{resumo.solicitacoes.aprovadas}</p>
            <p><span className="rotulo">Recusadas / revogadas</span><br />{resumo.solicitacoes.recusadas} / {resumo.solicitacoes.revogadas}</p>
            <p><span className="rotulo">Última atualização</span><br />{resumo.ultimaSincronizacao ? dataHora(resumo.ultimaSincronizacao) : 'Nunca'}</p>
          </div>
          <p className="text-sm text-texto-suave">
            Por provedor: {Object.entries(resumo.porProvedor).map(([p, n]) => `${NOME_PROVEDOR[p] ?? p}: ${n}`).join(' · ') || 'nenhuma conexão'}.
          </p>
        </section>
      )}

      {admin && pendentes.length > 0 && (
        <section className="painel mb-6 grid gap-4" aria-label="Pedidos pendentes">
          <h2 className="text-xl font-bold">Pedidos pendentes ({pendentes.length})</h2>
          {pendentes.map((s) => (
            <div key={s.id} className="grid gap-2 rounded-xl border border-borda p-3">
              <p className="font-semibold">
                {s.quantidade} conexão{s.quantidade === 1 ? '' : 'ões'} {s.escopo.toUpperCase()} · pedido em {dataBR(s.criadoEm.toISOString().slice(0, 10))}
              </p>
              <p className="text-sm">{s.justificativa}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Formulario acao={decidirSolicitacaoAcao} rotulo="Aprovar" className="grid gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="decisao" value="aprovada" />
                  <Campo rotulo="Quantidade liberada" nome="quantidade" type="number" min={1} max={10} defaultValue={String(s.quantidade)} />
                  <Campo rotulo="Validade em dias (opcional)" nome="validadeDias" type="number" min={1} max={730} />
                  <CampoCodigo2FA />
                </Formulario>
                <Formulario acao={decidirSolicitacaoAcao} rotulo="Recusar" variante="perigo" className="grid gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="decisao" value="recusada" />
                  <Campo rotulo="Motivo (opcional)" nome="motivo" maxLength={500} />
                  <CampoCodigo2FA />
                </Formulario>
              </div>
            </div>
          ))}
        </section>
      )}

      {admin && outras.length > 0 && (
        <section className="painel mb-6" aria-label="Histórico de pedidos">
          <h2 className="text-xl font-bold">Histórico de pedidos</h2>
          <ul className="mt-2 divide-y divide-borda">
            {outras.map((s) => (
              <li key={s.id} className="grid gap-2 py-3">
                <p>
                  <span className="font-semibold">{NOME_SITUACAO[s.situacao]}</span> · {s.quantidade} {s.escopo.toUpperCase()} ·{' '}
                  {s.decididoEm ? dataHora(s.decididoEm) : ''}
                  {s.validadeDias ? ` · vale ${s.validadeDias} dia${s.validadeDias === 1 ? '' : 's'}` : ''}
                  {s.situacao === 'aprovada' && !liberacaoVale(s, hoje) ? ' · vencida' : ''}
                </p>
                {s.motivoDecisao && <p className="text-sm text-texto-suave">Motivo: {s.motivoDecisao}</p>}
                {s.situacao === 'aprovada' && liberacaoVale(s, hoje) && (
                  <Formulario acao={decidirSolicitacaoAcao} rotulo="Revogar liberação" variante="perigo" className="grid gap-2 sm:max-w-sm">
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="decisao" value="revogar" />
                    <Campo rotulo="Motivo (opcional)" nome="motivo" maxLength={500} />
                    <CampoCodigo2FA />
                  </Formulario>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="painel grid gap-3" aria-label="Pedir conexão adicional">
        <h2 className="text-xl font-bold">Pedir conexão adicional</h2>
        <p className="ajuda">Conte por que precisa de mais de um banco no mesmo escopo. O administrador aprova, recusa ou libera por um tempo.</p>
        <Formulario acao={solicitarConexaoAcao} rotulo="Enviar pedido" className="grid gap-3 sm:max-w-md">
          <Escolha
            rotulo="Escopo"
            nome="escopo"
            opcoes={[
              { valor: 'pf', texto: 'Pessoa física (PF)' },
              { valor: 'pj', texto: 'Empresa (PJ)' },
            ]}
          />
          <Campo rotulo="Quantas conexões" nome="quantidade" type="number" min={1} max={10} defaultValue="1" required />
          <Campo rotulo="Justificativa" nome="justificativa" maxLength={1000} required ajuda="Ex.: recebo de dois bancos diferentes e preciso conciliar os dois." />
        </Formulario>
      </section>

      {!admin && solicitacoes.length > 0 && (
        <section className="painel mt-6" aria-label="Seus pedidos">
          <h2 className="text-xl font-bold">Seus pedidos</h2>
          <ul className="mt-2 divide-y divide-borda">
            {solicitacoes.map((s) => (
              <li key={s.id} className="py-2">
                <span className="font-semibold">{NOME_SITUACAO[s.situacao]}</span> · {s.quantidade} {s.escopo.toUpperCase()} · pedido em {dataBR(s.criadoEm.toISOString().slice(0, 10))}
                {s.motivoDecisao && <span className="block text-sm text-texto-suave">Resposta: {s.motivoDecisao}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
