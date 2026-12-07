import { and, eq, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { caixa, cartao, conta } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { validar } from './validar';

export type Caixa = typeof caixa.$inferSelect;
export type Conta = typeof conta.$inferSelect;
export type Cartao = typeof cartao.$inferSelect;

export const CAIXAS_PADRAO = [
  { nome: 'Operacional PJ', tipo: 'operacional_pj' },
  { nome: 'Pessoal PF', tipo: 'pessoal_pf' },
  { nome: 'Reserva empresarial', tipo: 'reserva' },
] as const;

const ultimosDigitos = z
  .string()
  .trim()
  .regex(/^\d{4}$/, 'Informe só os 4 últimos dígitos. O número completo nunca é guardado.');

const dia = (rotulo: string) =>
  z.number().int().min(1, `${rotulo}: informe um dia entre 1 e 31.`).max(31, `${rotulo}: informe um dia entre 1 e 31.`);

export const esquemaConta = z.object({
  caixaId: z.uuid(),
  banco: z.string().trim().min(1, 'Informe o banco.'),
  apelido: z.string().trim().min(1, 'Dê um nome para a conta.'),
  ultimosDigitos,
});

export const esquemaCartao = z.object({
  caixaId: z.uuid(),
  apelido: z.string().trim().min(1, 'Dê um nome para o cartão.'),
  bandeira: z.string().trim().min(1, 'Informe a bandeira.'),
  ultimosDigitos,
  diaFechamento: dia('Dia de fechamento'),
  diaVencimento: dia('Dia de vencimento'),
  limiteCentavos: z.number().int().positive('Limite: informe um valor maior que zero.').nullish(),
  alertaLimitePct: z
    .number()
    .int()
    .min(1, 'Aviso de limite: informe de 1 a 100%.')
    .max(100, 'Aviso de limite: informe de 1 a 100%.')
    .optional(),
  contaDebitoId: z.uuid().nullish().or(z.literal('').transform(() => null)),
});

export const esquemaEdicaoCartao = esquemaCartao.pick({ limiteCentavos: true, alertaLimitePct: true, contaDebitoId: true });


const soAtivos = (coluna: AnyPgColumn, incluirInativos?: boolean): SQL | undefined =>
  incluirInativos ? undefined : eq(coluna, true);

export async function listarCaixas(db: Db, acesso: Acesso, opcoes: { incluirInativos?: boolean } = {}): Promise<Caixa[]> {
  exigir(acesso, 'financeiro', 'ver');
  return db.select().from(caixa).where(soAtivos(caixa.ativo, opcoes.incluirInativos)).orderBy(caixa.criadoEm);
}

/** Cria os três caixas do financeiro, se ainda não existirem. Pode ser chamado mais de uma vez. */
export async function criarCaixasPadrao(db: Db, acesso: Acesso): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const existentes = await tx.select({ tipo: caixa.tipo }).from(caixa);
    const tipos = new Set(existentes.map((c) => c.tipo));
    const faltando = CAIXAS_PADRAO.filter((c) => !tipos.has(c.tipo));
    if (faltando.length) {
      await tx.insert(caixa).values(faltando.map((c) => ({ ...c, criadoPor: acesso.usuarioId })));
    }
  });
}

export async function desativarCaixa(db: Db, acesso: Acesso, caixaId: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    await tx.update(caixa).set({ ativo: false }).where(eq(caixa.id, caixaId));
  });
}

async function exigirCaixaAtivo(tx: Db, caixaId: string): Promise<void> {
  const [c] = await tx.select().from(caixa).where(and(eq(caixa.id, caixaId), eq(caixa.ativo, true)));
  if (!c) throw new Error('Caixa não encontrado ou desativado.');
}

export async function listarContas(db: Db, acesso: Acesso, opcoes: { incluirInativos?: boolean } = {}): Promise<Conta[]> {
  exigir(acesso, 'financeiro', 'ver');
  return db.select().from(conta).where(soAtivos(conta.ativo, opcoes.incluirInativos)).orderBy(conta.apelido);
}

export async function criarConta(db: Db, acesso: Acesso, dados: z.input<typeof esquemaConta>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaConta, dados);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    await exigirCaixaAtivo(tx, d.caixaId);
    const [c] = await tx.insert(conta).values({ ...d, criadoPor: acesso.usuarioId }).returning({ id: conta.id });
    return c!.id;
  });
}

export async function desativarConta(db: Db, acesso: Acesso, contaId: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    await tx.update(conta).set({ ativo: false }).where(eq(conta.id, contaId));
  });
}

export async function listarCartoes(db: Db, acesso: Acesso, opcoes: { incluirInativos?: boolean } = {}): Promise<Cartao[]> {
  exigir(acesso, 'financeiro', 'ver');
  return db.select().from(cartao).where(soAtivos(cartao.ativo, opcoes.incluirInativos)).orderBy(cartao.apelido);
}

/** A conta do débito precisa existir, estar ativa e ser do mesmo caixa do cartão. */
async function exigirContaDoDebito(tx: Db, contaId: string, caixaId: string): Promise<void> {
  const [ct] = await tx.select().from(conta).where(and(eq(conta.id, contaId), eq(conta.ativo, true)));
  if (!ct) throw new Error('Conta do débito não encontrada ou desativada.');
  if (ct.caixaId !== caixaId) throw new Error('A conta do débito é de outro caixa. Escolha uma conta do mesmo caixa do cartão.');
}

export async function criarCartao(db: Db, acesso: Acesso, dados: z.input<typeof esquemaCartao>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaCartao, dados);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    await exigirCaixaAtivo(tx, d.caixaId);
    if (d.contaDebitoId) await exigirContaDoDebito(tx, d.contaDebitoId, d.caixaId);
    const [c] = await tx
      .insert(cartao)
      .values({ ...d, limiteCentavos: d.limiteCentavos ?? null, contaDebitoId: d.contaDebitoId ?? null, criadoPor: acesso.usuarioId })
      .returning({ id: cartao.id });
    return c!.id;
  });
}

/**
 * Ajusta limite, percentual do aviso e conta do débito. Só muda o que vier no pedido;
 * `limiteCentavos: null` tira o limite e `contaDebitoId: null` tira o débito.
 */
export async function editarCartao(db: Db, acesso: Acesso, cartaoId: string, dados: z.input<typeof esquemaEdicaoCartao>): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaEdicaoCartao, dados);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [k] = await tx.select().from(cartao).where(eq(cartao.id, cartaoId));
    if (!k) throw new Error('Cartão não encontrado.');
    const mudanca: Partial<typeof cartao.$inferInsert> = {};
    if (d.limiteCentavos !== undefined) mudanca.limiteCentavos = d.limiteCentavos;
    if (d.alertaLimitePct !== undefined) mudanca.alertaLimitePct = d.alertaLimitePct;
    if (d.contaDebitoId !== undefined) {
      if (d.contaDebitoId) await exigirContaDoDebito(tx, d.contaDebitoId, k.caixaId);
      mudanca.contaDebitoId = d.contaDebitoId;
    }
    if (Object.keys(mudanca).length) await tx.update(cartao).set(mudanca).where(eq(cartao.id, cartaoId));
  });
}

export async function desativarCartao(db: Db, acesso: Acesso, cartaoId: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, async (tx) => {
    await tx.update(cartao).set({ ativo: false }).where(eq(cartao.id, cartaoId));
  });
}
