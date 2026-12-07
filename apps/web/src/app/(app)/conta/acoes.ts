'use server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import {
  TIPOS_DE_AVISO,
  desconectarOutrosAparelhos,
  salvarMinhaPreferencia,
} from '@djboss/core';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { COOKIE_ESCOPO } from '@/lib/escopo';
import { limitesDeSessao } from '@/lib/limites-sessao';
import { obterAcesso } from '@/lib/sessao';
import { supabaseServidor } from '@/lib/supabase/servidor';

/** Uso do dia a dia: bloqueio, telas iniciais e aparência. Tudo é da própria pessoa. */
export async function salvarUsoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const a = await obterAcesso();
    const cfg = await limitesDeSessao();
    await salvarMinhaPreferencia(db(), a, 'minutos_inatividade', Number(texto(f, 'minutos_inatividade')), cfg);
    await salvarMinhaPreferencia(db(), a, 'tela_inicial', texto(f, 'tela_inicial'), cfg);
    await salvarMinhaPreferencia(db(), a, 'escopo_inicial', texto(f, 'escopo_inicial'), cfg);
    await salvarMinhaPreferencia(db(), a, 'ocultar_saldos', f.get('ocultar_saldos') === 'on', cfg);
    await salvarMinhaPreferencia(db(), a, 'agenda_vista', texto(f, 'agenda_vista'), cfg);
    await salvarMinhaPreferencia(db(), a, 'tamanho_texto', texto(f, 'tamanho_texto'), cfg);
    await salvarMinhaPreferencia(db(), a, 'densidade', texto(f, 'densidade'), cfg);
    // O "Caixa inicial" novo vale já: esquece o caixa escolhido nesta sessão.
    (await cookies()).delete(COOKIE_ESCOPO);
    revalidatePath('/', 'layout');
    return 'Preferências salvas.';
  });
}

export async function salvarAvisosAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const a = await obterAcesso();
    const cfg = await limitesDeSessao();
    const tipos = TIPOS_DE_AVISO.filter((t) => f.get(`tipo_${t}`) === 'on');
    const canais = (['push', 'email'] as const).filter((c) => f.get(`canal_${c}`) === 'on');
    await salvarMinhaPreferencia(
      db(),
      a,
      'avisos',
      { tipos, canais, silencioDe: texto(f, 'silencioDe'), silencioAte: texto(f, 'silencioAte') },
      cfg,
    );
    revalidatePath('/conta');
    return 'Avisos salvos.';
  });
}

/**
 * Trocar senha: confere a senha atual num cliente à parte (a sessão atual, com 2FA, não é tocada)
 * e só então grava a nova. A senha nunca é guardada nem registrada.
 */
export async function trocarSenhaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await obterAcesso();
    const atual = String(f.get('atual') ?? '');
    const nova = String(f.get('nova') ?? '');
    const confirmar = String(f.get('confirmar') ?? '');
    if (nova.length < 10) throw new Error('A nova senha precisa ter pelo menos 10 caracteres.');
    if (nova !== confirmar) throw new Error('A confirmação não é igual à nova senha.');
    if (nova === atual) throw new Error('A nova senha precisa ser diferente da atual.');

    const supabase = await supabaseServidor();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) throw new Error('Entre de novo para trocar a senha.');

    const conferencia = createClient(env.supabaseUrl, env.supabaseChave, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: erroAtual } = await conferencia.auth.signInWithPassword({ email: user.email, password: atual });
    if (erroAtual) throw new Error('A senha atual está incorreta.');
    await conferencia.auth.signOut({ scope: 'local' });

    const { error } = await supabase.auth.updateUser({ password: nova });
    if (error) {
      throw new Error(/different|same/i.test(error.message) ? 'A nova senha precisa ser diferente da anterior.' : 'Não foi possível trocar a senha. Tente de novo.');
    }
    return 'Senha trocada.';
  });
}

/** Passo do servidor de "Sair dos outros aparelhos"; o navegador encerra as sessões em seguida. */
export async function sairDosOutrosAparelhosAcao(_: Resultado, __: FormData): Promise<Resultado> {
  return rodar(async () => {
    const a = await obterAcesso();
    const atual = (await cookies()).get('djb_aparelho')?.value ?? '';
    const n = await desconectarOutrosAparelhos(db(), a, atual);
    return n === 0 ? 'Não havia outros aparelhos conectados.' : n === 1 ? '1 aparelho desconectado.' : `${n} aparelhos desconectados.`;
  });
}
