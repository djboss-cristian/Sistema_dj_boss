import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from './teste';
import { auditoria, caixa, cartao, categoria, fatura, lancamento, usuario } from './schema';
import type { Db } from './cliente';

let db: Db;
let fechar: () => Promise<void>;
let donoId: string;
let caixaId: string;
let categoriaId: string;
let faturaId: string;
let cartaoId: string;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  donoId = u!.id;
  const [c] = await db.insert(caixa).values({ nome: 'Operacional PJ', tipo: 'operacional_pj' }).returning();
  caixaId = c!.id;
  const [cat] = await db.insert(categoria).values({ nome: 'Administrativo', tipo: 'despesa' }).returning();
  categoriaId = cat!.id;
  const [k] = await db
    .insert(cartao)
    .values({ caixaId, apelido: 'Cartão', bandeira: 'Exemplo', ultimosDigitos: '1111', diaFechamento: 3, diaVencimento: 10 })
    .returning();
  cartaoId = k!.id;
  const [f] = await db
    .insert(fatura)
    .values({ cartaoId, mesReferencia: '2026-12-01', fechamento: '2026-12-03', vencimento: '2026-12-10' })
    .returning();
  faturaId = f!.id;
});
afterAll(() => fechar());

const despesa = (extra: Partial<typeof lancamento.$inferInsert> = {}) => ({
  tipo: 'despesa' as const,
  categoriaId,
  descricao: 'Internet (exemplo)',
  valorCentavos: 10000,
  competencia: '2026-12-01',
  vencimento: '2026-12-10',
  caixaId,
  formaPagamento: 'pix' as const,
  criadoPor: donoId,
  ...extra,
});

describe('lançamento no banco', () => {
  it('não pode ser apagado', async () => {
    const [l] = await db.insert(lancamento).values(despesa()).returning();
    expect(await mensagemDeErro(db.delete(lancamento).where(eq(lancamento.id, l!.id)))).toMatch(/não pode ser excluído/);
  });

  it('cancelamento exige motivo', async () => {
    const [l] = await db.insert(lancamento).values(despesa()).returning();
    expect(
      await mensagemDeErro(db.update(lancamento).set({ status: 'cancelado' }).where(eq(lancamento.id, l!.id))),
    ).toMatch(/lancamento_cancelado_com_motivo/);
  });

  it('cancelado não volta a valer', async () => {
    const [l] = await db.insert(lancamento).values(despesa()).returning();
    await db.update(lancamento).set({ status: 'cancelado', motivoCancelamento: 'Lançado em dobro' }).where(eq(lancamento.id, l!.id));
    expect(
      await mensagemDeErro(db.update(lancamento).set({ status: 'previsto' }).where(eq(lancamento.id, l!.id))),
    ).toMatch(/não pode ser reativado/);
  });

  it('só despesa fora do cartão pode ficar sem valor', async () => {
    await db.insert(lancamento).values(despesa({ valorCentavos: null }));
    expect(
      await mensagemDeErro(db.insert(lancamento).values(despesa({ tipo: 'receita', valorCentavos: null }))),
    ).toMatch(/lancamento_pendente_so_despesa/);
  });

  it('não aceita valor zero ou negativo', async () => {
    expect(await mensagemDeErro(db.insert(lancamento).values(despesa({ valorCentavos: 0 })))).toMatch(/lancamento_valor_positivo/);
  });

  it('pago precisa de valor e data de pagamento', async () => {
    expect(await mensagemDeErro(db.insert(lancamento).values(despesa({ status: 'pago' })))).toMatch(/lancamento_pago_completo/);
  });

  it('fatura aceita um único pagamento ativo', async () => {
    const pagamento = {
      tipo: 'pagamento_fatura' as const,
      descricao: 'Pagamento da fatura',
      valorCentavos: 5000,
      competencia: '2026-12-01',
      vencimento: '2026-12-10',
      caixaId,
      faturaPagaId: faturaId,
      formaPagamento: 'boleto' as const,
      criadoPor: donoId,
    };
    const [p] = await db.insert(lancamento).values(pagamento).returning();
    expect(await mensagemDeErro(db.insert(lancamento).values(pagamento))).toMatch(/lancamento_um_pagamento_por_fatura/);
    // Cancelado o primeiro, um novo pagamento é aceito.
    await db.update(lancamento).set({ status: 'cancelado', motivoCancelamento: 'Valor errado' }).where(eq(lancamento.id, p!.id));
    await db.insert(lancamento).values(pagamento);
  });

  it('compra no cartão precisa da fatura e de forma cartão de crédito', async () => {
    expect(await mensagemDeErro(db.insert(lancamento).values(despesa({ cartaoId })))).toMatch(/lancamento_compra_cartao/);
    expect(
      await mensagemDeErro(db.insert(lancamento).values(despesa({ cartaoId, faturaId, formaPagamento: 'cartao_credito' }))),
    ).toMatch(/lancamento_compra_cartao/);
    await db.insert(lancamento).values(despesa({ cartaoId, faturaId, formaPagamento: 'cartao_credito', dataCompra: '2026-12-01' }));
  });

  it('transferência precisa de caixa de destino diferente', async () => {
    const t = { tipo: 'transferencia' as const, categoriaId: null, formaPagamento: 'pix' as const };
    expect(await mensagemDeErro(db.insert(lancamento).values(despesa({ ...t, caixaDestinoId: caixaId })))).toMatch(
      /lancamento_transferencia/,
    );
  });

  it('é auditado', async () => {
    const id = await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.usuario_id', ${donoId}, true)`);
      const [l] = await tx.insert(lancamento).values(despesa()).returning();
      return l!.id;
    });
    const [a] = await db.select().from(auditoria).where(eq(auditoria.registroId, id));
    expect(a).toMatchObject({ tabela: 'lancamento', acao: 'INSERT', usuarioId: donoId });
  });
});
