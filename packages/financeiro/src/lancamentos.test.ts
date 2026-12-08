import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { conta as contaTabela, lancamento, transacaoBancaria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import {
  cancelarLancamento,
  criarLancamento,
  criarTransferencia,
  custoMensal,
  editarDatas,
  faturasDoCartao,
  informarValor,
  listarLancamentos,
  marcarComoPago,
  obterLancamento,
  pagarFatura,
  saldosPorCaixa,
} from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const despesa = (extra: Record<string, unknown> = {}) => ({
  tipo: 'despesa' as const,
  descricao: 'Internet (exemplo)',
  categoriaId: c.cat('Administrativo'),
  valorCentavos: 15000 as number | null,
  vencimento: '2026-12-10',
  caixaId: c.caixas.pj,
  formaPagamento: 'pix' as const,
  ...extra,
});

const saldo = async (caixaId: string) => (await saldosPorCaixa(c.db, c.dono)).find((s) => s.caixaId === caixaId)!.saldoCentavos;

describe('lançamento simples', () => {
  it('cria despesa prevista com competência do mês do vencimento', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa());
    const l = await obterLancamento(c.db, c.financeiro, ids[0]!);
    expect(l).toMatchObject({ status: 'previsto', competencia: '2026-12-01', valorCentavos: 15000, criadoPor: c.financeiro.usuarioId });
  });

  it('exige forma de pagamento', async () => {
    await expect(criarLancamento(c.db, c.financeiro, despesa({ formaPagamento: '' }))).rejects.toThrow(/forma de pagamento/i);
  });

  it('pagar muda o saldo do caixa; previsto não muda', async () => {
    const antes = await saldo(c.caixas.pf);
    const { ids } = await criarLancamento(
      c.db,
      c.financeiro,
      despesa({ caixaId: c.caixas.pf, categoriaId: c.catPf('Moradia'), valorCentavos: 2000 }),
    );
    expect(await saldo(c.caixas.pf)).toBe(antes);
    await marcarComoPago(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-05' });
    expect(await saldo(c.caixas.pf)).toBe(antes - 2000);
  });

  it('receita paga soma no caixa', async () => {
    const antes = await saldo(c.caixas.pf);
    await criarLancamento(c.db, c.financeiro, {
      ...despesa({ caixaId: c.caixas.pf, valorCentavos: 50000 }),
      tipo: 'receita',
      categoriaId: c.catPf('Pró-labore recebido'),
      pago: true,
      dataPagamento: '2026-12-01',
    });
    expect(await saldo(c.caixas.pf)).toBe(antes + 50000);
  });

  it('PJ e PF não se misturam: categoria do PJ no caixa PF é recusada', async () => {
    await expect(criarLancamento(c.db, c.financeiro, despesa({ caixaId: c.caixas.pf }))).rejects.toThrow(/outro caixa/i);
    await expect(
      criarLancamento(c.db, c.financeiro, despesa({ categoriaId: c.catPf('Moradia') })),
    ).rejects.toThrow(/outro caixa/i);
  });

  it('listar por escopo traz só o caixa pedido', async () => {
    const pf = await listarLancamentos(c.db, c.dono, { escopo: 'pf' });
    expect(pf.length).toBeGreaterThan(0);
    expect(pf.every((l) => l.caixaId === c.caixas.pf)).toBe(true);
    const pj = await listarLancamentos(c.db, c.dono, { escopo: 'pj' });
    expect(pj.some((l) => l.caixaId === c.caixas.pf)).toBe(false);
  });
});

