import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { AcessoNegado, apagar, expurgar, restaurar } from '@djboss/core';
import { evento, lancamento, lancamentoRateio } from '@djboss/db/schema';
import {
  arquivarCentroCusto,
  criarCentroCusto,
  criarLancamento,
  definirRateio,
  dividirValor,
  editarLancamento,
  listarCentrosCusto,
  rateioDoLancamento,
} from './index';
import { montarCenario } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let sexta: string;
let sabado: string;
let domingo: string;
let semCache: string;

async function show(nome: string, data: string, cacheCentavos: number | null, status: 'verde' | 'amarelo' = 'verde') {
  const [e] = await c.db
    .insert(evento)
    .values({
      nome,
      data,
      cidade: 'Cidade Exemplo',
      status,
      cacheCentavos,
      prazoReserva: status === 'amarelo' ? data : null,
      criadoPor: c.dono.usuarioId,
    })
    .returning({ id: evento.id });
  return e!.id;
}

async function despesa(descricao: string, valorCentavos: number, extra: Record<string, unknown> = {}) {
  return (
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao,
      categoriaId: c.cat('Logística'),
      valorCentavos,
      vencimento: '2027-03-06',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
      ...extra,
    })
  ).ids[0]!;
}

const partes = async (id: string) =>
  (await rateioDoLancamento(c.db, c.financeiro, id)).destinos.map((d) => d.valorCentavos);

beforeAll(async () => {
  c = await montarCenario();
  sexta = await show('Sexta (exemplo)', '2027-03-05', 900000);
  sabado = await show('Sábado (exemplo)', '2027-03-06', 600000);
  domingo = await show('Domingo (exemplo)', '2027-03-07', 1500000);
  semCache = await show('Reserva sem cachê (exemplo)', '2027-03-08', null, 'amarelo');
});
afterAll(() => c.fechar());

