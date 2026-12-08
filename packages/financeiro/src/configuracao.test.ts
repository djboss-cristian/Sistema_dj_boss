import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asc } from 'drizzle-orm';
import { grupoPessoa } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { mensagemDeErro } from '@djboss/db/teste';
import { montarCenario } from './teste-apoio';
import { ITENS_CONFIGURACAO, SECOES_CONFIGURACAO, custoMensal, garantirConfiguracaoInicial, itensDeConfiguracao, itensPorSecao, lerLimitesDeSessao, lerConfiguracao, listarLancamentos, salvarConfiguracao } from './index';

let c: Awaited<ReturnType<typeof montarCenario>>;
const hoje = '2026-12-02';
beforeAll(async () => {
  c = await montarCenario();
  await garantirConfiguracaoInicial(c.db, c.dono, { hoje });
});
afterAll(() => c.fechar());

const item = async (chave: string) => (await itensDeConfiguracao(c.db, c.dono)).find((i) => i.chave === chave)!;

describe('configuração', () => {
  it('lista cada item com status; limites e nomes já vêm preenchidos', async () => {
    expect(await item('pro_labore')).toMatchObject({ status: 'a_preencher', tipo: 'valor_mensal' });
    expect(await item('regime_tributario')).toMatchObject({ status: 'a_preencher' });
    expect(await item('marcador_simulador')).toMatchObject({ status: 'preenchido', valor: { boaBp: 6000, ressalvaBp: 5000 } });
    // Sem nome fixo no código: o preparo do sistema grava o nome do dono.
    expect(await item('nome_documentos')).toMatchObject({ status: 'a_preencher', valor: '' });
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
    expect(pendentes).toEqual(['Pró-labore']);
  });

  it('preencher o valor mensal atualiza os pendentes e o status', async () => {
    const antes = await custoMensal(c.db, c.dono, '2027-01-01');
    await salvarConfiguracao(c.db, c.dono, 'pro_labore', { valorCentavos: 70000, dia: 15 }, { hoje });
    expect(await item('pro_labore')).toMatchObject({ status: 'preenchido', valor: { valorCentavos: 70000, dia: 15 } });
    const janeiro = await listarLancamentos(c.db, c.dono, { mes: '2027-01-01', hoje });
    expect(janeiro.find((l) => l.descricao === 'Pró-labore')).toMatchObject({ valorCentavos: 70000, vencimento: '2027-01-15' });
    expect((await custoMensal(c.db, c.dono, '2027-01-01')).totalCentavos).toBe(antes.totalCentavos + 70000);
  });

  it('regime "ainda não definido" continua a preencher; os outros ficam preenchidos', async () => {
    await salvarConfiguracao(c.db, c.dono, 'regime_tributario', 'nao_definido', { hoje });
    expect((await item('regime_tributario')).status).toBe('a_preencher');
    await salvarConfiguracao(c.db, c.dono, 'regime_tributario', 'simples_nacional', { hoje });
    expect(await item('regime_tributario')).toMatchObject({ status: 'preenchido', valor: 'simples_nacional' });
  });

  it('diária da equipe: começa a preencher, guarda centavos e pode voltar a vazio', async () => {
    expect(await item('diaria_equipe_centavos')).toMatchObject({ status: 'a_preencher', tipo: 'dinheiro_opcional', valor: null });
    await salvarConfiguracao(c.db, c.dono, 'diaria_equipe_centavos', 8000, { hoje });
    expect(await item('diaria_equipe_centavos')).toMatchObject({ status: 'preenchido', valor: 8000 });
    expect(await lerConfiguracao(c.db, 'diaria_equipe_centavos')).toBe(8000);
    await expect(salvarConfiguracao(c.db, c.dono, 'diaria_equipe_centavos', 0, { hoje })).rejects.toThrow(/maior que zero/);
    await salvarConfiguracao(c.db, c.dono, 'diaria_equipe_centavos', null, { hoje });
    expect((await item('diaria_equipe_centavos')).status).toBe('a_preencher');
    expect(await lerConfiguracao(c.db, 'diaria_equipe_centavos')).toBeNull();
  });

  it('alíquota de imposto: começa a preencher, aceita 0% a 100% e pode voltar a vazio', async () => {
    expect(await item('aliquota_imposto')).toMatchObject({ status: 'a_preencher', tipo: 'percentual', valor: null });
    await salvarConfiguracao(c.db, c.dono, 'aliquota_imposto', { aliquotaBp: 600 }, { hoje });
    expect(await item('aliquota_imposto')).toMatchObject({ status: 'preenchido', valor: { aliquotaBp: 600 } });
    await salvarConfiguracao(c.db, c.dono, 'aliquota_imposto', { aliquotaBp: null }, { hoje });
    expect((await item('aliquota_imposto')).status).toBe('a_preencher');
    await expect(salvarConfiguracao(c.db, c.dono, 'aliquota_imposto', { aliquotaBp: 10001 }, { hoje })).rejects.toThrow(/100%/);
  });

  it('riders: começam vazios, "a preencher", até o dono salvar o texto real', async () => {
    for (const chave of ['rider_camarim', 'rider_tecnico', 'rider_efeitos']) {
      const r = await item(chave);
      expect(r).toMatchObject({ status: 'a_preencher', tipo: 'texto_longo' });
      expect(r.valor).toBe('');
    }
    await salvarConfiguracao(c.db, c.dono, 'rider_camarim', '  Água sem gás\nToalhas pretas  ', { hoje });
    expect(await item('rider_camarim')).toMatchObject({ status: 'preenchido', valor: 'Água sem gás\nToalhas pretas' });
    expect(await lerConfiguracao(c.db, 'rider_camarim')).toBe('Água sem gás\nToalhas pretas');
    expect(await lerConfiguracao(c.db, 'rider_efeitos')).toBe('');
  });

  it('room list e flight list: linhas vazias somem; quarto precisa de tipo válido', async () => {
    expect(await item('room_list')).toMatchObject({ status: 'a_preencher', tipo: 'lista' });
    expect(await item('flight_list')).toMatchObject({ status: 'a_preencher', tipo: 'lista' });
    await salvarConfiguracao(
      c.db,
      c.dono,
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
    await expect(salvarConfiguracao(c.db, c.dono, 'room_list', [{ tipo: 'suite', hospedes: 'X' }], { hoje })).rejects.toThrow(/opç/);
    await expect(salvarConfiguracao(c.db, c.dono, 'flight_list', [{ nome: '', origem: '' }], { hoje })).rejects.toThrow(/pelo menos uma linha/);
    await salvarConfiguracao(c.db, c.dono, 'flight_list', [{ nome: 'Artista', origem: 'GRU' }], { hoje });
    expect(await lerConfiguracao(c.db, 'flight_list')).toEqual([{ nome: 'Artista', origem: 'GRU' }]);
  });

  it('prazos do CRM: já vêm com o padrão (lead parado 7 dias, aviso de hold 2 dias) e aceitam só números inteiros na faixa', async () => {
    expect(await lerConfiguracao(c.db, 'crm_lead_parado_dias')).toBe(7);
    expect(await lerConfiguracao(c.db, 'crm_aviso_hold_dias')).toBe(2);
    await salvarConfiguracao(c.db, c.dono, 'crm_lead_parado_dias', 10, { hoje });
    expect(await lerConfiguracao(c.db, 'crm_lead_parado_dias')).toBe(10);
    await expect(salvarConfiguracao(c.db, c.dono, 'crm_lead_parado_dias', 0, { hoje })).rejects.toThrow(/de 1 a 90/);
    await expect(salvarConfiguracao(c.db, c.dono, 'crm_aviso_hold_dias', 2.5, { hoje })).rejects.toThrow(/número inteiro/);
  });

  it('recusa valores inválidos', async () => {
    await expect(salvarConfiguracao(c.db, c.dono, 'regime_tributario', 'outro', { hoje })).rejects.toThrow();
    await expect(
      salvarConfiguracao(c.db, c.dono, 'marcador_simulador', { boaBp: 4000, ressalvaBp: 5000 }, { hoje }),
    ).rejects.toThrow(/maior/);
    await expect(salvarConfiguracao(c.db, c.dono, 'chave_inexistente', 'x', { hoje })).rejects.toThrow();
  });

  it('só o administrador vê e altera; financeiro com editar é recusado, mas a leitura interna segue aberta', async () => {
    const msg = await mensagemDeErro(salvarConfiguracao(c.db, c.financeiro, 'sessao_max_admin_min', 480, { hoje }));
    expect(msg).toMatch(/administrador/);
    await expect(salvarConfiguracao(c.db, c.financeiro, 'comissao_padrao_bp', 1000, { hoje })).rejects.toThrow(AcessoNegado);
    await expect(salvarConfiguracao(c.db, c.leitor, 'pro_labore', { valorCentavos: 1, dia: 1 }, { hoje })).rejects.toThrow(AcessoNegado);
    await expect(itensDeConfiguracao(c.db, c.financeiro)).rejects.toThrow(AcessoNegado);
    await expect(itensDeConfiguracao(c.db, c.vendedor)).rejects.toThrow(AcessoNegado);
    await salvarConfiguracao(c.db, c.dono, 'sessao_max_admin_min', 480, { hoje });
    // Leitura que não passa pela tela (limites de sessão, comissão) não depende de quem pergunta.
    expect(await lerLimitesDeSessao(c.db)).toMatchObject({ maxAdmin: 480 });
    expect(await lerConfiguracao(c.db, 'comissao_padrao_bp')).toBeTypeOf('number');
  });
});

describe('configuração por seção e itens novos', () => {
  it('toda seção tem título e itens; itensPorSecao agrupa na ordem das seções', async () => {
    expect(SECOES_CONFIGURACAO.map((s) => s.chave)).toEqual([
      'empresa', 'pessoal', 'financeiro', 'documentos', 'producao', 'crm', 'acessos', 'notificacoes', 'assistente', 'lixeira',
    ]);
    const grupos = itensPorSecao(await itensDeConfiguracao(c.db, c.dono));
    expect(grupos.map((g) => g.secao)).toEqual(SECOES_CONFIGURACAO.map((s) => s.chave));
    for (const g of grupos) {
      expect(g.itens.length).toBeGreaterThan(0);
      expect(g.itens.every((i) => i.secao === g.secao)).toBe(true);
    }
    const chaves = (s: string) => grupos.find((g) => g.secao === s)!.itens.map((i) => i.chave);
    expect(chaves('empresa')).toEqual(expect.arrayContaining(['regime_tributario', 'aliquota_imposto', 'cnpj', 'endereco_empresa', 'contador_nome', 'contador_contato']));
    expect(chaves('pessoal')).toEqual(['pro_labore', 'reserva_empresarial']);
    expect(chaves('crm')).toContain('comissao_padrao_bp');
    expect(chaves('acessos')).toEqual(['sessao_max_outros_min', 'sessao_max_admin_min']);
    expect(chaves('lixeira')).toEqual(['lixeira_dias']);
  });

  it('itens que viraram despesas fixas saem da configuração', () => {
    const chaves = ITENS_CONFIGURACAO.map((i) => i.chave);
    for (const k of ['contador', 'internet', 'starlink', 'operadora', 'ajuda_aluguel']) expect(chaves).not.toContain(k);
  });

  it('padrões: comissão 20%, sessão 120/480 min, lixeira 30 dias, datas de início vazias', async () => {
    expect(await item('comissao_padrao_bp')).toMatchObject({ status: 'preenchido', valor: 2000 });
    expect(await lerLimitesDeSessao(c.db)).toEqual({ maxOutros: 120, maxAdmin: 480 });
    expect(await lerConfiguracao(c.db, 'lixeira_dias')).toBe(30);
    expect(await lerConfiguracao(c.db, 'data_inicio_pj')).toBe('');
    expect(await item('data_inicio_pf')).toMatchObject({ status: 'preenchido' });
  });

  it('comissão padrão: pontos-base de 0 a 10000', async () => {
    await salvarConfiguracao(c.db, c.dono, 'comissao_padrao_bp', 1500, { hoje });
    expect(await lerConfiguracao(c.db, 'comissao_padrao_bp')).toBe(1500);
    await expect(salvarConfiguracao(c.db, c.dono, 'comissao_padrao_bp', 10001, { hoje })).rejects.toThrow(/0% a 100%/);
  });

  it('CNPJ: 14 dígitos (com ou sem máscara; guarda com máscara); vazio volta a preencher', async () => {
    expect(await item('cnpj')).toMatchObject({ status: 'a_preencher' });
    await salvarConfiguracao(c.db, c.dono, 'cnpj', '12345678000195', { hoje });
    expect(await item('cnpj')).toMatchObject({ status: 'preenchido', valor: '12.345.678/0001-95' });
    await expect(salvarConfiguracao(c.db, c.dono, 'cnpj', '123', { hoje })).rejects.toThrow(/14 dígitos/);
    await salvarConfiguracao(c.db, c.dono, 'cnpj', '', { hoje });
    expect(await item('cnpj')).toMatchObject({ status: 'a_preencher', valor: '' });
  });

  it('textos da empresa aceitam vazio; datas de início exigem AAAA-MM-DD válido', async () => {
    await salvarConfiguracao(c.db, c.dono, 'contador_nome', '  Contador Exemplo ', { hoje });
    expect(await item('contador_nome')).toMatchObject({ status: 'preenchido', valor: 'Contador Exemplo' });
    await salvarConfiguracao(c.db, c.dono, 'data_inicio_pj', '2026-01-01', { hoje });
    expect(await lerConfiguracao(c.db, 'data_inicio_pj')).toBe('2026-01-01');
    await expect(salvarConfiguracao(c.db, c.dono, 'data_inicio_pj', '01/01/2026', { hoje })).rejects.toThrow(/data/i);
    await expect(salvarConfiguracao(c.db, c.dono, 'data_inicio_pf', '2026-02-30', { hoje })).rejects.toThrow(/data/i);
    await salvarConfiguracao(c.db, c.dono, 'data_inicio_pj', '', { hoje });
    expect(await item('data_inicio_pj')).toMatchObject({ status: 'preenchido', valor: '' });
  });

  it('limite de sessão: positivo, admin até 480 e outros não passa do admin', async () => {
    await expect(salvarConfiguracao(c.db, c.dono, 'sessao_max_outros_min', 0, { hoje })).rejects.toThrow(/de 15 a 480/);
    await expect(salvarConfiguracao(c.db, c.dono, 'sessao_max_admin_min', 481, { hoje })).rejects.toThrow(/de 15 a 480/);
    await expect(salvarConfiguracao(c.db, c.dono, 'sessao_max_outros_min', 500, { hoje })).rejects.toThrow(/de 15 a 480/);
    await salvarConfiguracao(c.db, c.dono, 'sessao_max_admin_min', 240, { hoje });
    await expect(salvarConfiguracao(c.db, c.dono, 'sessao_max_outros_min', 300, { hoje })).rejects.toThrow(/não pode passar/);
    await salvarConfiguracao(c.db, c.dono, 'sessao_max_outros_min', 60, { hoje });
    await expect(salvarConfiguracao(c.db, c.dono, 'sessao_max_admin_min', 30, { hoje })).rejects.toThrow(/não pode ser menor/);
    expect(await lerLimitesDeSessao(c.db)).toEqual({ maxOutros: 60, maxAdmin: 240 });
  });
});