describe('pendente de valor', () => {
  it('fica fora dos totais e passa a contar quando o valor é informado, sem recriar', async () => {
    const custoAntes = await custoMensal(c.db, c.dono, '2027-03-01');
    const { ids } = await criarLancamento(
      c.db,
      c.financeiro,
      despesa({ descricao: 'Contador (exemplo)', valorCentavos: null, vencimento: '2027-03-10' }),
    );
    const custo = await custoMensal(c.db, c.dono, '2027-03-01');
    expect(custo.totalCentavos).toBe(custoAntes.totalCentavos);
    expect(custo.pendentesDeValor).toBe(custoAntes.pendentesDeValor + 1);

    await informarValor(c.db, c.financeiro, ids[0]!, 80000);
    const depois = await custoMensal(c.db, c.dono, '2027-03-01');
    expect(depois.totalCentavos).toBe(custoAntes.totalCentavos + 80000);
    expect(depois.pendentesDeValor).toBe(custoAntes.pendentesDeValor);
    expect((await obterLancamento(c.db, c.dono, ids[0]!)).id).toBe(ids[0]);
  });

  it('pendente não pode ser marcado como pago', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ valorCentavos: null }));
    await expect(marcarComoPago(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-05' })).rejects.toThrow(/valor/i);
  });

  it('receita precisa de valor', async () => {
    await expect(
      criarLancamento(c.db, c.financeiro, { ...despesa({ valorCentavos: null }), tipo: 'receita', categoriaId: c.cat('Shows') }),
    ).rejects.toThrow(/valor/i);
  });
});

describe('cartão e fatura', () => {
  it('compra cai na fatura pelo dia de fechamento', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      ...despesa({ descricao: 'Pedágio (exemplo)', valorCentavos: 4500, caixaId: c.caixas.pj }),
      formaPagamento: 'cartao_credito',
      cartaoId: c.cartaoPj,
      dataCompra: '2027-05-05',
    });
    const l = await obterLancamento(c.db, c.dono, ids[0]!);
    expect(l).toMatchObject({ competencia: '2027-05-01', vencimento: '2027-06-10', dataCompra: '2027-05-05' });
    const f = (await faturasDoCartao(c.db, c.dono, c.cartaoPj)).find((x) => x.id === l.faturaId)!;
    expect(f).toMatchObject({ mesReferencia: '2027-06-01', totalCentavos: 4500, paga: false });
  });

  it('compra parcelada vai uma parcela para cada fatura, somando o total', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      ...despesa({ descricao: 'Equipamento (exemplo)', valorCentavos: 100000 }),
      formaPagamento: 'cartao_credito',
      cartaoId: c.cartaoPj,
      dataCompra: '2027-08-01',
      parcelas: 3,
    });
    expect(ids).toHaveLength(3);
    const parcelas = await Promise.all(ids.map((id) => obterLancamento(c.db, c.dono, id)));
    expect(parcelas.map((p) => [p.valorCentavos, p.parcelaNumero, p.vencimento])).toEqual([
      [33334, 1, '2027-08-10'],
      [33333, 2, '2027-09-10'],
      [33333, 3, '2027-10-10'],
    ]);
  });

  it('fatura sem duplicidade: a compra é a despesa; o pagamento só tira do caixa', async () => {
    const mes = '2027-11-01';
    await criarLancamento(c.db, c.financeiro, {
      ...despesa({ descricao: 'Combustível (exemplo)', categoriaId: c.cat('Logística'), valorCentavos: 30000 }),
      formaPagamento: 'cartao_credito',
      cartaoId: c.cartaoPj,
      dataCompra: '2027-11-01',
    });
    const custoAntes = await custoMensal(c.db, c.dono, mes);
    const saldoAntes = await saldo(c.caixas.pj);
    expect(custoAntes.totalCentavos).toBe(30000);

    const fatura = (await faturasDoCartao(c.db, c.dono, c.cartaoPj)).find((f) => f.mesReferencia === '2027-11-01')!;
    await pagarFatura(c.db, c.financeiro, { faturaId: fatura.id, dataPagamento: '2027-11-10', formaPagamento: 'boleto' });

    expect((await custoMensal(c.db, c.dono, mes)).totalCentavos).toBe(30000);
    expect(await saldo(c.caixas.pj)).toBe(saldoAntes - 30000);
    await expect(
      pagarFatura(c.db, c.financeiro, { faturaId: fatura.id, dataPagamento: '2027-11-10', formaPagamento: 'boleto' }),
    ).rejects.toThrow(/já foi paga/);
    expect(await saldo(c.caixas.pj)).toBe(saldoAntes - 30000);

    const compras = await listarLancamentos(c.db, c.dono, { mes });
    expect(compras.filter((l) => l.faturaId === fatura.id).every((l) => l.status === 'pago')).toBe(true);
  });

  it('fatura paga não recebe nova compra nem cancelamento de compra', async () => {
    const fatura = (await faturasDoCartao(c.db, c.dono, c.cartaoPj)).find((f) => f.mesReferencia === '2027-11-01')!;
    await expect(
      criarLancamento(c.db, c.financeiro, {
        ...despesa({ valorCentavos: 1000 }),
        formaPagamento: 'cartao_credito',
        cartaoId: c.cartaoPj,
        dataCompra: '2027-11-02',
      }),
    ).rejects.toThrow(/já foi paga/);
    const [compra] = (await listarLancamentos(c.db, c.dono, { mes: '2027-11-01' })).filter((l) => l.faturaId === fatura.id);
    await expect(cancelarLancamento(c.db, c.financeiro, compra!.id, 'Teste')).rejects.toThrow(/já foi paga/);
  });

  it('filtra as compras de uma fatura, de qualquer mês de competência', async () => {
    const fatura = (await faturasDoCartao(c.db, c.dono, c.cartaoPj)).find((f) => f.mesReferencia === '2027-06-01')!;
    const compras = await listarLancamentos(c.db, c.dono, { faturaId: fatura.id });
    expect(compras.map((l) => [l.descricao, l.competencia])).toEqual([['Pedágio (exemplo)', '2027-05-01']]);
  });

  it('cancelar o pagamento reabre a fatura', async () => {
    const fatura = (await faturasDoCartao(c.db, c.dono, c.cartaoPj)).find((f) => f.mesReferencia === '2027-11-01')!;
    await cancelarLancamento(c.db, c.financeiro, fatura.pagamentoId!, 'Pago pela conta errada');
    const reaberta = (await faturasDoCartao(c.db, c.dono, c.cartaoPj)).find((f) => f.id === fatura.id)!;
    expect(reaberta.paga).toBe(false);
    const compras = (await listarLancamentos(c.db, c.dono, { mes: '2027-11-01' })).filter((l) => l.faturaId === fatura.id);
    expect(compras.every((l) => l.status === 'previsto')).toBe(true);
  });

  it('cartão de outro caixa é recusado', async () => {
    await expect(
      criarLancamento(c.db, c.financeiro, {
        ...despesa({ caixaId: c.caixas.pf, categoriaId: c.catPf('Lazer'), valorCentavos: 1000 }),
        formaPagamento: 'cartao_credito',
        cartaoId: c.cartaoPj,
        dataCompra: '2027-12-01',
      }),
    ).rejects.toThrow(/caixa/);
  });
});

