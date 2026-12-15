'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { criarFuncao, criarGrupo, criarPessoa, darAcesso, editarPessoa, moverPessoa, tem, type Acesso, type DadosPessoa } from '@djboss/core';
import { garantirSubcategoriaDaFuncao } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { enviarArquivoProducao } from '@/lib/armazenamento';
import { convidar } from '@/lib/convite';
import { obterAcesso } from '@/lib/sessao';

const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const TAMANHO_FOTO = 5 * 1024 * 1024;

const CAMPOS = [
  'nomeCompleto',
  'nomeArtistico',
  'funcaoId',
  'grupoId',
  'cpf',
  'rg',
  'nascimento',
  'email',
  'whatsapp',
  'endereco',
  'emergenciaNome',
  'emergenciaTelefone',
  'pix',
  'observacoes',
  'regimeTributario',
  'documento',
  'percentualAgenciaBp',
  'tipoPessoa',
] as const;

/** Confere a foto antes de qualquer gravação; devolve null quando não veio arquivo. */
function fotoDoFormulario(f: FormData): File | null {
  const foto = f.get('foto');
  if (!(foto instanceof File) || foto.size === 0) return null;
  if (!TIPOS_FOTO.includes(foto.type)) throw new Error('Envie a foto em JPG, PNG, WEBP ou HEIC.');
  if (foto.size > TAMANHO_FOTO) throw new Error('Foto maior que 5 MB. Reduza a imagem.');
  return foto;
}

async function guardarFoto(pessoaId: string, foto: File): Promise<string> {
  const extensao = foto.type.split('/')[1] ?? 'jpg';
  const caminho = `pessoas/${pessoaId}/${randomUUID()}.${extensao}`;
  // Mesmo bucket privado dos anexos da produção; o acesso é por link assinado de 60 s.
  await enviarArquivoProducao(caminho, foto, foto.type);
  return caminho;
}

function dadosDoFormulario(f: FormData): DadosPessoa {
  const dados = Object.fromEntries(CAMPOS.map((c) => [c, texto(f, c)])) as Record<string, unknown>;
  // percentualAgenciaBp: UI envia em % (ex.: "20") -> converter para pontos-base (2000)
  const pct = String(dados.percentualAgenciaBp ?? '').trim().replace(',', '.');
  if (pct === '') {
    dados.percentualAgenciaBp = null;
  } else {
    const n = Number(pct);
    if (Number.isFinite(n)) dados.percentualAgenciaBp = Math.round(n * 100);
    else dados.percentualAgenciaBp = pct; // deixa zod reclamar
  }
  return dados as unknown as DadosPessoa;
}

export async function salvarPessoaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  const resultado = await rodar(async () => {
    const acesso = await obterAcesso();
    const id = texto(f, 'id');
    const foto = fotoDoFormulario(f);
    const dados = dadosDoFormulario(f);
    if (!id) {
      const novoId = await criarPessoa(db(), acesso, dados);
      if (foto) await editarPessoa(db(), acesso, novoId, { fotoCaminho: await guardarFoto(novoId, foto) });
      revalidatePath('/pessoas');
      return `novo:${novoId}`;
    }
    await editarPessoa(db(), acesso, id, foto ? { ...dados, fotoCaminho: await guardarFoto(id, foto) } : dados);
    revalidatePath('/pessoas');
    return 'Ficha salva.';
  });
  if (resultado.ok?.startsWith('novo:')) redirect(`/pessoas/${resultado.ok.slice(5)}`);
  return resultado;
}

export async function moverPessoaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await moverPessoa(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'grupoId') || null);
    revalidatePath('/pessoas');
    return 'Movida.';
  });
}

/**
 * Função nova (ou renomeada) vira subcategoria de Equipe no financeiro, para a despesa da equipe do show.
 * Não trava a função: se falhar, a subcategoria é criada quando a primeira despesa da função for lançada.
 */
async function sincronizarSubcategoria(acesso: Acesso, nome: string): Promise<void> {
  if (!tem(acesso, 'financeiro', 'editar')) return;
  await garantirSubcategoriaDaFuncao(db(), acesso, nome).catch(() => null);
}

/** Cria a função direto do campo da ficha ("caixinha com +"). */
export async function criarFuncaoRapida(nome: string): Promise<{ id?: string; erro?: string }> {
  const r = await rodar(async () => {
    const acesso = await obterAcesso();
    const id = await criarFuncao(db(), acesso, nome);
    await sincronizarSubcategoria(acesso, nome);
    revalidatePath('/pessoas', 'layout');
    return id;
  });
  return r.erro ? { erro: r.erro } : { id: r.ok };
}

/** Cria o grupo direto do campo da ficha ("caixinha com +"). */
export async function criarGrupoRapido(nome: string): Promise<{ id?: string; erro?: string }> {
  const r = await rodar(async () => {
    const id = await criarGrupo(db(), await obterAcesso(), nome);
    revalidatePath('/pessoas', 'layout');
    return id;
  });
  return r.erro ? { erro: r.erro } : { id: r.ok };
}

export async function darAcessoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const perfilId = texto(f, 'perfilId');
    if (!perfilId) throw new Error('Escolha um perfil.');
    const { email } = await darAcesso(db(), await obterAcesso(), texto(f, 'id'), perfilId);
    revalidatePath('/pessoas', 'layout');
    revalidatePath('/usuarios');
    // O acesso já está criado; se o convite falhar, o administrador cria o login no Supabase.
    return (await convidar(email))
      ? 'Acesso criado. O convite de login foi enviado por e-mail.'
      : 'Acesso criado, mas o convite não foi enviado. Crie o login dela no painel do Supabase com o mesmo e-mail.';
  });
}
