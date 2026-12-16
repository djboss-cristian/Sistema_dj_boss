import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import {
  aparelhoRevogado,
  carregarAcesso,
  decidirAparelho,
  ehAdministrador,
  podeVerRelatorioFinanceiro,
  registrarNegacaoSegura,
  tem,
  vincularContaDeLogin,
  type Acesso,
  type Modulo,
  type MotivoNegacao,
} from '@djboss/core';
import { bancoConfigurado, supabaseConfigurado } from './env';
import { db } from './db';
import { supabaseServidor } from './supabase/servidor';

/**
 * Camada de acesso a dados: toda página e toda ação começa aqui.
 * Exige login, dois fatores (AAL2) e cadastro ativo. Lê as permissões do banco a cada requisição.
 */
export const obterAcesso = cache(async (): Promise<Acesso> => {
  if (!supabaseConfigurado() || !bancoConfigurado()) redirect('/configuracao-pendente');

  const supabase = await supabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) redirect('/entrar');

  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (nivel?.currentLevel !== 'aal2') {
    redirect(nivel?.nextLevel === 'aal2' ? '/entrar/verificar' : '/entrar/configurar-2fa');
  }

  const usuarioId = await vincularContaDeLogin(db(), user.id, user.email);
  if (!usuarioId) redirect('/entrar?motivo=sem-cadastro');

  const acesso = await carregarAcesso(db(), usuarioId);
  if (!acesso.ativo) redirect('/entrar?motivo=sem-cadastro');

  // Aparelho desconectado pelo administrador: a página de entrada encerra a sessão no navegador.
  // Sem o cookie do aparelho, a sessão não pode ser revogada: pede novo login, que emite o cookie.
  const aparelho = (await cookies()).get('djb_aparelho')?.value ?? '';
  const situacao = decidirAparelho(aparelho, aparelho ? await aparelhoRevogado(db(), usuarioId, aparelho) : false);
  if (situacao === 'revogado') redirect('/entrar?motivo=aparelho-desconectado');
  if (situacao === 'desconhecido') redirect('/entrar?motivo=aparelho-desconhecido');
  return acesso;
});

/** Registra a negação na auditoria (sem vazar detalhe ao cliente) e mantém o 404. */
async function registrarENotFound(
  acesso: Acesso,
  motivo: MotivoNegacao,
  recurso: string,
  nivel?: string,
): Promise<never> {
  await registrarNegacaoSegura(db(), { usuarioId: acesso.usuarioId, motivo, recurso, nivel: nivel ?? null });
  return notFound();
}

/** Para páginas de módulo: sem permissão, a página simplesmente não existe (404). */
export async function exigirModulo(modulo: Modulo, nivel: 'ver' | 'editar' = 'ver'): Promise<Acesso> {
  const acesso = await obterAcesso();
  if (!tem(acesso, modulo, nivel)) await registrarENotFound(acesso, 'sem_modulo', modulo, nivel);
  return acesso;
}

/** Relatórios financeiros (DRE, contador, mês a mês, previsão, dívidas, consórcio): Relatórios financeiros + Financeiro. */
export async function exigirRelatorioFinanceiro(): Promise<Acesso> {
  const acesso = await obterAcesso();
  if (!podeVerRelatorioFinanceiro(acesso)) await registrarENotFound(acesso, 'sem_relatorio_financeiro', 'relatorios_financeiros', 'ver');
  return acesso;
}

/** Área de Relatórios: basta ter Relatórios comerciais ou poder ver os financeiros. */
export async function exigirAlgumRelatorio(): Promise<Acesso> {
  const acesso = await obterAcesso();
  if (!tem(acesso, 'relatorios', 'ver') && !podeVerRelatorioFinanceiro(acesso)) {
    await registrarENotFound(acesso, 'sem_relatorio_financeiro', 'relatorios', 'ver');
  }
  return acesso;
}

export async function exigirAdministradorOu404(): Promise<Acesso> {
  const acesso = await obterAcesso();
  if (!ehAdministrador(acesso)) await registrarENotFound(acesso, 'sem_admin', 'usuarios');
  return acesso;
}

/**
 * Confirmação extra para ações sensíveis (alterar permissões, transferir carteira, exportar base):
 * pede de novo o código do app autenticador.
 */
export async function confirmarCodigo2FA(codigo: string): Promise<void> {
  const limpo = codigo.replace(/\D/g, '');
  if (limpo.length !== 6) throw new Error('Digite os 6 números do app autenticador.');
  const supabase = await supabaseServidor();
  const { data } = await supabase.auth.mfa.listFactors();
  const fator = data?.totp?.[0];
  if (!fator) throw new Error('Configure o app autenticador antes de continuar.');
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: limpo });
  if (error) throw new Error('Código incorreto ou vencido. Confira o app e tente de novo.');
}
