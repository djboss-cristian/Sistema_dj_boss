/**
 * Formulário público de lead (link da bio e do site). Cria o lead já estruturado:
 * cliente (cadastro incompleto) na carteira do dono e a negociação na etapa "lead".
 * Proteção contra envio em massa: campo isca, limite por origem (por minuto e por hora),
 * limite diário geral e validação estrita.
 */
import { createHash } from 'node:crypto';
import { and, asc, count, eq, gte } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { cliente, clienteContato, envioPublico, negociacao, negociacaoHistorico, usuario } from '@djboss/db/schema';
import { executarComo, normalizarTelefone } from '@djboss/core';

export const LIMITE_POR_HORA = 5;
export const LIMITE_POR_DIA = 200;
// Janela adicional: máximo 2 envios por minuto da mesma origem (anti-burst)
export const LIMITE_POR_MINUTO = 2;
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const ERRO_LIMITE = 'Muitos envios em pouco tempo. Tente de novo mais tarde ou chame no WhatsApp.';

/** Resumo do IP com o dia: permite contar envios sem guardar o IP. */
export function chaveDeEnvio(ip: string, dia: string): string {
  return createHash('sha256').update(`djboss-lead|${dia}|${ip}`).digest('hex');
}

export interface DadosLead {
  nome: string;
  cidade: string;
  uf?: string;
  dataDesejada?: string;
  tipoEvento?: string;
  whatsapp: string;
  /** Campo isca: invisível para pessoas. Preenchido = robô. */
  site?: string;
}

const hojeEm = (agora: Date) => agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

const esquema = (hoje: string) =>
  z.object({
    nome: z.string().trim().min(1, 'Informe seu nome ou o nome da casa.').max(120, 'Nome: no máximo 120 caracteres.'),
    cidade: z.string().trim().min(1, 'Informe a cidade do evento.').max(100, 'Cidade: no máximo 100 caracteres.'),
    uf: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v == null || UFS.includes(v), 'UF inválida: use a sigla do estado, ex.: PR.'),
    dataDesejada: z
      .string()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v == null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= hoje), 'A data desejada precisa ser hoje ou depois.'),
    tipoEvento: z
      .string()
      .trim()
      .max(80, 'Tipo de evento: no máximo 80 caracteres.')
      .optional()
      .transform((v) => v || null),
    whatsapp: z.string().transform((v, ctx) => {
      try {
        const t = normalizarTelefone(v);
        if (t) return t;
        ctx.addIssue({ code: 'custom', message: 'Informe o WhatsApp com DDD.' });
      } catch (e) {
        ctx.addIssue({ code: 'custom', message: (e as Error).message });
      }
      return z.NEVER;
    }),
  });

export async function receberLead(db: Db, dados: DadosLead, opcoes: { chave: string; agora?: Date }): Promise<void> {
  const agora = opcoes.agora ?? new Date();
  const umMinuto = new Date(agora.getTime() - 60_000);
  const umaHora = new Date(agora.getTime() - 3_600_000);
  const umDia = new Date(agora.getTime() - 86_400_000);
  const [{ n: daOrigem }] = (await db
    .select({ n: count() })
    .from(envioPublico)
    .where(and(eq(envioPublico.chave, opcoes.chave), gte(envioPublico.criadoEm, umaHora)))) as [{ n: number }];
  const [{ n: doDia }] = (await db.select({ n: count() }).from(envioPublico).where(gte(envioPublico.criadoEm, umDia))) as [{ n: number }];
  if (daOrigem >= LIMITE_POR_HORA || doDia >= LIMITE_POR_DIA) throw new Error(ERRO_LIMITE);

  // Anti-rajada: no máximo 2 envios por minuto da mesma origem.
  const [{ n: doMinuto }] = (await db
    .select({ n: count() })
    .from(envioPublico)
    .where(and(eq(envioPublico.chave, opcoes.chave), gte(envioPublico.criadoEm, umMinuto)))) as [{ n: number }];
  if (doMinuto >= LIMITE_POR_MINUTO) throw new Error(ERRO_LIMITE);

  await db.insert(envioPublico).values({ chave: opcoes.chave, criadoEm: agora });

  // Robô: responde como se tivesse dado certo, sem gravar nada.
  if (dados.site?.trim()) return;

  const r = esquema(hojeEm(agora)).safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  const d = r.data;

  const [dono] = await db
    .select({ id: usuario.id })
    .from(usuario)
    .where(and(eq(usuario.papel, 'dono'), eq(usuario.ativo, true)))
    .orderBy(asc(usuario.criadoEm))
    .limit(1);
  if (!dono) throw new Error('Formulário indisponível no momento. Chame no WhatsApp.');

  await executarComo(db, dono.id, async (tx) => {
    // Mesmo WhatsApp já cadastrado: a negociação vai para o cliente existente (fica com quem cadastrou primeiro).
    const [existente] = await tx
      .select({ clienteId: clienteContato.clienteId })
      .from(clienteContato)
      .innerJoin(cliente, eq(cliente.id, clienteContato.clienteId))
      .where(and(eq(clienteContato.whatsapp, d.whatsapp), eq(clienteContato.removido, false), vivo(cliente)))
      .limit(1);
    let clienteId = existente?.clienteId;
    if (!clienteId) {
      const [c] = await tx
        .insert(cliente)
        .values({ nome: d.nome, cidade: d.cidade, uf: d.uf, cadastroIncompleto: true, carteiraVendedorId: dono.id, cadastradoPor: dono.id })
        .returning({ id: cliente.id });
      clienteId = c!.id;
      await tx.insert(clienteContato).values({ clienteId, responsavel: d.nome, whatsapp: d.whatsapp, criadoPor: dono.id });
    }
    const [n] = await tx
      .insert(negociacao)
      .values({
        clienteId,
        titulo: `${d.tipoEvento ?? 'Evento'} em ${d.cidade}`.slice(0, 150),
        origem: 'formulario',
        dataDesejada: d.dataDesejada,
        tipoEvento: d.tipoEvento,
        observacoes: existente ? `Pedido pelo formulário do site, em nome de: ${d.nome}` : null,
        criadoPor: dono.id,
      })
      .returning({ id: negociacao.id });
    await tx.insert(negociacaoHistorico).values({ negociacaoId: n!.id, tipo: 'etapa', de: null, para: 'lead', texto: 'Formulário do site', usuarioId: dono.id });
  });
}