describe('cancelamento', () => {
  it('exige motivo, tira dos totais e não apaga', async () => {
    const mes = '2028-01-01';
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ valorCentavos: 7000, vencimento: '2028-01-15' }));
    expect((await custoMensal(c.db, c.dono, mes)).totalCentavos).toBe(7000);
    await expect(cancelarLancamento(c.db, c.financeiro, ids[0]!, '  ')).rejects.toThrow(/motivo/i);
    await cancelarLancamento(c.db, c.financeiro, ids[0]!, 'Lançado em dobro');
    expect((await custoMensal(c.db, c.dono, mes)).totalCentavos).toBe(0);
    const [linha] = await c.db.select().from(lancamento).where(eq(lancamento.id, ids[0]!));
    expect(linha).toMatchObject({ status: 'cancelado', motivoCancelamento: 'Lançado em dobro', canceladoPor: c.financeiro.usuarioId });
  });
});

describe('lançamento offline', () => {
  it('reenviar com a mesma chave não duplica', async () => {
    const chaveOffline = 'aparelho-1:3f1c';
    const a = await criarLancamento(c.db, c.financeiro, despesa({ chaveOffline, vencimento: '2028-02-10' }));
    const b = await criarLancamento(c.db, c.financeiro, despesa({ chaveOffline, vencimento: '2028-02-10' }));
    expect(b.ids).toEqual(a.ids);
    expect(b.jaExistia).toBe(true);
    expect(await listarLancamentos(c.db, c.dono, { mes: '2028-02-01' })).toHaveLength(1);
  });

  it('reenviar compra parcelada também não duplica', async () => {
    const dados = {
      ...despesa({ valorCentavos: 9000, chaveOffline: 'aparelho-1:9a9a' }),
      formaPagamento: 'cartao_credito' as const,
      cartaoId: c.cartaoPj,
      dataCompra: '2028-03-01',
      parcelas: 3,
    };
    const a = await criarLancamento(c.db, c.financeiro, dados);
    const b = await criarLancamento(c.db, c.financeiro, dados);
    expect(b.ids).toEqual(a.ids);
  });
});

