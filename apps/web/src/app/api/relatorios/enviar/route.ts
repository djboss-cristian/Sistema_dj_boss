import { NextResponse } from 'next/server';
import { and, eq, isNull } from 'drizzle-orm';
import { modeloRelatorio } from '@djboss/db/schema';
import { carregarAcesso, executarCronSePuder } from '@djboss/core';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { gerarRelatorio, type PedidoGerador } from '@djboss/relatorios';
import { autorizacaoConfere } from '@/lib/segredo-cron';
import { enviarEmail } from '@/lib/email';
import { db } from '@/lib/db';

/**
 * Envio diário (9h) dos modelos de relatório por e-mail (Resend).
 * GET/POST com "Authorization: Bearer <CRON_SECRET>".
 * Cada modelo salvo com "enviar e-mail" ligado é gerado de novo e enviado uma vez por dia
 * (a data de competência é a do dia anterior, para o relatório do dia estar completo).
 * Sem RESEND_API_KEY, nada é enviado e o modelo fica para o próximo dia.
 * Rate limit no banco: 1 execução por minuto.
 */
const texto = (v: string | number | null) => (v === null ? '' : String(v));

/** Texto simples a partir das tabelas geradas (para o corpo do e-mail). */
export function textoDoRelatorio(tabelas: { titulo: string; colunas: { titulo: string }[]; linhas: (string | number | null)[][] }[]): string {
  return tabelas
    .map((t) => [t.titulo, t.colunas.map((c) => c.titulo).join(' | '), ...t.linhas.map((l) => l.map(texto).join(' | '))].join('\n'))
    .join('\n\n');
}

async function enviar(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || !autorizacaoConfere(req.headers.get('authorization'), segredo)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const d = db();
  if (!(await executarCronSePuder(d, segredo))) {
    return NextResponse.json({ ok: false, erro: 'Rate limit: aguarde 1 minuto entre execuções.' }, { status: 429 });
  }

  const hoje = hojeEmSaoPaulo();
  const modelos = await d
    .select()
    .from(modeloRelatorio)
    .where(and(eq(modeloRelatorio.enviarEmail, true), isNull(modeloRelatorio.apagadoEm)));
  const aEnviar = modelos.filter((m) => m.ultimoEnvio !== hoje);
  if (aEnviar.length === 0) return NextResponse.json({ ok: true, enviados: 0 });

  const r = { enviados: 0, semChave: 0, semPermissao: 0, comErro: 0 };
  for (const m of aEnviar) {
    const acesso = await carregarAcesso(d, m.criadoPor).catch(() => null);
    if (!acesso?.ativo) {
      r.semPermissao++;
      continue;
    }
    try {
      const p = m.parametros as unknown as PedidoGerador;
      const tabelas = await gerarRelatorio(d, acesso, p);
      const envio = await enviarEmail({ para: m.emails, assunto: `${m.nome} (${hoje})`, texto: textoDoRelatorio(tabelas) });
      if (!envio.enviado) {
        if (envio.motivo && /não configurado/.test(envio.motivo)) r.semChave++;
        else r.comErro++;
        continue;
      }
      await d.update(modeloRelatorio).set({ ultimoEnvio: hoje }).where(eq(modeloRelatorio.id, m.id));
      r.enviados++;
    } catch {
      r.comErro++;
    }
  }
  return NextResponse.json({ ok: true, ...r });
}

export const GET = enviar;
export const POST = enviar;
