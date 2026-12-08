import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { AcessoNegado } from '@djboss/core';
import { lancamento } from '@djboss/db/schema';
import { marcarComoPago } from '@djboss/financeiro';
import { obterAcerto, salvarAcerto } from './acerto';
import { criarEvento } from './eventos';
import { PedidoInvalido } from './recibo';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

// Dados fictícios.
let c: Awaited<ReturnType<typeof montarCenario>>;
let show: string;

beforeAll(async () => {
  c = await montarCenario();
  show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show do acerto', data: '2026-11-20' });
});
afterAll(() => c.fechar());

const doAcerto = async (eventoId = show) =>
  (await c.db.select().from(lancamento).where(eq(lancamento.eventoId, eventoId))).filter((l) => /^(Extra do show|Desconto no show|Reembolso do contratante)/.test(l.descricao));
const por = async (prefixo: string, eventoId = show) => (await doAcerto(eventoId)).filter((l) => l.descricao.startsWith(prefixo));
const comissoes = async (eventoId = show) =>
  (await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, eventoId), eq(lancamento.origemEvento, 'comissao')))).map((l) => ({ id: l.id, valor: l.valorCentavos, status: l.status }));

describe('acerto pós-show', () => {
  it('sem registro: tudo zero e o total é só o cachê', async () => {
    expect(await obterAcerto(c.db, c.financeiro, show)).toEqual({
      cacheCombinadoCentavos: 1000000,
      extrasCentavos: 0,
      descontosCentavos: 0,
      reembolsoCentavos: 0,
      totalCentavos: 1000000,
      observacao: null,
    });
    expect(await doAcerto()).toHaveLength(0);
  });

  it('extras 50000, descontos 10000 e reembolso 30000 criam 3 lançamentos previstos ligados ao show', async () => {
    const antes = await comissoes();
    await salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 50000, descontosCentavos: 10000, reembolsoCentavos: 30000, observacao: 'Fechado no camarim' });
    const ls = await doAcerto();
    expect(ls).toHaveLength(3);
    for (const l of ls) expect(l).toMatchObject({ status: 'previsto', vencimento: '2026-11-20', caixaId: c.caixas.pj, eventoId: show });
    expect(await por('Extra do show')).toMatchObject([{ tipo: 'receita', valorCentavos: 50000 }]);
    expect(await por('Desconto no show')).toMatchObject([{ tipo: 'despesa', valorCentavos: 10000 }]);
    expect(await por('Reembolso do contratante')).toMatchObject([{ tipo: 'receita', valorCentavos: 30000 }]);
    expect(await obterAcerto(c.db, c.financeiro, show)).toEqual({
      cacheCombinadoCentavos: 1000000,
      extrasCentavos: 50000,
      descontosCentavos: 10000,
      reembolsoCentavos: 30000,
      totalCentavos: 1000000 + 70000,
      observacao: 'Fechado no camarim',
    });
    // A comissão do escritório não muda.
    expect(await comissoes()).toEqual(antes);
  });

  it('salvar de novo sem mudar não duplica', async () => {
    await salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 50000, descontosCentavos: 10000, reembolsoCentavos: 30000, observacao: 'Fechado no camarim' });
    expect(await doAcerto()).toHaveLength(3);
  });

  it('editar os extras para 60000 atualiza o mesmo lançamento', async () => {
    const [antes] = await por('Extra do show');
    await salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 60000, descontosCentavos: 10000, reembolsoCentavos: 30000 });
    const ls = await por('Extra do show');
    expect(ls).toHaveLength(1);
    expect(ls[0]).toMatchObject({ id: antes!.id, valorCentavos: 60000, status: 'previsto' });
  });

  it('zerar os descontos cancela o lançamento com o motivo "Acerto alterado"', async () => {
    await salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 60000, descontosCentavos: 0, reembolsoCentavos: 30000 });
    const [d] = await por('Desconto no show');
    expect(d).toMatchObject({ status: 'cancelado', motivoCancelamento: 'Acerto alterado' });
    expect((await obterAcerto(c.db, c.financeiro, show)).totalCentavos).toBe(1000000 + 60000 + 30000);
  });

  it('um desconto que volta depois cria um lançamento novo', async () => {
    await salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 60000, descontosCentavos: 5000, reembolsoCentavos: 30000 });
    const ls = (await por('Desconto no show')).filter((l) => l.status !== 'cancelado');
    expect(ls).toMatchObject([{ valorCentavos: 5000, status: 'previsto' }]);
  });

  it('com os extras pagos, mudar o valor é recusado; a observação muda', async () => {
    const [ex] = await por('Extra do show');
    await marcarComoPago(c.db, c.financeiro, ex!.id, { dataPagamento: '2026-11-25' });
    await expect(salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 70000, descontosCentavos: 5000, reembolsoCentavos: 30000 })).rejects.toThrow(
      new PedidoInvalido('O extra já foi recebido; não dá para mudar o valor.'),
    );
    await expect(salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 0, descontosCentavos: 5000, reembolsoCentavos: 30000 })).rejects.toThrow(PedidoInvalido);
    await salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 60000, descontosCentavos: 5000, reembolsoCentavos: 30000, observacao: 'Conferido' });
    const a = await obterAcerto(c.db, c.financeiro, show);
    expect(a).toMatchObject({ extrasCentavos: 60000, observacao: 'Conferido' });
    // A recusa desfez tudo: nada mudou nos outros.
    expect((await por('Extra do show'))[0]).toMatchObject({ valorCentavos: 60000, status: 'pago' });
  });

  it('recusa em um valor não deixa os outros mudarem pela metade', async () => {
    await expect(salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 70000, descontosCentavos: 9000, reembolsoCentavos: 30000 })).rejects.toThrow(PedidoInvalido);
    expect((await por('Desconto no show')).find((l) => l.status !== 'cancelado')).toMatchObject({ valorCentavos: 5000 });
    expect((await obterAcerto(c.db, c.financeiro, show)).descontosCentavos).toBe(5000);
  });

  it('com desconto e reembolso pagos, as mensagens são as de cada um', async () => {
    const [d] = (await por('Desconto no show')).filter((l) => l.status !== 'cancelado');
    const [r] = await por('Reembolso do contratante');
    await marcarComoPago(c.db, c.financeiro, d!.id, { dataPagamento: '2026-11-25' });
    await marcarComoPago(c.db, c.financeiro, r!.id, { dataPagamento: '2026-11-25' });
    await expect(salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 60000, descontosCentavos: 9000, reembolsoCentavos: 30000 })).rejects.toThrow(
      new PedidoInvalido('O desconto já foi pago; não dá para mudar o valor.'),
    );
    await expect(salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: 60000, descontosCentavos: 5000, reembolsoCentavos: 1 })).rejects.toThrow(
      new PedidoInvalido('O reembolso já foi recebido; não dá para mudar o valor.'),
    );
  });

  it('a comissão do show não muda em nenhum momento', async () => {
    const [cm] = await comissoes();
    expect(cm).toBeDefined();
    expect(cm).toMatchObject({ valor: 200000 * 1, status: 'previsto' });
  });

  it('show amarelo, inexistente ou na lixeira dá PedidoInvalido', async () => {
    const amarelo = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Reserva do acerto', data: '2026-11-21', status: 'amarelo', prazoReserva: '2026-11-19' });
    await expect(salvarAcerto(c.db, c.financeiro, amarelo, { extrasCentavos: 100, descontosCentavos: 0, reembolsoCentavos: 0 })).rejects.toThrow(PedidoInvalido);
    await expect(salvarAcerto(c.db, c.financeiro, '00000000-0000-0000-0000-000000000000', { extrasCentavos: 100, descontosCentavos: 0, reembolsoCentavos: 0 })).rejects.toThrow(PedidoInvalido);
    expect(await doAcerto(amarelo)).toHaveLength(0);
  });

  it('valores inválidos dão PedidoInvalido', async () => {
    for (const ruim of [-1, 1.5, Number.NaN, 1e18]) {
      await expect(salvarAcerto(c.db, c.financeiro, show, { extrasCentavos: ruim, descontosCentavos: 0, reembolsoCentavos: 0 })).rejects.toThrow(PedidoInvalido);
    }
  });

  it('exige Financeiro: ver para ler, editar para salvar', async () => {
    await expect(obterAcerto(c.db, c.vendedor, show)).rejects.toThrow(AcessoNegado);
    await expect(obterAcerto(c.db, c.producao, show)).rejects.toThrow(AcessoNegado);
    await expect(salvarAcerto(c.db, c.leitor, show, { extrasCentavos: 1, descontosCentavos: 0, reembolsoCentavos: 0 })).rejects.toThrow(AcessoNegado);
    await expect(obterAcerto(c.db, c.leitor, show)).resolves.toBeDefined();
  });

  it('dois envios ao mesmo tempo não duplicam os lançamentos', async () => {
    const outro = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Duplo envio do acerto', data: '2026-11-22' });
    const d = { extrasCentavos: 40000, descontosCentavos: 0, reembolsoCentavos: 0 };
    await Promise.all([salvarAcerto(c.db, c.financeiro, outro, d), salvarAcerto(c.db, c.financeiro, outro, d)]);
    expect((await por('Extra do show', outro)).filter((l) => l.status !== 'cancelado')).toHaveLength(1);
  });
});