describe('dividirValor', () => {
  it('partes iguais: a sobra dos centavos vai para o primeiro', () => {
    expect(dividirValor(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(dividirValor(90000, 3)).toEqual([30000, 30000, 30000]);
  });

  it('com pesos: 9.000 e 6.000 dividindo 1.000,00 dão 600,00 e 400,00', () => {
    expect(dividirValor(100000, 2, [900000, 600000])).toEqual([60000, 40000]);
  });

  it('com pesos, a sobra também vai para o primeiro e a soma bate', () => {
    const r = dividirValor(100, 3, [1, 1, 1]);
    expect(r).toEqual([34, 33, 33]);
    expect(dividirValor(99999, 3, [5, 3, 2]).reduce((s, v) => s + v, 0)).toBe(99999);
  });

  it('pesos inválidos são recusados', () => {
    expect(() => dividirValor(100, 2, [1])).toThrow();
    expect(() => dividirValor(100, 2, [0, 0])).toThrow();
    expect(() => dividirValor(100, 0)).toThrow();
  });
});

describe('definirRateio', () => {
  it('igual: hotel de 900 em três shows dá 300 para cada um', async () => {
    const hotel = await despesa('Hotel fim de semana (exemplo)', 90000);
    await definirRateio(c.db, c.financeiro, hotel, [{ eventoId: sexta }, { eventoId: sabado }, { eventoId: domingo }], 'igual');
    expect(await partes(hotel)).toEqual([30000, 30000, 30000]);
    // Refazer substitui as partes.
    await definirRateio(c.db, c.financeiro, hotel, [{ eventoId: sexta }, { eventoId: sabado }], 'igual');
    expect(await partes(hotel)).toEqual([45000, 45000]);
  });

  it('pelo cachê: pesos 9.000 e 6.000', async () => {
    const id = await despesa('Van (exemplo)', 100000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sabado }], 'cache');
    expect(await partes(id)).toEqual([60000, 40000]);
  });

  it('pelo cachê: show sem cachê ou centro de custo é recusado', async () => {
    const id = await despesa('Van 2 (exemplo)', 100000);
    await expect(definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: semCache }], 'cache')).rejects.toThrow(/cachê/i);
  });

  it('manual em valor: a soma tem que bater com o lançamento', async () => {
    const id = await despesa('Hotel manual (exemplo)', 90000);
    await expect(
      definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta, valorCentavos: 30000 }, { eventoId: sabado, valorCentavos: 30000 }, { eventoId: domingo, valorCentavos: 20000 }], 'manual'),
    ).rejects.toThrow(/soma/i);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta, valorCentavos: 50000 }, { eventoId: sabado, valorCentavos: 40000 }], 'manual');
    expect(await partes(id)).toEqual([50000, 40000]);
  });

  it('manual em %: a soma tem que dar 100%', async () => {
    const id = await despesa('Hotel % (exemplo)', 90000);
    await expect(
      definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta, percentualBp: 5000 }, { eventoId: sabado, percentualBp: 4000 }], 'manual'),
    ).rejects.toThrow(/100%/);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta, percentualBp: 5000 }, { eventoId: sabado, percentualBp: 5000 }], 'manual');
    expect(await partes(id)).toEqual([45000, 45000]);
  });

  it('o lançamento que tinha um show direto perde o vínculo direto (sem contar duas vezes)', async () => {
    const id = await despesa('Combustível do fim de semana (exemplo)', 60000, { eventoId: sexta, tipoDespesa: 'por_evento' });
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sabado }], 'igual');
    const [l] = await c.db.select().from(lancamento).where(eq(lancamento.id, id));
    expect(l!.eventoId).toBeNull();
    expect(await partes(id)).toEqual([30000, 30000]);
  });

  it('destino repetido, sem destino válido ou show que não existe são recusados', async () => {
    const id = await despesa('Pedágio (exemplo)', 1000);
    await expect(definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sexta }], 'igual')).rejects.toThrow(/repetido/i);
    await expect(definirRateio(c.db, c.financeiro, id, [{}], 'igual')).rejects.toThrow();
    await expect(
      definirRateio(c.db, c.financeiro, id, [{ eventoId: '00000000-0000-4000-8000-000000000000' }, { eventoId: sexta }], 'igual'),
    ).rejects.toThrow(/show/i);
  });

  it('compra no cartão pode ser dividida', async () => {
    const id = (
      await criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: 'Hotel no cartão (exemplo)',
        categoriaId: c.cat('Logística'),
        valorCentavos: 90000,
        caixaId: c.caixas.pj,
        formaPagamento: 'cartao_credito',
        cartaoId: c.cartaoPj,
        dataCompra: '2027-03-05',
        vencimento: '2027-03-05',
      })
    ).ids[0]!;
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sabado }, { eventoId: domingo }], 'igual');
    expect(await partes(id)).toEqual([30000, 30000, 30000]);
  });

  it('lançamento de antes do controle não é dividido', async () => {
    const id = await despesa('Hotel antigo (exemplo)', 90000);
    await c.db.update(lancamento).set({ antesDoControle: true }).where(eq(lancamento.id, id));
    await expect(definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sabado }], 'igual')).rejects.toThrow(/antes do controle/i);
  });

  it('o rateio vem junto na criação do lançamento', async () => {
    const id = (
      await criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: 'Hotel criado já dividido (exemplo)',
        categoriaId: c.cat('Logística'),
        valorCentavos: 10000,
        vencimento: '2027-03-06',
        caixaId: c.caixas.pj,
        formaPagamento: 'pix',
        rateio: { modo: 'igual', destinos: [{ eventoId: sexta }, { eventoId: sabado }, { eventoId: domingo }] },
      })
    ).ids[0]!;
    expect(await partes(id)).toEqual([3334, 3333, 3333]);
  });

  it('mudar o valor do lançamento redivide as partes na mesma proporção', async () => {
    const id = await despesa('Hotel reajustado (exemplo)', 90000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta, valorCentavos: 60000 }, { eventoId: sabado, valorCentavos: 30000 }], 'manual');
    await editarLancamento(c.db, c.financeiro, id, { valorCentavos: 120000 });
    expect(await partes(id)).toEqual([80000, 40000]);
  });

  it('reajuste: partes iguais acompanham o valor novo e somam exato', async () => {
    const id = await despesa('Hotel redividido (exemplo)', 90000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sabado }, { eventoId: domingo }], 'igual');
    await editarLancamento(c.db, c.financeiro, id, { valorCentavos: 100000 });
    expect(await partes(id)).toEqual([33334, 33333, 33333]);
  });

  it('reajuste: parte que não somava o valor antigo não cresce além da proporção dela', async () => {
    const id = await despesa('Hotel 200 (exemplo)', 20000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sabado }], 'igual');
    // Como depois do expurgo de um show de um gasto cancelado: sobra só uma parte de 100 num gasto de 200.
    await c.db.delete(lancamentoRateio).where(and(eq(lancamentoRateio.lancamentoId, id), eq(lancamentoRateio.eventoId, sabado)));
    await editarLancamento(c.db, c.financeiro, id, { valorCentavos: 21000 });
    expect(await partes(id)).toEqual([10500]);
  });

  it('o vendedor não divide nem vê rateio; quem só vê o financeiro não divide', async () => {
    const id = await despesa('Hotel acesso (exemplo)', 90000);
    await expect(definirRateio(c.db, c.vendedor, id, [{ eventoId: sexta }], 'igual')).rejects.toThrow(AcessoNegado);
    await expect(definirRateio(c.db, c.leitor, id, [{ eventoId: sexta }], 'igual')).rejects.toThrow(AcessoNegado);
    await expect(rateioDoLancamento(c.db, c.vendedor, id)).rejects.toThrow(AcessoNegado);
    await expect(criarCentroCusto(c.db, c.vendedor, 'Carro')).rejects.toThrow(AcessoNegado);
    await expect(listarCentrosCusto(c.db, c.vendedor)).rejects.toThrow(AcessoNegado);
  });
});

