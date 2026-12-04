'use server';
import { cookies, headers } from 'next/headers';
import { aparelhoRevogado, registrarAparelho, vincularContaDeLogin } from '@djboss/core';
import { db } from '@/lib/db';
import { supabaseServidor } from '@/lib/supabase/servidor';

const COOKIE_APARELHO = 'djb_aparelho';

function descreverAparelho(ua: string): string {
  const navegador = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const sistema = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'sistema desconhecido';
  return `${navegador} no ${sistema}`;
}

/** Chamado depois do código de dois fatores: identifica o aparelho e registra se é novo. */
export async function registrarAparelhoAtual(): Promise<void> {
  const supabase = await supabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (!user?.email || nivel?.currentLevel !== 'aal2') return;

  const usuarioId = await vincularContaDeLogin(db(), user.id, user.email);
  if (!usuarioId) return;

  const jar = await cookies();
  let id = jar.get(COOKIE_APARELHO)?.value;
  // Aparelho desconectado pelo administrador nunca volta: um novo login gera um identificador novo.
  if (!id || (await aparelhoRevogado(db(), usuarioId, id))) {
    id = crypto.randomUUID();
    jar.set(COOKIE_APARELHO, id, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 400 });
  }
  const ua = (await headers()).get('user-agent') ?? '';
  await registrarAparelho(db(), usuarioId, id, descreverAparelho(ua));
}