describe('transferência entre caixas', () => {
  it('tira de um caixa, põe no outro e não é despesa', async () => {
    const antesPj = await saldo(c.caixas.pj);
    const antesReserva = await saldo(c.caixas.reserva);
    await criarTransferencia(c.db, c.financeiro, {
      caixaOrigemId: c.caixas.pj,
      caixaDestinoId: c.caixas.reserva,
      valorCentavos: 100000,
      data: '2028-09-01',
      formaPagamento: 'transferencia_bancaria',
    });
    expect(await saldo(c.caixas.pj)).toBe(antesPj - 100000);
    expect(await saldo(c.caixas.reserva)).toBe(antesReserva + 100000);
    expect((await custoMensal(c.db, c.dono, '2028-09-01')).totalCentavos).toBe(0);
  });

  it('recusa transferir para o mesmo caixa', async () => {
    await expect(
      criarTransferencia(c.db, c.financeiro, {
        caixaOrigemId: c.caixas.pj,
        caixaDestinoId: c.caixas.pj,
        valorCentavos: 100,
        data: '2028-04-01',
        formaPagamento: 'pix',
      }),
    ).rejects.toThrow(/caixas diferentes/);
  });
});

describe('divisão e etiquetas', () => {
  it('recusa divisão acima de 100% ou do valor', async () => {
    await expect(
      criarLancamento(c.db, c.financeiro, despesa({ divisao: [{ integrante: 'A', percentualBp: 6000 }, { integrante: 'B', percentualBp: 5000 }] })),
    ).rejects.toThrow(/100%/);
    await expect(
      criarLancamento(c.db, c.financeiro, despesa({ valorCentavos: 1000, divisao: [{ integrante: 'A', valorCentavos: 1500 }] })),
    ).rejects.toThrow(/valor/);
  });

  it('guarda a divisão e as etiquetas', async () => {
    const { ids } = await criarLancamento(
      c.db,
      c.financeiro,
      despesa({
        divisao: [
          { integrante: 'Integrante A (exemplo)', percentualBp: 5000 },
          { integrante: 'Integrante B (exemplo)', percentualBp: 5000 },
        ],
        etiquetas: ['viagem', ' Viagem ', 'urgente'],
      }),
    );
    const l = await obterLancamento(c.db, c.dono, ids[0]!);
    expect(l.divisao).toHaveLength(2);
    expect(l.etiquetas.sort()).toEqual(['urgente', 'viagem']);
  });
});

describe('permissões', () => {
  it('quem só vê não lança; sem permissão não vê', async () => {
    await expect(criarLancamento(c.db, c.leitor, despesa())).rejects.toThrow(AcessoNegado);
    await expect(listarLancamentos(c.db, c.vendedor, {})).rejects.toThrow(AcessoNegado);
    await expect(saldosPorCaixa(c.db, c.vendedor)).rejects.toThrow(AcessoNegado);
    expect(Array.isArray(await listarLancamentos(c.db, c.leitor, {}))).toBe(true);
  });
});

