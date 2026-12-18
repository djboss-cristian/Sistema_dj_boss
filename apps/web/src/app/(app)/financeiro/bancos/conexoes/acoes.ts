'use server';
import { revalidatePath } from 'next/cache';
import { confirmarCodigo2FA, obterAcesso } from '@/lib/sessao';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import {
  decidirSolicitacao,
  listarSolicitacoes,
  montarAvisoDeSolicitacao,
  revogarSolicitacao,
  solicitarConexaoAdicional,
} from '@djboss/financeiro';
import { usuario } from '@djboss/db/schema';
import { enderecoDoSistema, enviarEmail } from '@/lib/email';

const revalidar = () => revalidatePath('/financeiro/bancos', 'layout');

/** O titular pede conexões adicionais (além da política de 1 PF + 1 PJ). */
export async function solicitarConexaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const id = await solicitarConexaoAdicional(db(), acesso, {
      escopo: texto(f, 'escopo') as 'pj' | 'pf',
      quantidade: texto(f, 'quantidade'),
      justificativa: texto(f, 'justificativa'),
    });
    // Aviso ao administrador por e-mail (só o link da área autenticada). Falha no envio não desfaz o pedido.
    try {
      const [s] = (await listarSolicitacoes(db(), acesso)).filter((x) => x.id === id);
      const donos = (await db().select({ nome: usuario.nome, email: usuario.email, papel: usuario.papel }).from(usuario))
        .filter((u) => u.papel === 'dono' && u.email)
        .map((u) => ({ nome: u.nome, email: u.email }));
      if (s) {
        const aviso = montarAvisoDeSolicitacao(s, donos, enderecoDoSistema());
        if (aviso) await enviarEmail(aviso);
      }
    } catch {
      // Intencional: o pedido já foi gravado; o aviso é só uma cortesia.
    }
    revalidar();
    return 'Pedido enviado. O administrador recebe o aviso e decide.';
  });
}

/** Aprovar/recusar/revogar é ação sensível: exige o código do app autenticador. */
export async function decidirSolicitacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    await confirmarCodigo2FA(texto(f, 'codigo'));
    const decisao = texto(f, 'decisao');
    const id = texto(f, 'id');
    if (decisao === 'revogar') {
      await revogarSolicitacao(db(), acesso, id, texto(f, 'motivo') || undefined);
      revalidar();
      return 'Liberação revogada. O histórico continua na auditoria.';
    }
    if (decisao !== 'aprovada' && decisao !== 'recusada') throw new Error('Decisão inválida.');
    await decidirSolicitacao(db(), acesso, id, decisao, {
      motivo: texto(f, 'motivo') || null,
      quantidade: texto(f, 'quantidade') ? Number(texto(f, 'quantidade')) : null,
      validadeDias: texto(f, 'validadeDias') ? Number(texto(f, 'validadeDias')) : null,
    });
    revalidar();
    return decisao === 'aprovada' ? 'Liberação aprovada.' : 'Pedido recusado.';
  });
}