describe('centros de custo', () => {
  it('cria, lista, recusa nome repetido e arquiva; recriar o arquivado o traz de volta', async () => {
    const carro = await criarCentroCusto(c.db, c.financeiro, 'Carro (exemplo)');
    await expect(criarCentroCusto(c.db, c.financeiro, ' Carro (exemplo) ')).rejects.toThrow(/já existe/i);
    expect((await listarCentrosCusto(c.db, c.leitor)).map((x) => x.nome)).toContain('Carro (exemplo)');
    await arquivarCentroCusto(c.db, c.financeiro, carro);
    expect((await listarCentrosCusto(c.db, c.leitor)).map((x) => x.nome)).not.toContain('Carro (exemplo)');
    expect(await criarCentroCusto(c.db, c.financeiro, 'Carro (exemplo)')).toBe(carro);
  });

  it('rateio entre show e centro de custo; centro arquivado é recusado', async () => {
    const estudio = await criarCentroCusto(c.db, c.financeiro, 'Estúdio (exemplo)');
    const id = await despesa('Cabo (exemplo)', 10000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { centroCustoId: estudio }], 'igual');
    expect(await partes(id)).toEqual([5000, 5000]);
    await arquivarCentroCusto(c.db, c.financeiro, estudio);
    await expect(definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { centroCustoId: estudio }], 'igual')).rejects.toThrow(/centro de custo/i);
  });

  it('o lançamento pode ir direto para um centro de custo, mas não para show e centro juntos', async () => {
    const turne = await criarCentroCusto(c.db, c.financeiro, 'Turnê Sul jan/27 (exemplo)');
    const id = await despesa('Adesivo da van (exemplo)', 5000, { centroCustoId: turne });
    const [l] = await c.db.select().from(lancamento).where(eq(lancamento.id, id));
    expect(l!.centroCustoId).toBe(turne);
    await expect(despesa('Os dois (exemplo)', 5000, { centroCustoId: turne, eventoId: sexta })).rejects.toThrow(/não os dois/i);
  });
});

describe('rateio e lixeira', () => {
  it('apagar o lançamento esconde o rateio; restaurar traz de volta; expurgar apaga as partes', async () => {
    const id = await despesa('Hotel para a lixeira (exemplo)', 90000);
    await definirRateio(c.db, c.financeiro, id, [{ eventoId: sexta }, { eventoId: sabado }, { eventoId: domingo }], 'igual');
    const { lote } = await apagar(c.db, c.financeiro, 'lancamento', id);
    await expect(rateioDoLancamento(c.db, c.financeiro, id)).rejects.toThrow(/não encontrado/i);
    await restaurar(c.db, c.financeiro, lote);
    expect(await partes(id)).toEqual([30000, 30000, 30000]);
    await apagar(c.db, c.financeiro, 'lancamento', id);
    await expurgar(c.db, c.dono, lote);
    expect(await c.db.select().from(lancamentoRateio).where(eq(lancamentoRateio.lancamentoId, id))).toEqual([]);
    expect(await c.db.select().from(lancamento).where(eq(lancamento.id, id))).toEqual([]);
  });
});
