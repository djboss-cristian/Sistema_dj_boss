'use server';
import { cookies, headers } from 'next/headers';
import { aparelhoRevogado, registrarAparelho, vincularContaDeLogin } from '@djboss/core';
import { db } from '@/lib/db';
import { supabaseServidor } from '@/lib/supabase/servidor';
import { verificarTurnstileDoFormulario } from '@/lib/turnstile';

/**
 * Valida o token Turnstile no servidor ANTES do login.
 * Sem TURNSTILE_SECRET_KEY configurada, não bloqueia (widget também não aparece).
 * Com a chave, token ausente/inválido impede a tentativa — o bypass client-side não passa.
 * Exceção: em localhost/127.0.0.1 o widget pode não rodar (sitekey atrelada ao domínio de produção),
 * então o bloqueio por token ausente é dispensado só no host local. Em produção, sempre exige.
 */
export async function verificarTurnstileAntesDoLogin(token: string | null): Promise<{ ok: boolean; erro?: string }> {
  const h = await headers();
  const host = (h.get('host') ?? '').split(':')[0].trim().toLowerCase();
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip')?.trim() || null;
  const r = await verificarTurnstileDoFormulario(token, ip, { permitirSemTokenEmLocal: local });
  return r.ok ? { ok: true } : { ok: false, erro: r.motivo ?? 'Verificação de segurança falhou. Tente de novo.' };
}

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
    // Em HTTP local (localhost) o navegador recusa cookie `secure`; fora daí, só HTTPS.
  const proto = (await headers()).get('x-forwarded-proto')?.split(',')[0]?.trim() ?? '';
  const host = (await headers()).get('host') ?? '';
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('[::1]');
  jar.set(COOKIE_APARELHO, id, {
    httpOnly: true,
    secure: proto === 'https' || (!local && proto !== 'http'),
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 400,
  });
  }
  const ua = (await headers()).get('user-agent') ?? '';
  await registrarAparelho(db(), usuarioId, id, descreverAparelho(ua));
}
