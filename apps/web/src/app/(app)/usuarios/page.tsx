import type { Metadata } from 'next';
import { MODULOS, listarUsuarios, type Modulo } from '@djboss/core';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, CampoCodigo2FA, Escolha, Formulario } from '@/components/formulario';
import { comissoesPadrao, metasDosVendedores, type ComissaoPadrao, type MetaCadastrada } from '@djboss/crm';
import { db } from '@/lib/db';
import { nomeDaMeta, quantiaDaMeta, valorDaRegraNoCampo } from '@/lib/comissao';
import { exigirAdministradorOu404 } from '@/lib/sessao';
import { adicionarPessoa, criarMetaDoVendedor, desligarPessoa, removerMetaDoVendedor, salvarComissaoPadrao, salvarPermissoes } from './acoes';

export const metadata: Metadata = { title: 'Usuários e permissões' };

const NOME_MODULO: Record<Modulo, string> = {
  financeiro: 'Financeiro',
  crm: 'CRM',
  eventos: 'Eventos e agenda',
  producao: 'Produção',
  relatorios: 'Relatórios',
  assistente: 'Assistente',
};
const NOME_PAPEL = { dono: 'Dono', financeiro: 'Responsável financeiro', vendedor: 'Vendedor', producao: 'Produção' };
const NIVEIS = [
  { valor: 'nenhum', texto: 'Sem acesso' },
  { valor: 'ver', texto: 'Ver' },
  { valor: 'editar', texto: 'Editar' },
];

