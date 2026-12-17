import { NextResponse } from 'next/server';
import { autorizacaoConfere } from '@/lib/segredo-cron';
import { expurgarVencidos } from '@djboss/core';
import { hojeEmSaoPaulo, lerConfiguracao } from '@djboss/financeiro';
import { executarCronSePuder } from '@djboss/core';
import { removerArquivos } from '@/lib/armazenamento';
import { db } from '@/lib/db';

/**
 * Limpeza agendada da Lixeira (rodar uma vez por dia): apaga de vez o que está na lixeira há mais
 * dias do que o prazo da Configuração (lixeira_dias, padrão 30) e remove os arquivos do armazenamento.
 * Chamada: GET ou POST com o cabeçalho "Authorization: Bearer <CRON_SECRET>".
 * Falha ao remover arquivo é registrada e não desfaz a limpeza do banco.
 * Rate limit: máximo 1 execução por minuto por segredo (evita abuso se o segredo vazar).
 * O agendamento em si (cron do provedor) não está configurado aqui: só esta rota.
 */

async function limpar(req: Request) {
  const segredo = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization');
  if (!segredo || !autorizacaoConfere(auth, segredo)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  // Rate limit no banco: 1 execução por minuto por segredo (funciona com várias instâncias).
  const autorizado = await executarCronSePuder(db(), segredo);
  if (!autorizado) {
    return NextResponse.json({ ok: false, erro: 'Rate limit: aguarde 1 minuto entre execuções.' }, { status: 429 });
  }

  try {
    const dias = Number(await lerConfiguracao(db(), 'lixeira_dias'));
    const { lotes, arquivos } = await expurgarVencidos(db(), hojeEmSaoPaulo(), dias);
    const { removidos, falhas } = await removerArquivos(arquivos);
    return NextResponse.json({ ok: true, lotes, arquivos: removidos, falhasNoArmazenamento: falhas });
  } catch (e) {
    console.error('Lixeira: a limpeza agendada falhou.', e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, erro: 'A limpeza não terminou. Veja o registro do servidor.' }, { status: 500 });
  }
}

export const GET = limpar;
export const POST = limpar;
