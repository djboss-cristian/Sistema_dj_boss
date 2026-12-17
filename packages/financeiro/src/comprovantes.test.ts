import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { funcao, pessoa } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import { comprovanteDoReembolso, comprovanteDoVale } from './index';
import { criarAdiantamento } from './adiantamentos';
import { criarLancamento } from './lancamentos';

let c: Awaited<ReturnType<typeof montarCenario>>;
let funcionario: string;

beforeAll(async () => {
  c = await montarCenario();
  const [f] = await c.db.insert(funcao).values({ nome: 'Técnico de som' }).returning({ id: funcao.id });
  const [p] = await c.db
    .insert(pessoa)
    .values({ nomeCompleto: 'Joana Exemplo', funcaoId: f!.id, criadoPor: c.dono.usuarioId })
    .returning();
  funcionario = p!.id;
});
afterAll(() => c.fechar());

const ehPdf = (b: Uint8Array) => b.length > 500 && new TextDecoder().decode(b.slice(0, 5)) === '%PDF-';

describe('comprovantes de funcionário', () => {
  it('vale: mostra entregue, gastos e saldo a devolver', async () => {
    const valeId = await criarAdiantamento(c.db, c.financeiro, {
      pessoaId: funcionario,
      caixaId: c.caixas.pj,
      contaId: c.contaPj,
      valorCentavos: 50000,
      data: '2026-12-01',
      descricao: 'Vale de viagem',
    });
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Combustível (exemplo)',
      valorCentavos: 12345,
      vencimento: '2026-12-03',
      caixaId: c.caixas.pj,
      categoriaId: c.cat('Administrativo'),
      formaPagamento: 'dinheiro',
      adiantamentoId: valeId,
      status: 'pago',
      dataPagamento: '2026-12-03',
    } as never);
    const pdf = await comprovanteDoVale(c.db, c.financeiro, valeId);
    expect(ehPdf(pdf)).toBe(true);
  });

  it('vale: pede permissão de ver e recusa id inexistente', async () => {
    await expect(comprovanteDoVale(c.db, c.vendedor, '00000000-0000-0000-0000-000000000000')).rejects.toBeInstanceOf(AcessoNegado);
    await expect(comprovanteDoVale(c.db, c.financeiro, '00000000-0000-0000-0000-000000000000')).rejects.toThrow('Vale não encontrado.');
  });

  it('reembolso: gera PDF com as despesas da pessoa', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Airbnb (exemplo)',
      valorCentavos: 32000,
      vencimento: '2026-12-04',
      caixaId: c.caixas.pj,
      categoriaId: c.cat('Administrativo'),
      formaPagamento: 'dinheiro',
      pagoPorPessoaId: funcionario,
      status: 'previsto',
    } as never);
    const pdf = await comprovanteDoReembolso(c.db, c.financeiro, { pessoaId: funcionario, lancamentoIds: ids, dataPagamento: '2026-12-10' });
    expect(ehPdf(pdf)).toBe(true);
  });

  it('reembolso: recusa despesa de outra pessoa ou lista vazia', async () => {
    await expect(comprovanteDoReembolso(c.db, c.financeiro, { pessoaId: funcionario, lancamentoIds: [], dataPagamento: '2026-12-10' })).rejects.toThrow(
      'Escolha as despesas do reembolso.',
    );
    await expect(
      comprovanteDoReembolso(c.db, c.financeiro, { pessoaId: funcionario, lancamentoIds: ['00000000-0000-0000-0000-000000000000'], dataPagamento: '2026-12-10' }),
    ).rejects.toThrow('Alguma despesa não é desta pessoa.');
  });
});
