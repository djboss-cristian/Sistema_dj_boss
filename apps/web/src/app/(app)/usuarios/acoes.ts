'use server';
import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { MODULOS, criarUsuario, definirPermissao, desligarUsuario, type Modulo, type Nivel } from '@djboss/core';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { confirmarCodigo2FA, obterAcesso } from '@/lib/sessao';

const PAPEIS = ['financeiro', 'vendedor', 'producao'] as const;
const NIVEIS: Nivel[] = ['nenhum', 'ver', 'editar'];

/** Envia o convite de login pelo Supabase. Só funciona com a chave de serviço configurada no servidor. */
async function convidar(email: string): Promise<boolean> {
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) return false;
  const admin = createClient(env.supabaseUrl, chave, { auth: { persistSession: false } });
  const { error } = await admin.auth.admin.inviteUserByEmail(email);
  return !error;
}

export async function adicionarPessoa(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const papel = texto(f, 'papel') as (typeof PAPEIS)[number];
    if (!PAPEIS.includes(papel)) throw new Error('Escolha um papel.');
    const email = texto(f, 'email');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Informe um e-mail válido.');
    await criarUsuario(db(), acesso, { nome: texto(f, 'nome'), email, papel });
    revalidatePath('/usuarios');
    return (await convidar(email))
      ? 'Pessoa adicionada. O convite de acesso foi enviado por e-mail.'
      : 'Pessoa adicionada. Crie o login dela no painel do Supabase com o mesmo e-mail.';
  });
}

export async function salvarPermissoes(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await confirmarCodigo2FA(texto(f, 'codigo'));
    const usuarioId = texto(f, 'usuarioId');
    for (const modulo of MODULOS as Modulo[]) {
      const nivel = texto(f, `nivel_${modulo}`) as Nivel;
      if (NIVEIS.includes(nivel)) await definirPermissao(db(), acesso, usuarioId, modulo, nivel);
    }
    revalidatePath('/usuarios');
    return 'Permissões salvas e registradas no histórico.';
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
