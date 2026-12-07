import type { Metadata } from 'next';
import Link from 'next/link';
import {
  MODULOS,
  MODULOS_FINANCEIROS,
  NOMES_MODULO,
  dataHora,
  listarAparelhos,
  listarPerfis,
  listarUsuarios,
  type BasePerfil,
  type Modulo,
  type AparelhoDaPessoa,
  type Nivel,
  type PerfilAcesso,
} from '@djboss/core';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, CampoCodigo2FA, Escolha, Formulario } from '@/components/formulario';
import { comissoesPadrao, metasDosVendedores, type ComissaoPadrao, type MetaCadastrada } from '@djboss/crm';
import { db } from '@/lib/db';
import { nomeDaMeta, quantiaDaMeta, valorDaRegraNoCampo } from '@/lib/comissao';
import { exigirAdministradorOu404 } from '@/lib/sessao';
import {
  aplicarPerfilAcao,
  criarMetaDoVendedor,
  criarPerfilAcao,
  desconectarAparelhoAcao,
  desligarPessoa,
  editarPerfilAcao,
  removerMetaDoVendedor,
  salvarComissaoPadrao,
  salvarPermissoes,
} from './acoes';

export const metadata: Metadata = { title: 'Usuários e permissões' };

const NOME_PAPEL = { dono: 'Dono', financeiro: 'Responsável financeiro', vendedor: 'Vendedor', producao: 'Produção' };
const NIVEIS = [
  { valor: 'nenhum', texto: 'Sem acesso' },
  { valor: 'ver', texto: 'Ver' },
  { valor: 'editar', texto: 'Editar' },
];
const BASES: { valor: BasePerfil; texto: string }[] = [
  { valor: 'producao', texto: 'Produção: sem valores da empresa' },
  { valor: 'financeiro', texto: 'Financeiro: pode ter Financeiro' },
  { valor: 'vendedor', texto: 'Vendedor: carteira própria, nunca Financeiro' },
];
const NOME_BASE: Record<BasePerfil, string> = { financeiro: 'Financeiro', vendedor: 'Vendedor', producao: 'Produção' };

