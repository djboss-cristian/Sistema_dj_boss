import type { Metadata } from 'next';
import { MODULOS, listarUsuarios, type Modulo } from '@djboss/core';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, CampoCodigo2FA, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { exigirAdministradorOu404 } from '@/lib/sessao';
import { adicionarPessoa, desligarPessoa, salvarPermissoes } from './acoes';

export const metadata: Metadata = { title: 'Usuários e permissões' };

const NOME_MODULO: Record<Modulo, string> = {
  financeiro: 'Financeiro',
  crm: 'CRM',
  eventos: 'Eventos e agenda',
  producao: 'Produção',
  relatorios: 'Relatórios',
};
const NOME_PAPEL = { dono: 'Dono', financeiro: 'Responsável financeiro', vendedor: 'Vendedor', producao: 'Produção' };
const NIVEIS = [
  { valor: 'nenhum', texto: 'Sem acesso' },
  { valor: 'ver', texto: 'Ver' },
  { valor: 'editar', texto: 'Editar' },
];

export default async function PaginaUsuarios() {
  const acesso = await exigirAdministradorOu404();
  const pessoas = await listarUsuarios(db(), acesso);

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
                    {MODULOS.map((m) => (
                      <Escolha key={m} rotulo={NOME_MODULO[m]} nome={`nivel_${m}`} opcoes={NIVEIS} defaultValue={p.niveis[m]} />
                    ))}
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
          </li>
        ))}
      </ul>
    </>
  );
}
