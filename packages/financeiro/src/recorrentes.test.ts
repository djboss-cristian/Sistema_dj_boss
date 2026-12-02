import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import {
  atualizarValorRecorrente,
  criarDespesaRecorrente,
  custoMensal,
  encerrarDespesaRecorrente,
  listarDespesasRecorrentes,
  listarLancamentos,
  marcarComoPago,
  sincronizarRecorrentes,
} from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
const hoje = '2026-12-02';
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

const base = () => ({
  descricao: 'Ghost producer (exemplo)',
  categoriaId: c.cat('Equipe'),
  caixaId: c.caixas.pj,
  formaPagamento: 'pix' as const,
  diaVencimento: 5,
});

const doModelo = async (modeloId: string) =>
  (await listarLancamentos(c.db, c.dono, { hoje })).filter((l) => l.despesaModeloId === modeloId);

describe('despesas recorrentes', () => {
  it('fixa mensal gera do início até 12 meses à frente, sem duplicar', async () => {
    const id = await criarDespesaRecorrente(
      c.db,
      c.financeiro,
      { ...base(), tipo: 'fixa_mensal', valorCentavos: 100000, inicio: '2026-12-01' },
      { hoje },
    );
    expect(await doModelo(id)).toHaveLength(13);
    await sincronizarRecorrentes(c.db, c.dono.usuarioId, { hoje });
    await sincronizarRecorrentes(c.db, c.dono.usuarioId, { hoje: '2027-01-15' });
    const l = await doModelo(id);
    expect(l).toHaveLength(14);
    expect(l[0]).toMatchObject({ competencia: '2026-12-01', vencimento: '2026-12-05', valorCentavos: 100000, tipoDespesa: 'fixa_mensal' });
  });

  it('sem valor gera pendentes; ao informar o valor eles passam a contar, sem recriar', async () => {
    const id = await criarDespesaRecorrente(
      c.db,
      c.financeiro,
      { ...base(), descricao: 'Contador (exemplo)', categoriaId: c.cat('Administrativo'), tipo: 'fixa_mensal', valorCentavos: null, inicio: '2026-12-01' },
      { hoje },
    );
    const antes = await doModelo(id);
    expect(antes.every((l) => l.statusExibido === 'pendente_valor')).toBe(true);
    const custoAntes = await custoMensal(c.db, c.dono, '2027-02-01');

    await atualizarValorRecorrente(c.db, c.financeiro, id, 60000, { hoje });
    const depois = await doModelo(id);
    expect(depois.map((l) => l.id).sort()).toEqual(antes.map((l) => l.id).sort());
    expect(depois.every((l) => l.valorCentavos === 60000)).toBe(true);
    expect((await custoMensal(c.db, c.dono, '2027-02-01')).totalCentavos).toBe(custoAntes.totalCentavos + 60000);
  });

  it('mudar o valor não altera o que já foi pago', async () => {
    const id = await criarDespesaRecorrente(
      c.db,
      c.financeiro,
      { ...base(), descricao: 'Marketing (exemplo)', tipo: 'fixa_mensal', valorCentavos: 20000, inicio: '2026-12-01' },
      { hoje },
    );
    const [dezembro] = await doModelo(id);
    await marcarComoPago(c.db, c.financeiro, dezembro!.id, { dataPagamento: '2026-12-05' });
    await atualizarValorRecorrente(c.db, c.financeiro, id, 25000, { hoje });
    const l = await doModelo(id);
    expect(l.find((x) => x.id === dezembro!.id)!.valorCentavos).toBe(20000);
    expect(l.filter((x) => x.id !== dezembro!.id).every((x) => x.valorCentavos === 25000)).toBe(true);
  });

  it('parcelada gera as parcelas que somam o total', async () => {
    const id = await criarDespesaRecorrente(
      c.db,
      c.financeiro,
      { ...base(), descricao: 'Equipamento (exemplo)', tipo: 'parcelada', valorCentavos: 100000, numeroParcelas: 3, inicio: '2027-01-10' },
      { hoje },
    );
    const l = await doModelo(id);
    expect(l.map((x) => [x.valorCentavos, x.parcelaNumero, x.parcelaTotal])).toEqual([
      [33334, 1, 3],
      [33333, 2, 3],
      [33333, 3, 3],
    ]);
  });

  it('balão anual sem valor fica pendente', async () => {
    const id = await criarDespesaRecorrente(
      c.db,
      c.financeiro,
      {
        ...base(),
        descricao: 'Balão do imóvel (exemplo)',
        categoriaId: c.cat('Imóvel'),
        tipo: 'balao_anual',
        valorCentavos: null,
        mesVencimento: 3,
        numeroParcelas: 10,
        inicio: '2027-01-01',
      },
      { hoje },
    );
    const l = await doModelo(id);
    expect(l).toHaveLength(10);
    expect(l.every((x) => x.statusExibido === 'pendente_valor')).toBe(true);
  });

  it('recusa parcelada sem valor e fixa com prazo sem término', async () => {
    await expect(
      criarDespesaRecorrente(c.db, c.financeiro, { ...base(), tipo: 'parcelada', valorCentavos: null, numeroParcelas: 3, inicio: '2027-01-01' }, { hoje }),
    ).rejects.toThrow(/valor/i);
    await expect(
      criarDespesaRecorrente(c.db, c.financeiro, { ...base(), tipo: 'fixa_prazo', valorCentavos: 100, inicio: '2027-01-01' }, { hoje }),
    ).rejects.toThrow(/término/i);
  });

  it('encerrar cancela os meses seguintes com motivo e mantém os anteriores', async () => {
    const id = await criarDespesaRecorrente(
      c.db,
      c.financeiro,
      { ...base(), descricao: 'Filmmaker (exemplo)', tipo: 'fixa_mensal', valorCentavos: 40000, inicio: '2026-12-01' },
      { hoje },
    );
    await encerrarDespesaRecorrente(c.db, c.financeiro, id, '2027-02-01');
    const l = await doModelo(id);
    const ativos = l.filter((x) => x.status !== 'cancelado').map((x) => x.competencia);
    expect(ativos).toEqual(['2026-12-01', '2027-01-01', '2027-02-01']);
    expect(l.filter((x) => x.status === 'cancelado').every((x) => /encerrada/.test(x.motivoCancelamento ?? ''))).toBe(true);
    await sincronizarRecorrentes(c.db, c.dono.usuarioId, { hoje: '2027-06-01' });
    expect((await doModelo(id)).filter((x) => x.status !== 'cancelado')).toHaveLength(3);
    expect((await listarDespesasRecorrentes(c.db, c.dono)).find((m) => m.id === id)!.ativo).toBe(false);
  });

  it('quem só vê não cria', async () => {
    await expect(
      criarDespesaRecorrente(c.db, c.leitor, { ...base(), tipo: 'fixa_mensal', valorCentavos: 100, inicio: '2027-01-01' }, { hoje }),
    ).rejects.toThrow(AcessoNegado);
  });
});