/** Tabela área × nível (Sem acesso, Ver, Editar), com botões de opção. */
function TabelaNiveis({ niveis, prefixo }: { niveis: Partial<Record<Modulo, Nivel>>; prefixo: string }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Nível de acesso de cada área</caption>
      <thead>
        <tr className="border-b border-borda text-left text-texto-suave">
          <th scope="col" className="py-2 pr-2 font-semibold">Área</th>
          {NIVEIS.map((n) => (
            <th key={n.valor} scope="col" className="px-1 py-2 text-center font-semibold">
              {n.texto}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-borda">
        {MODULOS.map((m) => (
          <tr key={m}>
            <th scope="row" className="py-2 pr-2 text-left font-normal">
              {NOMES_MODULO[m]}
            </th>
            {NIVEIS.map((n) => (
              <td key={n.valor} className="px-1 py-2 text-center">
                <input
                  type="radio"
                  name={`nivel_${m}`}
                  value={n.valor}
                  defaultChecked={(niveis[m] ?? 'nenhum') === n.valor}
                  aria-label={`${NOMES_MODULO[m]}: ${n.texto}`}
                  id={`${prefixo}_${m}_${n.valor}`}
                  className="h-5 w-5"
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Editor de perfis: criar e editar. Editar reaplica em quem usa o perfil sem ajuste. */
function EditorDePerfis({ perfis }: { perfis: PerfilAcesso[] }) {
  return (
    <section className="painel mb-8">
      <h2 className="text-xl font-bold">Perfis de acesso</h2>
      <p className="ajuda mb-4 mt-1">
        O perfil define o que cada pessoa vê. Mudou o perfil, muda para todos que usam ele, menos quem foi ajustado à parte. Perfil de
        vendedor nunca tem Financeiro nem Relatórios financeiros.
      </p>
      <ul className="grid gap-3">
        {perfis.map((p) => (
          <li key={p.id} className="border-t border-borda pt-3">
            <details>
              <summary className="cursor-pointer font-semibold">
                {p.nome} <span className="font-normal text-texto-suave">· base {NOME_BASE[p.base]}</span>
              </summary>
              <div className="mt-3 max-w-xl">
                <Formulario acao={editarPerfilAcao} rotulo="Salvar perfil" limparAoSalvar={false}>
                  <input type="hidden" name="perfilId" value={p.id} />
                  <Campo rotulo="Nome do perfil" nome="nome" required defaultValue={p.nome} />
                  <Escolha rotulo="Base" nome="base" opcoes={BASES} defaultValue={p.base} ajuda="A base define as travas de segurança." />
                  <TabelaNiveis niveis={p.niveis} prefixo={p.id} />
                  <CampoCodigo2FA />
                </Formulario>
              </div>
            </details>
          </li>
        ))}
        <li className="border-t border-borda pt-3">
          <details>
            <summary className="cursor-pointer font-semibold">Novo perfil</summary>
            <div className="mt-3 max-w-xl">
              <Formulario acao={criarPerfilAcao} rotulo="Criar perfil">
                <Campo rotulo="Nome do perfil" nome="nome" required placeholder="Ex.: Filmmaker" />
                <Escolha rotulo="Base" nome="base" opcoes={BASES} ajuda="A base define as travas de segurança." />
                <TabelaNiveis niveis={{}} prefixo="novo" />
              </Formulario>
            </div>
          </details>
        </li>
      </ul>
    </section>
  );
}

/** Aparelhos da pessoa, com o botão de desconectar. */
function AparelhosDaPessoa({ aparelhos }: { aparelhos: AparelhoDaPessoa[] }) {
  return (
    <details className="mt-4 border-t border-borda pt-3">
      <summary className="cursor-pointer font-semibold">Aparelhos ({aparelhos.length})</summary>
      {aparelhos.length === 0 ? (
        <p className="ajuda mt-2">Nenhum aparelho registrado ainda.</p>
      ) : (
        <ul className="mt-2 divide-y divide-borda">
          {aparelhos.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-sm">
                {a.descricao} · último acesso {dataHora(a.ultimoAcesso)}
                {a.revogadoEm && <span className="font-semibold text-vermelho"> · desconectado</span>}
              </span>
              {!a.revogadoEm && (
                <Formulario acao={desconectarAparelhoAcao} rotulo="Desconectar" variante="secundario">
                  <input type="hidden" name="dispositivoId" value={a.id} />
                </Formulario>
              )}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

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
              { valor: 'percentual', texto: 'Percentual do cachê artístico' },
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
  const [pessoas, perfis, comissoes, metas] = await Promise.all([
    listarUsuarios(db(), acesso),
    listarPerfis(db(), acesso),
    comissoesPadrao(db(), acesso),
    metasDosVendedores(db(), acesso),
  ]);

  const aparelhos = Object.fromEntries(
    await Promise.all(pessoas.map(async (p) => [p.id, await listarAparelhos(db(), acesso, p.id)] as const)),
  );

  return (
    <>
      <CabecalhoPagina
        titulo="Usuários e permissões"
        ajuda="Cada pessoa tem login próprio. Toda mudança de permissão pede o código do app e fica registrada."
        acao={
          <Link href="/usuarios/atividade" className="botao-secundario">
            Ver atividade
          </Link>
        }
      />

      <p className="ajuda mb-8">
        Para dar acesso a alguém, cadastre a pessoa em{' '}
        <Link href="/pessoas" className="font-semibold underline">
          Pessoas
        </Link>
        .
      </p>

      <EditorDePerfis perfis={perfis} />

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
                <div className="grid content-start gap-4">
                  <p className="text-sm">
                    {(() => {
                      const perfil = perfis.find((x) => x.id === p.perfilId);
                      if (!perfil) return 'Sem perfil. Escolha um para organizar as permissões.';
                      return p.permissoesAjustadas
                        ? `Perfil ${perfil.nome}, ajustado só para esta pessoa.`
                        : `Perfil ${perfil.nome}. Segue o perfil.`;
                    })()}
                  </p>
                  <Formulario acao={aplicarPerfilAcao} rotulo="Aplicar perfil" limparAoSalvar={false}>
                    <input type="hidden" name="usuarioId" value={p.id} />
                    <Escolha
                      rotulo="Perfil"
                      nome="perfilId"
                      opcoes={perfis.map((x) => ({ valor: x.id, texto: `${x.nome} (base ${NOME_BASE[x.base]})` }))}
                      defaultValue={p.perfilId ?? undefined}
                      ajuda="Aplicar o perfil desfaz os ajustes feitos só para esta pessoa."
                    />
                    <CampoCodigo2FA />
                  </Formulario>
                  <details>
                    <summary className="cursor-pointer font-semibold">Ajustar só para esta pessoa</summary>
                    <div className="mt-3">
                      <Formulario acao={salvarPermissoes} rotulo="Salvar ajuste" limparAoSalvar={false}>
                        <input type="hidden" name="usuarioId" value={p.id} />
                        <div className="grid gap-3 sm:grid-cols-2">
                          {MODULOS.map((m) =>
                            MODULOS_FINANCEIROS.includes(m) && p.papel === 'vendedor' ? (
                              <div key={m}>
                                <span className="rotulo">{NOMES_MODULO[m]}</span>
                                <p className="text-sm">Sem acesso. Vendedor nunca acessa.</p>
                              </div>
                            ) : (
                              <Escolha key={m} rotulo={NOMES_MODULO[m]} nome={`nivel_${m}`} opcoes={NIVEIS} defaultValue={p.niveis[m]} />
                            ),
                          )}
                        </div>
                        <CampoCodigo2FA />
                      </Formulario>
                    </div>
                  </details>
                </div>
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

            <AparelhosDaPessoa aparelhos={aparelhos[p.id] ?? []} />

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
