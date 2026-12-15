'use server';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  aplicarOrdem,
  criarCategoria,
  criarMeta,
  definirOrcamento,
  editarMeta,
  juntarCategorias,
  lerPreferencia,
  marcarComemorada,
  moverCategoria,
  moverNaOrdem,
  paraCentavos,
  removerCategoria,
  removerMeta,
  renomearCategoria,
  restaurarCategoria,
  salvarPreferencia,
  type Escopo,
} from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { COOKIE_ESCOPO } from '@/lib/escopo';
import { obterAcesso } from '@/lib/sessao';
import { CHAVES_ABAS, PREF_ABAS, PREF_QUADRO_METAS, type ChaveAba } from './abas';

const revalidar = () => revalidatePath('/', 'layout');
const escopoDe = (f: FormData): Escopo => (texto(f, 'escopo') === 'pf' ? 'pf' : 'pj');

// ---------------------------------------------------------------------------
// Caixa escolhido (PJ ou PF) e ordem das abas
// ---------------------------------------------------------------------------

export async function trocarEscopoAcao(f: FormData): Promise<void> {
  const acesso = await obterAcesso();
  // Vendedor só pode usar financeiro pessoal (PF), nunca o PJ da agência (item 45).
  const escopo = acesso.papel === 'vendedor' ? 'pf' : escopoDe(f);
  // Vale enquanto o navegador estiver aberto: ao abrir de novo, o Financeiro volta ao "Caixa inicial"
  // de Minhas configurações (lib/escopo.ts).
  (await cookies()).set(COOKIE_ESCOPO, escopo, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  revalidar();
}

/** Do painel principal: escolhe o caixa (PJ ou PF) e abre uma tela do Financeiro. */
export async function abrirCaixaAcao(f: FormData): Promise<void> {
  await trocarEscopoAcao(f);
  const destino = texto(f, 'destino');
  redirect(destino.startsWith('/financeiro') && !destino.startsWith('//') ? destino : '/financeiro');
}

export async function moverAbaAcao(f: FormData): Promise<void> {
  const acesso = await obterAcesso();
  const aba = texto(f, 'aba') as ChaveAba;
  if (!CHAVES_ABAS.includes(aba)) return;
  const atual = aplicarOrdem(CHAVES_ABAS, await lerPreferencia<string[]>(db(), acesso.usuarioId, PREF_ABAS, []));
  await salvarPreferencia(db(), acesso.usuarioId, PREF_ABAS, moverNaOrdem(atual, aba, texto(f, 'direcao') === 'subir' ? 'subir' : 'descer'));
  revalidar();
}

export async function restaurarAbasAcao(): Promise<void> {
  const acesso = await obterAcesso();
  await salvarPreferencia(db(), acesso.usuarioId, PREF_ABAS, []);
  revalidar();
}

// ---------------------------------------------------------------------------
// Categorias (tela de categorias e orçamento)
// ---------------------------------------------------------------------------

export async function criarCategoriaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const id = await criarCategoria(db(), acesso, {
      nome: texto(f, 'nome'),
      tipo: texto(f, 'tipo') === 'receita' ? 'receita' : 'despesa',
      escopo: escopoDe(f),
    });
    const limite = texto(f, 'limite');
    if (limite && texto(f, 'tipo') !== 'receita') await definirOrcamento(db(), acesso, id, paraCentavos(limite));
    revalidar();
    return 'Categoria criada.';
  });
}

export async function renomearCategoriaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await renomearCategoria(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'nome'));
    revalidar();
    return 'Nome alterado. Os lançamentos antigos passam a mostrar o nome novo.';
  });
}

export async function removerCategoriaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerCategoria(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Categoria removida das listas. Os lançamentos dela continuam guardados.';
  });
}

export async function restaurarCategoriaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await restaurarCategoria(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Categoria de volta.';
  });
}

/** Botões ↑ ↓: sem mensagem, a lista já mostra a nova ordem. */
export async function juntarCategoriasAcao(origemId: string, destinoId: string): Promise<Resultado> {
  return rodar(async () => {
    const r = await juntarCategorias(db(), await obterAcesso(), origemId, destinoId);
    revalidar();
    return `Categorias juntas. ${r.lancamentos} ${r.lancamentos === 1 ? 'lançamento mudou' : 'lançamentos mudaram'} de categoria.`;
  });
}

export async function moverCategoriaAcao(f: FormData): Promise<void> {
  await moverCategoria(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'direcao') === 'subir' ? 'subir' : 'descer');
  revalidar();
}

// ---------------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------------

export async function criarMetaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const fonte = texto(f, 'fonte') === 'saldo_escopo' ? 'saldo_escopo' : 'manual';
    await criarMeta(db(), await obterAcesso(), {
      escopo: escopoDe(f),
      nome: texto(f, 'nome'),
      valorAlvoCentavos: paraCentavos(texto(f, 'alvo')),
      icone: (texto(f, 'icone') || 'alvo') as never,
      fonte,
      valorAtualCentavos: fonte === 'manual' && texto(f, 'atual') ? paraCentavos(texto(f, 'atual')) : 0,
    });
    revalidar();
    return 'Meta criada.';
  });
}

export async function editarMetaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const dados: Parameters<typeof editarMeta>[3] = {};
    if (texto(f, 'nome')) dados.nome = texto(f, 'nome');
    if (texto(f, 'alvo')) dados.valorAlvoCentavos = paraCentavos(texto(f, 'alvo'));
    if (texto(f, 'icone')) dados.icone = texto(f, 'icone') as never;
    if (f.has('atual') && texto(f, 'atual')) dados.valorAtualCentavos = paraCentavos(texto(f, 'atual'));
    await editarMeta(db(), await obterAcesso(), texto(f, 'id'), dados);
    revalidar();
    return 'Meta atualizada.';
  });
}

export async function removerMetaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerMeta(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Meta removida.';
  });
}

export async function metaComemoradaAcao(id: string): Promise<void> {
  await marcarComemorada(db(), await obterAcesso(), id);
  revalidar();
}

export async function quadroMetasNoPainelAcao(f: FormData): Promise<void> {
  const acesso = await obterAcesso();
  await salvarPreferencia(db(), acesso.usuarioId, PREF_QUADRO_METAS, texto(f, 'mostrar') === 'sim');
  revalidar();
}
