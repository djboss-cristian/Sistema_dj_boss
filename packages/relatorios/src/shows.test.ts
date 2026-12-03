import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado, carregarAcesso, definirPermissao } from '@djboss/core';
import { criarLancamento } from '@djboss/financeiro';
import { cancelarEvento, criarEvento, margemDoEvento } from '@djboss/eventos';
import { montarCenario, SHOW_VERDE } from '../../eventos/src/teste-apoio';
import { relatorioDeShows } from './shows';

let c: Awaited<ReturnType<typeof montarCenario>>;
let showA: string;
let showB: string;
const MAIO = { de: '2032-05-01', ate: '2032-05-31' };

beforeAll(async () => {
  c = await montarCenario();
  showA = await criarEvento(c.db, c.dono, {
    ...SHOW_VERDE, nome: 'Festa Alfa', data: '2032-05-08', cidade: 'Cidade Alfa', uf: 'SP',
    contratante: 'Contratante Um', cacheCentavos: 1_000_000, vendedorId: c.vendedor.usuarioId,
  });
  showB = await criarEvento(c.db, c.dono, {
    ...SHOW_VERDE, nome: 'Festa Beta', data: '2032-05-15', cidade: 'Cidade Beta', uf: 'MG',
    contratante: 'Contratante Dois', cacheCentavos: 500_000,
  });
  await criarEvento(c.db, c.dono, {
    ...SHOW_VERDE, nome: 'Reserva Gama', data: '2032-05-22', status: 'amarelo', prazoReserva: '2032-05-10', cacheCentavos: 300_000,
  });
  const cancelado = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Cancelado Delta', data: '2032-05-29' });
  await cancelarEvento(c.db, c.dono, cancelado, 'Teste fictício');
  // Fora do período: não entra.
  await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Junho', data: '2032-06-05' });
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa', tipoDespesa: 'por_evento', descricao: 'Combustível', categoriaId: c.cat('Logística'),
    valorCentavos: 50_000, vencimento: '2032-05-08', caixaId: c.caixas.pj, formaPagamento: 'pix', eventoId: showA,
  });
});
afterAll(() => c.fechar());

describe('relatório de shows', () => {
  it('só os verdes contam como confirmados; amarelos e cancelados ficam à parte', async () => {
    const r = await relatorioDeShows(c.db, c.dono, MAIO);
    expect(r.confirmados.quantidade).toBe(2);
    expect(r.shows.map((s) => s.nome)).toEqual(['Festa Alfa', 'Festa Beta']);
    expect(r.reservas.map((s) => s.nome)).toEqual(['Reserva Gama']);
    expect(r.cancelados.map((s) => s.nome)).toEqual(['Cancelado Delta']);
  });

  it('cachê, comissão e resultado batem com a margem de cada show', async () => {
    const r = await relatorioDeShows(c.db, c.dono, MAIO);
    const [ma, mb] = await Promise.all([margemDoEvento(c.db, c.dono, showA), margemDoEvento(c.db, c.dono, showB)]);
    expect(r.confirmados).toMatchObject({
      cacheCentavos: 1_500_000,
      comissaoCentavos: ma!.comissaoCentavos + mb!.comissaoCentavos,
      custosCentavos: 50_000,
      resultadoCentavos: ma!.resultadoCentavos + mb!.resultadoCentavos,
    });
    expect(r.confirmados.margemBp).toBe(Math.round(((ma!.resultadoCentavos + mb!.resultadoCentavos) * 10000) / 1_500_000));
    expect(r.shows[0]).toMatchObject({ resultadoCentavos: ma!.resultadoCentavos, margemBp: ma!.margemBp });
  });

  it('agrupa por mês, por cidade e por contratante', async () => {
    const r = await relatorioDeShows(c.db, c.dono, MAIO);
    expect(r.porMes).toEqual([expect.objectContaining({ mes: '2032-05-01', quantidade: 2, cacheCentavos: 1_500_000 })]);
    expect(r.porCidade).toEqual([
      { nome: 'Cidade Alfa (SP)', quantidade: 1, cacheCentavos: 1_000_000 },
      { nome: 'Cidade Beta (MG)', quantidade: 1, cacheCentavos: 500_000 },
    ]);
    expect(r.porContratante.map((l) => l.nome)).toEqual(['Contratante Um', 'Contratante Dois']);
  });

  it('sem Financeiro: vê só os próprios shows e sem valores', async () => {
    await definirPermissao(c.db, c.dono, c.vendedor.usuarioId, 'relatorios', 'ver');
    const vendedor = await carregarAcesso(c.db, c.vendedor.usuarioId);
    const r = await relatorioDeShows(c.db, vendedor, MAIO);
    expect(r.comValores).toBe(false);
    expect(r.shows.map((s) => s.nome)).toEqual(['Festa Alfa']);
    expect(r.confirmados).toMatchObject({ quantidade: 1, cacheCentavos: null, resultadoCentavos: null });
    expect(r.shows[0]!.resultadoCentavos).toBeNull();
  });

  it('precisa de Relatórios', async () => {
    await expect(relatorioDeShows(c.db, c.producao, MAIO)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(relatorioDeShows(c.db, c.vendedor2, MAIO)).rejects.toBeInstanceOf(AcessoNegado);
  });
});
