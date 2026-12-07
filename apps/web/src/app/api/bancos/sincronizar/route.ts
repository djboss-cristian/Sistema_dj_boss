import { NextResponse } from 'next/server';
import { autorizacaoConfere } from '@/lib/segredo-cron';
import { carregarAcesso, tem } from '@djboss/core';
import { conexoesAutomaticas, hojeEmSaoPaulo, sincronizarConexao } from '@djboss/financeiro';
import { buscarNoBanco } from '@/lib/bancos';
import { db } from '@/lib/db';

/**
 * Rotina diária: busca os movimentos de todas as conexões automáticas (Pluggy, Inter PJ, Sicredi PJ).
 * Agendar no mesmo horário dos avisos (ex.: 7h): GET ou POST com "Authorization: Bearer <CRON_SECRET>".
 * Cada busca roda em nome de quem criou a conexão e precisa que essa pessoa ainda edite o Financeiro.
 * Autorização vencida fica pausada (não busca) até alguém renovar em Bancos.
 * A resposta traz só contagens: nenhum movimento sai por aqui.
 * Rate limit: máximo 1 execução por minuto por segredo (evita abuso se segredo vazar).
 */
const cronRateLimit = new Map<string, number>();

async function sincronizar(req: Request) {
  const segredo = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization');
  if (!segredo || !autorizacaoConfere(auth, segredo)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  // Rate limit simples: 1 execução por minuto por segredo
  const agora = Date.now();
  const ultima = cronRateLimit.get(segredo) ?? 0;
  if (agora - ultima < 60_000) {
    return NextResponse.json({ ok: false, erro: 'Rate limit: aguarde 1 minuto entre execuções.' }, { status: 429 });
  }
  cronRateLimit.set(segredo, agora);
  const hoje = hojeEmSaoPaulo();
  const r = { buscadas: 0, novas: 0, pausadas: 0, comErro: 0, semPermissao: 0 };
  for (const c of await conexoesAutomaticas(db())) {
    const acesso = await carregarAcesso(db(), c.criadoPor).catch(() => null);
    if (!acesso?.ativo || !tem(acesso, 'financeiro', 'editar')) {
      r.semPermissao++;
      continue;
    }
    try {
      const res = await sincronizarConexao(db(), acesso, c.id, hoje, buscarNoBanco);
      r.buscadas++;
      r.novas += res.novas;
    } catch (e) {
      if (e instanceof Error && /vencida/.test(e.message)) r.pausadas++;
      else r.comErro++;
    }
  }
  return NextResponse.json({ ok: true, ...r });
}

export const GET = sincronizar;
export const POST = sincronizar;
