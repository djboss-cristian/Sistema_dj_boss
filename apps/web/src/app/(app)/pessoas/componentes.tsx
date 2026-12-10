import Link from 'next/link';
import type { obterPessoa } from '@djboss/core';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { ListaComCriacao } from '@/components/lista-com-criacao';
import { criarFuncaoRapida, criarGrupoRapido, moverPessoaAcao, salvarPessoaAcao } from './acoes';

type Ficha = Awaited<ReturnType<typeof obterPessoa>>;
type Opcao = { id: string; nome: string };

export function ChipAcesso({ temAcesso }: { temAcesso: boolean }) {
  return temAcesso ? (
    <span className="rounded-full bg-verde/10 px-2 py-0.5 text-xs font-semibold text-verde">Com acesso</span>
  ) : (
    <span className="rounded-full bg-superficie-2 px-2 py-0.5 text-xs font-semibold text-texto-suave">Sem acesso</span>
  );
}

export function ChipFicha({ faltando }: { faltando: string[] }) {
  if (faltando.length === 0) return null;
  return (
    <span className="rounded-full bg-amarelo/10 px-2 py-0.5 text-xs font-semibold text-amarelo">
      Ficha incompleta: falta {faltando.join(', ')}
    </span>
  );
}

/** Seletor "Mover para": o caminho acessível para trocar a pessoa de grupo. */
export function MoverPara({ id, grupoId, grupos }: { id: string; grupoId: string | null; grupos: Opcao[] }) {
  return (
    <Formulario acao={moverPessoaAcao} rotulo="Mover" rotuloEnviando="Movendo…" variante="secundario" limparAoSalvar={false} className="grid gap-1">
      <input type="hidden" name="id" value={id} />
      <Escolha
        rotulo="Mover para"
        nome="grupoId"
        defaultValue={grupoId ?? ''}
        opcoes={[{ valor: '', texto: 'Sem grupo' }, ...grupos.map((g) => ({ valor: g.id, texto: g.nome }))]}
      />
    </Formulario>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="painel grid gap-4">
      <legend className="px-1 text-lg font-semibold">{titulo}</legend>
      {children}
    </fieldset>
  );
}

/** Ficha em formulário único: Identificação, Contato, Pagamento e Observações. */
export function FichaPessoa({
  pessoa,
  grupos,
  funcoes,
  administrador,
}: {
  pessoa?: Ficha;
  grupos: Opcao[];
  funcoes: Opcao[];
  administrador: boolean;
}) {
  const v = (c: keyof Ficha) => (pessoa?.[c] as string | null | undefined) ?? '';
  return (
    <>
      <Formulario acao={salvarPessoaAcao} rotulo={pessoa ? 'Salvar ficha' : 'Cadastrar pessoa'} limparAoSalvar={!pessoa}>
        {pessoa && <input type="hidden" name="id" value={pessoa.id} />}

        <Secao titulo="Identificação">
          {pessoa?.fotoCaminho && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/pessoas/foto/${pessoa.id}`} alt={`Foto de ${pessoa.nomeCompleto}`} className="h-24 w-24 rounded-2xl object-cover" />
          )}
          <Campo rotulo="Nome completo" nome="nomeCompleto" required defaultValue={v('nomeCompleto')} />
          <Campo rotulo="Nome artístico" nome="nomeArtistico" defaultValue={v('nomeArtistico')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <ListaComCriacao
              rotulo="Função"
              nome="funcaoId"
              itens={funcoes}
              valor={v('funcaoId')}
              vazioTexto="Sem função"
              criar={administrador ? criarFuncaoRapida : undefined}
            />
            <ListaComCriacao
              rotulo="Grupo"
              nome="grupoId"
              itens={grupos}
              valor={v('grupoId')}
              vazioTexto="Sem grupo"
              criar={administrador ? criarGrupoRapido : undefined}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo rotulo="CPF" nome="cpf" inputMode="numeric" autoComplete="off" defaultValue={v('cpf')} />
            <Campo rotulo="RG" nome="rg" autoComplete="off" defaultValue={v('rg')} />
            <Campo rotulo="Data de nascimento" nome="nascimento" type="date" defaultValue={v('nascimento')} />
          </div>
          <Campo
            rotulo="Foto"
            nome="foto"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            ajuda="JPG, PNG, WEBP ou HEIC, até 5 MB. Guardada em área privada."
          />
        </Secao>

        <Secao titulo="Contato">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="E-mail" nome="email" type="email" defaultValue={v('email')} />
            <Campo rotulo="WhatsApp" nome="whatsapp" type="tel" inputMode="tel" defaultValue={v('whatsapp')} ajuda="Com DDD." />
          </div>
          <Campo rotulo="Endereço" nome="endereco" defaultValue={v('endereco')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Contato de emergência" nome="emergenciaNome" defaultValue={v('emergenciaNome')} />
            <Campo rotulo="Telefone de emergência" nome="emergenciaTelefone" type="tel" inputMode="tel" defaultValue={v('emergenciaTelefone')} />
          </div>
        </Secao>

        <Secao titulo="Pagamento">
          <Campo rotulo="Chave Pix" nome="pix" autoComplete="off" defaultValue={v('pix')} />
        </Secao>

        <Secao titulo="Dados de artista / agência">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="rotulo">Tipo de pessoa</span>
              <select name="tipoPessoa" className="campo" defaultValue={v('tipoPessoa') || ''}>
                <option value="">(não definido)</option>
                <option value="artista">Artista</option>
                <option value="vendedor">Vendedor</option>
                <option value="equipe">Equipe</option>
                <option value="socio">Sócio / Empresário</option>
              </select>
            </label>
            <label className="block">
              <span className="rotulo">Regime tributário</span>
              <select name="regimeTributario" className="campo" defaultValue={v('regimeTributario') || ''}>
                <option value="">(não definido)</option>
                <option value="mei">MEI</option>
                <option value="simples_nacional">Simples Nacional</option>
                <option value="lucro_presumido">Lucro Presumido</option>
                <option value="lucro_real">Lucro Real</option>
              </select>
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Documento (CPF/CNPJ, só dígitos)" nome="documento" inputMode="numeric" autoComplete="off" defaultValue={v('documento')} ajuda="11 dígitos (CPF) ou 14 (CNPJ)." />
            <Campo rotulo="Comissão da agência (%)" nome="percentualAgenciaBp" inputMode="numeric" defaultValue={pessoa?.percentualAgenciaBp != null ? String(pessoa.percentualAgenciaBp / 100) : ''} ajuda="Ex.: 20 para 20%. Deixe vazio se não for artista." />
          </div>
        </Secao>

        <Secao titulo="Observações">
          <label className="block">
            <span className="rotulo">Observações</span>
            <textarea name="observacoes" rows={4} className="campo" defaultValue={v('observacoes')} />
          </label>
        </Secao>
      </Formulario>

    </>
  );
}

export function VoltarParaLista() {
  return (
    <Link href="/pessoas" className="botao-secundario">
      Voltar para a lista
    </Link>
  );
}