describe('editar datas', () => {
  it('previsto muda competência e vencimento; a auditoria guarda quem mudou', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Datas previsto (exemplo)' }));
    await editarDatas(c.db, c.financeiro, ids[0]!, { competencia: '2026-11-15', vencimento: '2026-12-20' });
    const l = await obterLancamento(c.db, c.financeiro, ids[0]!);
    expect(l).toMatchObject({ competencia: '2026-11-01', vencimento: '2026-12-20', status: 'previsto', atualizadoPor: c.financeiro.usuarioId });
  });

  it('pago muda só a data do pagamento (e o saldo segue pago)', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Datas pago (exemplo)', vencimento: '2026-12-11' }));
    await marcarComoPago(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-12' });
    await editarDatas(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-09' });
    const l = await obterLancamento(c.db, c.financeiro, ids[0]!);
    expect(l).toMatchObject({ status: 'pago', dataPagamento: '2026-12-09', vencimento: '2026-12-11' });
  });

  it('recusa data de pagamento no previsto e vencimento no pago', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Datas recusa (exemplo)' }));
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-09' })).rejects.toThrow(/ainda não foi pago/i);
    await marcarComoPago(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-10' });
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, { vencimento: '2026-12-20' })).rejects.toThrow(/já foi pago/i);
  });

  it('recusa data inválida, pedido vazio e lançamento cancelado', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Datas inválidas (exemplo)' }));
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, { vencimento: '10/12/2026' })).rejects.toThrow(/inválida/i);
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, {})).rejects.toThrow(/informe/i);
    await cancelarLancamento(c.db, c.financeiro, ids[0]!, 'teste');
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, { vencimento: '2026-12-20' })).rejects.toThrow(/cancelado/i);
  });

  it('pago não muda a competência, só a data do pagamento', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Datas competência pago (exemplo)' }));
    await marcarComoPago(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-10' });
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, { competencia: '2026-11-01' })).rejects.toThrow(/já foi pago/i);
  });

  it('pago conciliado com o extrato não muda a data', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Datas conciliado (exemplo)' }));
    await marcarComoPago(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-10' });
    const [conta] = await c.db.select({ id: contaTabela.id }).from(contaTabela).limit(1);
    const [t] = await c.db
      .insert(transacaoBancaria)
      .values({ contaId: conta!.id, data: '2026-12-10', valorCentavos: -15000, descricao: 'Extrato fictício', lancamentoId: ids[0]!, provedor: 'ofx', idExterno: 'fitid-datas-1', escopo: 'pj', importadoPor: c.financeiro.usuarioId })
      .returning();
    expect(t).toBeTruthy();
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-09' })).rejects.toThrow(/conciliado com o extrato/i);
    expect((await obterLancamento(c.db, c.financeiro, ids[0]!)).datasTravadas).toBe(true);
  });

  it('compra no cartão não muda de data aqui', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      ...despesa({ descricao: 'Compra datas (exemplo)', valorCentavos: 3000 }),
      formaPagamento: 'cartao_credito',
      cartaoId: c.cartaoPj,
      dataCompra: '2027-08-05',
    });
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, { vencimento: '2027-09-20' })).rejects.toThrow(/cartão/i);
  });

  it('recebido antes do controle fica protegido', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Antes do controle (exemplo)' }));
    await c.db.update(lancamento).set({ status: 'pago', dataPagamento: '2026-12-10', antesDoControle: true }).where(eq(lancamento.id, ids[0]!));
    await expect(editarDatas(c.db, c.financeiro, ids[0]!, { dataPagamento: '2026-12-01' })).rejects.toThrow(/antes do início do controle/i);
  });

  it('só quem edita o Financeiro muda datas', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, despesa({ descricao: 'Datas permissão (exemplo)' }));
    await expect(editarDatas(c.db, c.leitor, ids[0]!, { vencimento: '2026-12-20' })).rejects.toThrow(AcessoNegado);
  });
});

describe('pago por outra pessoa (reembolso)', () => {
  it('fica previsto, sem conta e sem data de pagamento; receita e cartão são recusados', async () => {
    const { pessoa } = await import('@djboss/db/schema');
    const [p] = await c.db.insert(pessoa).values({ nomeCompleto: 'Pessoa Exemplo Reembolso', criadoPor: c.dono.usuarioId }).returning();
    const { ids } = await criarLancamento(
      c.db,
      c.financeiro,
      despesa({ pago: true, dataPagamento: '2026-12-10', contaId: c.contaPj, pagoPorPessoaId: p!.id }),
    );
    const l = await obterLancamento(c.db, c.financeiro, ids[0]!);
    expect(l).toMatchObject({ status: 'previsto', dataPagamento: null, contaId: null, pagoPorPessoaId: p!.id });
    await expect(
      criarLancamento(c.db, c.financeiro, despesa({ tipo: 'receita', categoriaId: c.cat('Shows'), pagoPorPessoaId: p!.id })),
    ).rejects.toThrow('Só despesa pode ser paga por outra pessoa.');
    await expect(
      criarLancamento(
        c.db,
        c.financeiro,
        despesa({ cartaoId: c.cartaoPj, formaPagamento: 'cartao_credito', dataCompra: '2026-12-10', pagoPorPessoaId: p!.id }),
      ),
    ).rejects.toThrow('Compra no cartão não pode ser paga por outra pessoa.');
  });
});
