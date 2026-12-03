import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asc } from 'drizzle-orm';
import { grupoPessoa } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import { custoMensal, garantirConfiguracaoInicial, itensDeConfiguracao, lerConfiguracao, listarLancamentos, salvarConfiguracao } from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
const hoje = '2026-12-02';
beforeAll(async () => {
  c = await montarCenario();
  await garantirConfiguracaoInicial(c.db, c.dono, { hoje });
});
afterAll(() => c.fechar());

const item = async (chave: string) => (await itensDeConfiguracao(c.db, c.leitor)).find((i) => i.chave === chave)!;

describe('configuração', () => {
  it('lista cada item com status; limites e nomes já vêm preenchidos', async () => {
    expect(await item('contador')).toMatchObject({ status: 'a_preencher', tipo: 'valor_mensal' });
    expect(await item('regime_tributario')).toMatchObject({ status: 'a_preencher' });
    expect(await item('marcador_simulador')).toMatchObject({ status: 'preenchido', valor: { boaBp: 6000, ressalvaBp: 5000 } });
    expect(await item('nome_documentos')).toMatchObject({ status: 'preenchido', valor: 'Christian André' });
    expect(await item('nome_exibicao')).toMatchObject({ status: 'preenchido', valor: 'DJ Boss' });
  });

  it('cria os 5 grupos iniciais de pessoas, uma vez só e na ordem', async () => {
    await garantirConfiguracaoInicial(c.db, c.dono, { hoje });
    const grupos = await c.db.select().from(grupoPessoa).orderBy(asc(grupoPessoa.ordem));
    expect(grupos.map((g) => g.nome)).toEqual(['Artistas', 'Vendedores', 'Equipe técnica', 'Dançarinas', 'Produção']);
  });

  it('itens sem valor viram lançamentos pendentes de valor (uma vez só)', async () => {
    await garantirConfiguracaoInicial(c.db, c.dono, { hoje });
    const dezembro = await listarLancamentos(c.db, c.dono, { mes: '2026-12-01', hoje });
    const pendentes = dezembro.filter((l) => l.statusExibido === 'pendente_valor').map((l) => l.descricao).sort();
    expect(pendentes).toEqual(['Ajuda de aluguel', 'Contador', 'Internet', 'Operadora', 'Pró-labore', 'Starlink']);
  });

  it('preencher o valor mensal atualiza os pendentes e o status', async () => {
    const antes = await custoMensal(c.db, c.dono, '2027-01-01');
    await salvarConfiguracao(c.db, c.financeiro, 'contador', { valorCentavos: 70000, dia: 15 }, { hoje });
    expect(await item('contador')).toMatchObject({ status: 'preenchido', valor: { valorCentavos: 70000, dia: 15 } });
    const janeiro = await listarLancamentos(c.db, c.dono, { mes: '2027-01-01', hoje });
    expect(janeiro.find((l) => l.descricao === 'Contador')).toMatchObject({ valorCentavos: 70000, vencimento: '2027-01-15' });
    expect((await custoMensal(c.db, c.dono, '2027-01-01')).totalCentavos).toBe(antes.totalCentavos + 70000);
  });

  it('regime "ainda não definido" continua a preencher; os outros ficam preenchidos', async () => {
    await salvarConfiguracao(c.db, c.financeiro, 'regime_tributario', 'nao_definido', { hoje });
    expect((await item('regime_tributario')).status).toBe('a_preencher');
    await salvarConfiguracao(c.db, c.financeiro, 'regime_tributario', 'simples_nacional', { hoje });
    expect(await item('regime_tributario')).toMatchObject({ status: 'preenchido', valor: 'simples_nacional' });
  });

  it('alíquota de imposto: começa a preencher, aceita 0% a 100% e pode voltar a vazio', async () => {
    expect(await item('aliquota_imposto')).toMatchObject({ status: 'a_preencher', tipo: 'percentual', valor: null });
    await salvarConfiguracao(c.db, c.financeiro, 'aliquota_imposto', { aliquotaBp: 600 }, { hoje });
    expect(await item('aliquota_imposto')).toMatchObject({ status: 'preenchido', valor: { aliquotaBp: 600 } });
    await salvarConfiguracao(c.db, c.financeiro, 'aliquota_imposto', { aliquotaBp: null }, { hoje });
    expect((await item('aliquota_imposto')).status).toBe('a_preencher');
    await expect(salvarConfiguracao(c.db, c.financeiro, 'aliquota_imposto', { aliquotaBp: 10001 }, { hoje })).rejects.toThrow(/100%/);
  });

  it('riders: texto de exemplo fica "a preencher" até o dono salvar o texto real', async () => {
    for (const chave of ['rider_camarim', 'rider_tecnico', 'rider_efeitos']) {
      const r = await item(chave);
      expect(r).toMatchObject({ status: 'a_preencher', tipo: 'texto_longo' });
      expect(String(r.valor)).toMatch(/exemplo/i);
    }
    await salvarConfiguracao(c.db, c.financeiro, 'rider_camarim', '  Água sem gás\nToalhas pretas  ', { hoje });
    expect(await item('rider_camarim')).toMatchObject({ status: 'preenchido', valor: 'Água sem gás\nToalhas pretas' });
    expect(await lerConfiguracao(c.db, 'rider_camarim')).toBe('Água sem gás\nToalhas pretas');
    expect(String(await lerConfiguracao(c.db, 'rider_efeitos'))).toMatch(/exemplo/i);
  });

  it('room list e flight list: linhas vazias somem; quarto precisa de tipo válido', async () => {
    expect(await item('room_list')).toMatchObject({ status: 'a_preencher', tipo: 'lista' });
    expect(await item('flight_list')).toMatchObject({ status: 'a_preencher', tipo: 'lista' });
    await salvarConfiguracao(
      c.db,
      c.financeiro,
      'room_list',
      [
        { tipo: 'single', hospedes: 'Artista' },
        { tipo: '', hospedes: '' },
        { tipo: 'duplo', hospedes: 'Roadie Exemplo, Filmmaker Exemplo' },
      ],
      { hoje },
    );
    expect(await item('room_list')).toMatchObject({
      status: 'preenchido',
      valor: [
        { tipo: 'single', hospedes: 'Artista' },
        { tipo: 'duplo', hospedes: 'Roadie Exemplo, Filmmaker Exemplo' },
      ],
    });
    await expect(salvarConfiguracao(c.db, c.financeiro, 'room_list', [{ tipo: 'suite', hospedes: 'X' }], { hoje })).rejects.toThrow(/opç/);
    await expect(salvarConfiguracao(c.db, c.financeiro, 'flight_list', [{ nome: '', origem: '' }], { hoje })).rejects.toThrow(/pelo menos uma linha/);
    await salvarConfiguracao(c.db, c.financeiro, 'flight_list', [{ nome: 'Artista', origem: 'GRU' }], { hoje });
    expect(await lerConfiguracao(c.db, 'flight_list')).toEqual([{ nome: 'Artista', origem: 'GRU' }]);
  });

  it('prazos do CRM: já vêm com o padrão (lead parado 7 dias, aviso de hold 2 dias) e aceitam só números inteiros na faixa', async () => {
    expect(await lerConfiguracao(c.db, 'crm_lead_parado_dias')).toBe(7);
    expect(await lerConfiguracao(c.db, 'crm_aviso_hold_dias')).toBe(2);
    await salvarConfiguracao(c.db, c.financeiro, 'crm_lead_parado_dias', 10, { hoje });
    expect(await lerConfiguracao(c.db, 'crm_lead_parado_dias')).toBe(10);
    await expect(salvarConfiguracao(c.db, c.financeiro, 'crm_lead_parado_dias', 0, { hoje })).rejects.toThrow(/de 1 a 90/);
    await expect(salvarConfiguracao(c.db, c.financeiro, 'crm_aviso_hold_dias', 2.5, { hoje })).rejects.toThrow(/número inteiro/);
  });

  it('recusa valores inválidos', async () => {
    await expect(salvarConfiguracao(c.db, c.financeiro, 'regime_tributario', 'outro', { hoje })).rejects.toThrow();
    await expect(
      salvarConfiguracao(c.db, c.financeiro, 'marcador_simulador', { boaBp: 4000, ressalvaBp: 5000 }, { hoje }),
    ).rejects.toThrow(/maior/);
    await expect(salvarConfiguracao(c.db, c.financeiro, 'chave_inexistente', 'x', { hoje })).rejects.toThrow();
  });

  it('só quem edita o financeiro altera', async () => {
    await expect(salvarConfiguracao(c.db, c.leitor, 'contador', { valorCentavos: 1, dia: 1 }, { hoje })).rejects.toThrow(AcessoNegado);
    await expect(itensDeConfiguracao(c.db, c.vendedor)).rejects.toThrow(AcessoNegado);
  });
});
