import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { lancamento, repasse } from '@djboss/db/schema';
import { mensagemDeErro } from '@djboss/db/teste';
import { AcessoNegado } from '@djboss/core';
import { cancelarEvento, criarEvento, editarEvento } from './eventos';
import { alertasDeRepasse, cancelarRepasse, listarRepasses, quartasDeRepasse, registrarRepasse } from './repasses';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let sabado: string;
let domingo: string;
let outraSemana: string;
beforeAll(async () => {
  c = await montarCenario();
  // Sábado 06/03 e domingo 07/03 caem na quarta 10/03. Sábado 13/03 cai na quarta 17/03.
  sabado = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Sábado', data: '2027-03-06', cacheCentavos: 1000000 });
  domingo = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Domingo', data: '2027-03-07', cacheCentavos: 500001 });
  outraSemana = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Outra semana', data: '2027-03-13', cacheCentavos: 700000 });
  await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Só reserva', data: '2027-03-06', status: 'amarelo', prazoReserva: '2027-03-01' });
});
afterAll(() => c.fechar());

const doEvento = (id: string) => c.db.select().from(lancamento).where(eq(lancamento.eventoId, id));

describe('repasse de quarta', () => {
  it('agrupa os shows esperados por quarta, com o valor esperado (cachê − comissão)', async () => {
    const quartas = await quartasDeRepasse(c.db, c.financeiro);
    expect(quartas.map((q) => q.quarta)).toEqual(['2027-03-10', '2027-03-17']);
    const q10 = quartas[0]!;
    expect(q10.shows.map((s) => s.nome)).toEqual(['Sábado', 'Domingo']);
    // 1.000.000 − 200.000 + 500.001 − 100.000 = 1.200.001
    expect(q10.esperadoCentavos).toBe(1200001);
    expect(q10.shows[1]).toMatchObject({ cacheCentavos: 500001, comissaoCentavos: 100000, esperadoCentavos: 400001 });
  });

  it('registrar o repasse marca cachê e comissão como pagos e mostra a diferença', async () => {
    const r = await registrarRepasse(c.db, c.financeiro, {
      quarta: '2027-03-10',
      dataRecebimento: '2027-03-10',
      valorRecebidoCentavos: 1200000,
      contaId: c.contaPj,
      eventoIds: [sabado, domingo],
    });
    expect(r.diferencaCentavos).toBe(-1);
    for (const id of [sabado, domingo]) {
      const ls = await doEvento(id);
      expect(ls.every((l) => l.status === 'pago' && l.repasseId === r.id && l.dataPagamento === '2027-03-10')).toBe(true);
    }
    const [linha] = await c.db.select().from(repasse).where(eq(repasse.id, r.id));
    expect(linha).toMatchObject({ valorEsperadoCentavos: 1200001, valorRecebidoCentavos: 1200000, caixaId: c.caixas.pj });
    expect((await quartasDeRepasse(c.db, c.financeiro)).map((q) => q.quarta)).toEqual(['2027-03-17']);
  });

  it('show já repassado não aceita mudança de cachê, data ou status', async () => {
    await expect(editarEvento(c.db, c.dono, sabado, { cacheCentavos: 1100000 })).rejects.toThrow(/recebimento registrado/);
    await expect(editarEvento(c.db, c.dono, sabado, { data: '2027-03-20' })).rejects.toThrow(/recebimento registrado/);
    await expect(cancelarEvento(c.db, c.dono, sabado, 'Teste')).rejects.toThrow(/recebimento registrado/);
    await editarEvento(c.db, c.dono, sabado, { nome: 'Sábado (renomeado)' }); // nome pode mudar
  });

  it('não registra repasse de show sem cachê previsto, nem duas vezes', async () => {
    await expect(
      registrarRepasse(c.db, c.financeiro, { quarta: '2027-03-10', dataRecebimento: '2027-03-10', valorRecebidoCentavos: 1, eventoIds: [sabado] }),
    ).rejects.toThrow(/já tem recebimento registrado|sem cachê/);
    await expect(
      registrarRepasse(c.db, c.financeiro, { quarta: '2027-03-11', dataRecebimento: '2027-03-11', valorRecebidoCentavos: 1, eventoIds: [outraSemana] }),
    ).rejects.toThrow(/quarta/i);
  });

  it('alerta: quarta que passou sem repasse e repasse com diferença', async () => {
    const alertas = await alertasDeRepasse(c.db, c.financeiro, '2027-03-18');
    expect(alertas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tipo: 'sem_repasse', quarta: '2027-03-17', esperadoCentavos: 560000 }),
        expect.objectContaining({ tipo: 'diferenca', quarta: '2027-03-10', diferencaCentavos: -1 }),
      ]),
    );
    expect(alertas).toHaveLength(2);
    // Antes da quarta passar, não há alerta de "sem repasse".
    expect((await alertasDeRepasse(c.db, c.financeiro, '2027-03-17')).some((x) => x.tipo === 'sem_repasse')).toBe(false);
  });

  it('cancelar o repasse (com motivo) devolve os lançamentos para previstos', async () => {
    const [r] = await listarRepasses(c.db, c.financeiro);
    await expect(cancelarRepasse(c.db, c.financeiro, r!.id, '')).rejects.toThrow(/motivo/i);
    await cancelarRepasse(c.db, c.financeiro, r!.id, 'Valor lançado errado');
    const ls = await doEvento(sabado);
    expect(ls.every((l) => l.status === 'previsto' && l.repasseId === null && l.dataPagamento === null)).toBe(true);
    const [linha] = await c.db.select().from(repasse).where(eq(repasse.id, r!.id));
    expect(linha).toMatchObject({ cancelado: true, motivoCancelamento: 'Valor lançado errado' });
    expect(await mensagemDeErro(c.db.delete(repasse).where(eq(repasse.id, r!.id)))).toMatch(/não pode ser excluído/);
    // Cancelado, o show volta a aceitar mudança de cachê.
    await editarEvento(c.db, c.dono, sabado, { cacheCentavos: 1100000 });
  });

  it('repasse é só do financeiro', async () => {
    await expect(quartasDeRepasse(c.db, c.vendedor)).rejects.toThrow(AcessoNegado);
    await expect(quartasDeRepasse(c.db, c.producao)).rejects.toThrow(AcessoNegado);
    await expect(
      registrarRepasse(c.db, c.leitor, { quarta: '2027-03-17', dataRecebimento: '2027-03-17', valorRecebidoCentavos: 1, eventoIds: [outraSemana] }),
    ).rejects.toThrow(AcessoNegado);
    expect(await alertasDeRepasse(c.db, c.vendedor, '2027-03-18')).toEqual([]);
  });
});