/** Comissão padrão, status de pagamento e metas de um vendedor. */
function VendasDoVendedor({ usuarioId, padrao, metas }: { usuarioId: string; padrao: ComissaoPadrao; metas: MetaCadastrada[] }) {
  return (
    <details className="mt-4 border-t border-borda pt-3">
      <summary className="cursor-pointer font-semibold">Comissão e metas</summary>
      <div className="mt-3 grid gap-6 md:grid-cols-2">
        <Formulario acao={salvarComissaoPadrao} rotulo="Salvar comissão" limparAoSalvar={false}>
          <input type="hidden" name="usuarioId" value={usuarioId} />
          <Escolha
            rotulo="Forma da comissão"
            nome="forma"
            defaultValue={padrao.forma}
            opcoes={[
              { valor: 'percentual', texto: 'Percentual do valor vendido' },
              { valor: 'fixo', texto: 'Valor fixo por show' },
            ]}
          />
          <Campo
            rotulo="Valor"
            nome="valor"
            inputMode="decimal"
            required
            defaultValue={valorDaRegraNoCampo(padrao)}
            ajuda="Percentual: 10 ou 7,5. Fixo: em reais, por exemplo 500,00."
          />
          <label className="flex items-start gap-2">
            <input type="checkbox" name="verPagamentos" value="sim" defaultChecked={padrao.verPagamentos} className="mt-1 h-5 w-5" />
            <span>
              Mostrar ao vendedor o status de pagamento das parcelas dos shows dele
              <span className="ajuda block">Desligado, ele vê só valor vendido e comissão.</span>
            </span>
          </label>
          <CampoCodigo2FA />
        </Formulario>

        <div>
          <h3 className="font-bold">Metas</h3>
          {metas.length === 0 ? (
            <p className="ajuda mt-1">Nenhuma meta definida.</p>
          ) : (
            <ul className="mt-2 divide-y divide-borda">
              {metas.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-sm">
                    {nomeDaMeta(m)}: {quantiaDaMeta(m.tipo, m.alvo)}
                    {m.concluida && <span className="font-semibold text-verde"> · atingida</span>}
                  </span>
                  <Formulario acao={removerMetaDoVendedor} rotulo="Remover" variante="secundario">
                    <input type="hidden" name="metaId" value={m.id} />
                  </Formulario>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3">
            <Formulario acao={criarMetaDoVendedor} rotulo="Criar meta">
              <input type="hidden" name="usuarioId" value={usuarioId} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Escolha
                  rotulo="Tipo"
                  nome="tipo"
                  opcoes={[
                    { valor: 'valor_vendido', texto: 'Valor vendido' },
                    { valor: 'comissao', texto: 'Comissão' },
                    { valor: 'shows', texto: 'Número de shows' },
                  ]}
                />
                <Campo rotulo="Alvo" nome="alvo" inputMode="decimal" required ajuda="Em reais, ou a quantidade de shows." />
                <Escolha
                  rotulo="Período"
                  nome="periodo"
                  opcoes={[
                    { valor: 'mensal', texto: 'Mensal' },
                    { valor: 'anual', texto: 'Anual' },
                  ]}
                />
                <Campo rotulo="Mês de referência" nome="referencia" type="month" required ajuda="Na meta anual, vale o ano deste mês." />
              </div>
            </Formulario>
          </div>
        </div>
      </div>
    </details>
  );
}

export default async function PaginaUsuarios() {
  const acesso = await exigirAdministradorOu404();
  const [pessoas, comissoes, metas] = await Promise.all([
    listarUsuarios(db(), acesso),
    comissoesPadrao(db(), acesso),
    metasDosVendedores(db(), acesso),
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo="Usuários e permissões"
        ajuda="Cada pessoa tem login próprio. Toda mudança de permissão pede o código do app e fica registrada."
      />

      <section className="painel mb-8 max-w-xl">
        <h2 className="text-xl font-bold">Adicionar pessoa</h2>
        <p className="ajuda mb-4 mt-1">O papel define as permissões iniciais. Depois você ajusta módulo a módulo.</p>
        <Formulario acao={adicionarPessoa} rotulo="Adicionar pessoa">
          <Campo rotulo="Nome" nome="nome" required />
          <Campo rotulo="E-mail" nome="email" type="email" required />
          <Escolha
            rotulo="Papel"
            nome="papel"
            opcoes={[
              { valor: 'vendedor', texto: 'Vendedor: CRM da própria carteira, sem financeiro' },
              { valor: 'financeiro', texto: 'Responsável financeiro: Financeiro e Relatórios' },
              { valor: 'producao', texto: 'Produção: eventos e fichas, sem valores' },
            ]}
          />
        </Formulario>
      </section>

      <ul className="grid gap-4">
        {pessoas.map((p) => (
          <li key={p.id} className={`painel ${p.ativo ? '' : 'opacity-60'}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-bold">{p.nome}</h2>
              <p className="text-sm text-texto-suave">
                {NOME_PAPEL[p.papel]} · {p.email}
                {!p.ativo && ' · desligado'}
              </p>
            </div>

            {p.papel === 'dono' ? (
              <p className="ajuda mt-2">Administrador: acesso total a todos os módulos.</p>
            ) : p.ativo ? (
              <div className="mt-4 grid gap-6 md:grid-cols-[2fr_1fr]">
                <Formulario acao={salvarPermissoes} rotulo="Salvar permissões" limparAoSalvar={false}>
                  <input type="hidden" name="usuarioId" value={p.id} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    {MODULOS.map((m) =>
                      m === 'financeiro' && p.papel === 'vendedor' ? (
                        <div key={m}>
                          <span className="rotulo">{NOME_MODULO[m]}</span>
                          <p className="text-sm">Sem acesso. Vendedor nunca acessa o Financeiro.</p>
                        </div>
                      ) : (
                        <Escolha key={m} rotulo={NOME_MODULO[m]} nome={`nivel_${m}`} opcoes={NIVEIS} defaultValue={p.niveis[m]} />
                      ),
                    )}
                  </div>
                  <CampoCodigo2FA />
                </Formulario>
                <details className="self-start">
                  <summary className="cursor-pointer font-semibold text-vermelho">Encerrar acesso</summary>
                  <p className="ajuda mt-2">A pessoa sai na hora. O histórico dela continua guardado.</p>
                  <div className="mt-3">
                    <Formulario acao={desligarPessoa} rotulo="Encerrar acesso" variante="perigo">
                      <input type="hidden" name="usuarioId" value={p.id} />
                      <CampoCodigo2FA />
                    </Formulario>
                  </div>
                </details>
              </div>
            ) : null}

            {p.papel === 'vendedor' && p.ativo && (
              <VendasDoVendedor
                usuarioId={p.id}
                padrao={comissoes[p.id] ?? { forma: 'percentual', valor: 0, verPagamentos: false }}
                metas={metas.filter((m) => m.vendedorId === p.id)}
              />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
