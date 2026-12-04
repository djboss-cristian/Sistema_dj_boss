'use server';
import { revalidatePath } from 'next/cache';
import {
  MODULOS,
  ajustarPermissao,
  aplicarPerfil,
  criarPerfil,
  desconectarAparelho,
  desligarUsuario,
  editarPerfil,
  type BasePerfil,
  type Modulo,
  type Nivel,
} from '@djboss/core';
import { criarMetaVendedor, definirComissaoPadrao, desativarMetaVendedor } from '@djboss/crm';
import { paraCentavos } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { regraDoFormulario } from '@/lib/comissao';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { confirmarCodigo2FA, obterAcesso } from '@/lib/sessao';

const NIVEIS: Nivel[] = ['nenhum', 'ver', 'editar'];

/** Níveis do formulário (campos nivel_<área>); área ausente = sem acesso. */
function niveisDoFormulario(f: FormData): Partial<Record<Modulo, Nivel>> {
  const niveis: Partial<Record<Modulo, Nivel>> = {};
  for (const modulo of MODULOS) {
    const nivel = texto(f, `nivel_${modulo}`) as Nivel;
    if (NIVEIS.includes(nivel)) niveis[modulo] = nivel;
  }
  return niveis;
}

/** "Ajustar só para esta pessoa": muda as áreas alteradas e marca a pessoa como ajustada. */
export async function salvarPermissoes(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await confirmarCodigo2FA(texto(f, 'codigo'));
    const usuarioId = texto(f, 'usuarioId');
    for (const [modulo, nivel] of Object.entries(niveisDoFormulario(f)) as [Modulo, Nivel][]) {
      await ajustarPermissao(db(), acesso, usuarioId, modulo, nivel);
    }
    revalidatePath('/usuarios');
    return 'Permissões ajustadas e registradas no histórico.';
  });
}

export async function aplicarPerfilAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await confirmarCodigo2FA(texto(f, 'codigo'));
    await aplicarPerfil(db(), acesso, texto(f, 'usuarioId'), texto(f, 'perfilId'));
    revalidatePath('/usuarios');
    return 'Perfil aplicado. As permissões seguem o perfil.';
  });
}

export async function criarPerfilAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await criarPerfil(db(), await obterAcesso(), {
      nome: texto(f, 'nome'),
      base: texto(f, 'base') as BasePerfil,
      niveis: niveisDoFormulario(f),
    });
    revalidatePath('/usuarios');
    return 'Perfil criado.';
  });
}

export async function editarPerfilAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await confirmarCodigo2FA(texto(f, 'codigo'));
    await editarPerfil(db(), acesso, texto(f, 'perfilId'), {
      nome: texto(f, 'nome'),
      base: texto(f, 'base') as BasePerfil,
      niveis: niveisDoFormulario(f),
    });
    revalidatePath('/usuarios');
    return 'Perfil salvo. Quem usa o perfil sem ajuste já recebeu a mudança.';
  });
}

export async function salvarComissaoPadrao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await confirmarCodigo2FA(texto(f, 'codigo'));
    await definirComissaoPadrao(db(), acesso, texto(f, 'usuarioId'), { ...regraDoFormulario(f), verPagamentos: f.get('verPagamentos') === 'sim' });
    revalidatePath('/usuarios');
    return 'Comissão padrão salva.';
  });
}

export async function criarMetaDoVendedor(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const tipo = texto(f, 'tipo');
    const alvoTexto = texto(f, 'alvo');
    const alvo = tipo === 'shows' ? Number(alvoTexto) : paraCentavos(alvoTexto);
    if (!Number.isInteger(alvo) || alvo <= 0) throw new Error('Informe o alvo da meta.');
    await criarMetaVendedor(db(), await obterAcesso(), {
      vendedorId: texto(f, 'usuarioId'),
      tipo: tipo as 'valor_vendido',
      alvo,
      periodo: texto(f, 'periodo') as 'mensal',
      referencia: texto(f, 'referencia'),
    });
    revalidatePath('/usuarios');
    return 'Meta criada. O vendedor já vê em CRM › Metas.';
  });
}

export async function removerMetaDoVendedor(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desativarMetaVendedor(db(), await obterAcesso(), texto(f, 'metaId'));
    revalidatePath('/usuarios');
    return 'Meta removida.';
  });
}

export async function desligarPessoa(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await confirmarCodigo2FA(texto(f, 'codigo'));
    await desligarUsuario(db(), acesso, texto(f, 'usuarioId'));
    revalidatePath('/usuarios');
    return 'Acesso encerrado. A pessoa não entra mais a partir de agora.';
  });
}

export async function desconectarAparelhoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desconectarAparelho(db(), await obterAcesso(), texto(f, 'dispositivoId'));
    revalidatePath('/usuarios');
    return 'Aparelho desconectado. A sessão dele encerra na próxima ação.';
  });
}
