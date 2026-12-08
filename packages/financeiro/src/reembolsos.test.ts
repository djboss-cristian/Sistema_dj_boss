import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pessoa } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import { aReembolsar, criarLancamento, custoMensal, pessoasParaPagoPor, reembolsar, saldosPorCaixa } from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const despesa = (extra: Record<string, unknown> = {}) => ({
  tipo: 'despesa' as const,
  descricao: 'Gasolina (exemplo)',
  categoriaId: c.cat('Administrativo'),
  valorCentavos: 5000 as number | null,
  vencimento: '2026-12-10',
  caixaId: c.caixas.pj,
  formaPagamento: 'dinheiro' as const,
  ...extra,
});
const novaPessoa = async (nome: string) => {
  const [p] = await c.db.insert(pessoa).values({ nomeCompleto: nome, criadoPor: c.dono.usuarioId }).returning();
  return p!.id;
};
const saldoPj = async () => (await saldosPorCaixa(c.db, c.dono, 'pj')).find((s) => s.caixaId === c.caixas.pj)!.saldoCentavos;
const custo = async () => (await custoMensal(c.db, c.dono, '2026-12', 'pj')).totalCentavos;
const forma = 'pix' as const;

describe('reembolso', () => {
  let ana: string;
  let bia: string;
  let id1: string;

  it('pago por gera a reembolsar e não sai do caixa', async () => {
    ana = await novaPessoa('Ana Exemplo');
    bia = await novaPessoa('Bia Exemplo');
    const saldoAntes = await saldoPj();
    const custoAntes = await custo();
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ pagoPorPessoaId: ana }));
    id1 = ids[0]!;
    expect(await saldoPj()).toBe(saldoAntes);
    expect(await custo()).toBe(custoAntes + 5000);
    const lista = await aReembolsar(c.db, c.financeiro, 'pj');
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ pessoaId: ana, nome: 'Ana Exemplo', totalCentavos: 5000 });
    expect(lista[0]!.lancamentos).toEqual([{ id: id1, descricao: 'Gasolina (exemplo)', valorCentavos: 5000, data: '2026-12-10' }]);
    // O outro escopo não enxerga.
    expect(await aReembolsar(c.db, c.financeiro, 'pf')).toEqual([]);
  });

  it('reembolsar quita e baixa o saldo', async () => {
    const antes = await saldoPj();
    await reembolsar(c.db, c.financeiro, { lancamentoIds: [id1], data: '2026-12-11', contaId: c.contaPj, formaPagamento: forma });
    expect(await saldoPj()).toBe(antes - 5000);
    expect(await aReembolsar(c.db, c.financeiro, 'pj')).toEqual([]);
    // Não reembolsa duas vezes.
    await expect(
      reembolsar(c.db, c.financeiro, { lancamentoIds: [id1], data: '2026-12-11', contaId: c.contaPj, formaPagamento: forma }),
    ).rejects.toThrow('Escolha despesas da mesma pessoa que ainda não foram reembolsadas.');
    expect(await saldoPj()).toBe(antes - 5000);
  });

  it('recusa pessoas misturadas, lista vazia e conta de outro caixa; nada muda', async () => {
    const { ids: a } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Ana 2 (exemplo)', pagoPorPessoaId: ana }));
    const { ids: b } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Bia 1 (exemplo)', pagoPorPessoaId: bia }));
    const { ids: comum } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Sem pessoa (exemplo)' }));
    const antes = await saldoPj();
    const base = { data: '2026-12-11', contaId: c.contaPj, formaPagamento: forma };
    const msg = 'Escolha despesas da mesma pessoa que ainda não foram reembolsadas.';
    await expect(reembolsar(c.db, c.financeiro, { ...base, lancamentoIds: [a[0]!, b[0]!] })).rejects.toThrow(msg);
    await expect(reembolsar(c.db, c.financeiro, { ...base, lancamentoIds: [a[0]!, comum[0]!] })).rejects.toThrow(msg);
    await expect(reembolsar(c.db, c.financeiro, { ...base, lancamentoIds: [] })).rejects.toThrow(msg);
    await expect(reembolsar(c.db, c.financeiro, { ...base, lancamentoIds: [a[0]!], data: 'ontem' })).rejects.toThrow();
    const lista = await aReembolsar(c.db, c.financeiro, 'pj');
    expect(lista.map((x) => x.nome).sort()).toEqual(['Ana Exemplo', 'Bia Exemplo']);
    expect(await saldoPj()).toBe(antes);
    // Vários da mesma pessoa de uma vez, com id repetido.
    await reembolsar(c.db, c.financeiro, { ...base, lancamentoIds: [a[0]!, a[0]!] });
    expect((await aReembolsar(c.db, c.financeiro, 'pj')).map((x) => x.nome)).toEqual(['Bia Exemplo']);
    expect(await saldoPj()).toBe(antes - 5000);
  });

  it('receita com pago por é recusada', async () => {
    await expect(
      criarLancamento(c.db, c.financeiro, despesa({ tipo: 'receita', categoriaId: c.cat('Shows'), pagoPorPessoaId: ana })),
    ).rejects.toThrow('Só despesa pode ser paga por outra pessoa.');
  });

  it('vendedor não vê e leitor não reembolsa', async () => {
    await expect(aReembolsar(c.db, c.vendedor, 'pj')).rejects.toThrow(AcessoNegado);
    await expect(aReembolsar(c.db, c.leitor, 'pj')).resolves.toBeDefined();
    await expect(
      reembolsar(c.db, c.leitor, { lancamentoIds: [id1], data: '2026-12-11', contaId: c.contaPj, formaPagamento: forma }),
    ).rejects.toThrow(AcessoNegado);
  });

  it('lista as pessoas para o campo "Pago por" só para quem edita', async () => {
    const nomes = (await pessoasParaPagoPor(c.db, c.financeiro)).map((p) => p.nome);
    expect(nomes).toEqual(expect.arrayContaining(['Ana Exemplo', 'Bia Exemplo']));
    await expect(pessoasParaPagoPor(c.db, c.leitor)).rejects.toThrow(AcessoNegado);
  });
});
