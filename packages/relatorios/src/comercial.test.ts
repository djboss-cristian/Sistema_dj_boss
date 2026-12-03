import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado, carregarAcesso, definirPermissao } from '@djboss/core';
import { hojeEmSaoPaulo, somarDias } from '@djboss/financeiro';
import { criarCliente, criarNegociacao, moverEtapa } from '@djboss/crm';
import { montarCenario } from '../../eventos/src/teste-apoio';
import { relatorioComercial } from './comercial';

let c: Awaited<ReturnType<typeof montarCenario>>;
const hoje = hojeEmSaoPaulo();
const PERIODO = { de: somarDias(hoje, -3), ate: somarDias(hoje, 3) };

beforeAll(async () => {
  c = await montarCenario();
  const casaA = await criarCliente(c.db, c.vendedor, { nome: 'Casa Exemplo A' });
  const casaB = await criarCliente(c.db, c.vendedor2, { nome: 'Casa Exemplo B' });
  const nova = (a: typeof c.vendedor, clienteId: string, titulo: string, valorCentavos?: number) =>
    criarNegociacao(c.db, a, { clienteId, titulo, valorCentavos });

  const fechada = await nova(c.vendedor, casaA, 'Fechada', 800_000);
  await moverEtapa(c.db, c.vendedor, fechada, 'proposta');
  await moverEtapa(c.db, c.vendedor, fechada, 'fechado');
  const perdida = await nova(c.vendedor, casaA, 'Perdida', 100_000);
  await moverEtapa(c.db, c.vendedor, perdida, 'perdido', 'Data ocupada');
  const aberta = await nova(c.vendedor, casaA, 'Aberta', 200_000);
  await moverEtapa(c.db, c.vendedor, aberta, 'qualificado');

  const outra = await nova(c.vendedor2, casaB, 'Proposta do outro', 500_000);
  await moverEtapa(c.db, c.vendedor2, outra, 'proposta');
});
afterAll(() => c.fechar());

describe('relatório comercial', () => {
  it('por vendedor: novas, propostas, fechadas com valor, perdidas e taxa de fechamento', async () => {
    const r = await relatorioComercial(c.db, c.dono, PERIODO);
    const porId = Object.fromEntries(r.vendedores.map((v) => [v.vendedorId, v]));
    expect(porId[c.vendedor.usuarioId]).toMatchObject({
      nome: 'Vend Exemplo',
      novas: 3,
      propostas: 1,
      fechadas: 1,
      valorFechadoCentavos: 800_000,
      perdidas: 1,
      taxaFechamentoBp: 5000,
    });
    expect(porId[c.vendedor2.usuarioId]).toMatchObject({ novas: 1, propostas: 1, fechadas: 0, perdidas: 0, taxaFechamentoBp: null });
  });

  it('em aberto agora, por etapa, com valor', async () => {
    const r = await relatorioComercial(c.db, c.dono, PERIODO);
    const porId = Object.fromEntries(r.vendedores.map((v) => [v.vendedorId, v]));
    expect(porId[c.vendedor.usuarioId]!.abertas).toEqual({ lead: 0, qualificado: 1, proposta: 0, negociacao: 0 });
    expect(porId[c.vendedor.usuarioId]!.valorEmAbertoCentavos).toBe(200_000);
    expect(r.total).toMatchObject({ novas: 4, fechadas: 1, perdidas: 1, valorEmAbertoCentavos: 700_000 });
  });

  it('fora do período nada conta como novo, fechado ou perdido; o em aberto continua (é a foto de agora)', async () => {
    const r = await relatorioComercial(c.db, c.dono, { de: '2020-01-01', ate: '2020-01-31' });
    expect(r.total).toMatchObject({ novas: 0, propostas: 0, fechadas: 0, perdidas: 0, valorEmAbertoCentavos: 700_000 });
  });

  it('quem não é administrador vê só a própria carteira', async () => {
    await definirPermissao(c.db, c.dono, c.vendedor.usuarioId, 'relatorios', 'ver');
    const vendedor = await carregarAcesso(c.db, c.vendedor.usuarioId);
    const r = await relatorioComercial(c.db, vendedor, PERIODO);
    expect(r.vendedores.map((v) => v.vendedorId)).toEqual([c.vendedor.usuarioId]);
    expect(r.total.novas).toBe(3);
  });

  it('precisa de Relatórios e de CRM', async () => {
    await expect(relatorioComercial(c.db, c.vendedor2, PERIODO)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(relatorioComercial(c.db, c.financeiro, PERIODO)).rejects.toBeInstanceOf(AcessoNegado);
  });
});
