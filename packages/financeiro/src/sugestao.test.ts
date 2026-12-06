import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcessoNegado, apagar } from '@djboss/core';
import {
  cancelarLancamento,
  criarCategoria,
  criarLancamento,
  listarCategorias,
  normalizarDescricao,
  PALAVRAS_CATEGORIA,
  removerCategoria,
  sugerirCategoria,
} from './index';
import { montarCenario } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(async () => {
  await c.fechar();
});

const HOJE = '2026-12-15';
const sugerir = (descricao: string, tipo: 'receita' | 'despesa' = 'despesa', escopo: 'pj' | 'pf' = 'pj') =>
  sugerirCategoria(c.db, c.financeiro, descricao, tipo, escopo, { hoje: HOJE });

describe('normalizarDescricao', () => {
  it('minúsculas, sem acento, sem números e só palavras com 3 letras ou mais', () => {
    expect(normalizarDescricao('Gasolina Ipiranga Km 32')).toEqual(['gasolina', 'ipiranga']);
    expect(normalizarDescricao('Manutenção do Veículo, nº 12')).toEqual(['manutencao', 'veiculo']);
    expect(normalizarDescricao('  ')).toEqual([]);
    expect(normalizarDescricao('R$ 45,90 pedágio')).toEqual(['pedagio']);
  });
});

describe('dicionário de palavras', () => {
  it('só tem chaves normalizadas', () => {
    for (const k of Object.keys(PALAVRAS_CATEGORIA)) expect(k).toBe(normalizarDescricao(k).join(' '));
  });
});

describe('sugerirCategoria', () => {
  it('descrição vazia ou curta não sugere nada', async () => {
    expect(await sugerir('')).toBeNull();
    expect(await sugerir('   ')).toBeNull();
    expect(await sugerir('ab 12')).toBeNull();
  });

  it('palavra do dicionário: Combustível, subcategoria de Logística', async () => {
    const r = await sugerir('Gasolina Ipiranga Km 32');
    const logistica = c.cat('Logística');
    const cats = await listarCategorias(c.db, c.dono, 'pj');
    const comb = cats.find((x) => x.id === logistica)!.subcategorias.find((s) => s.nome === 'Combustível')!.id;
    expect(r).toEqual({ categoriaId: logistica, subcategoriaId: comb, motivo: 'palavra' });
  });

  it('palavra de várias palavras (sem parar) e categoria de topo (Equipamento)', async () => {
    expect((await sugerir('Recarga Sem Parar'))?.motivo).toBe('palavra');
    const eq = await sugerir('Cabo de áudio e fone');
    expect(eq).toEqual({ categoriaId: c.cat('Equipamento'), subcategoriaId: null, motivo: 'palavra' });
  });

  it('sem palavra conhecida e sem histórico: null', async () => {
    expect(await sugerir('Coisa qualquer xyzabc')).toBeNull();
  });

  it('o histórico vence o dicionário (3 lançamentos "Posto X" em Viagem)', async () => {
    const viagem = await criarCategoria(c.db, c.dono, { nome: 'Viagem', tipo: 'despesa', escopo: 'pj' });
    for (let i = 0; i < 3; i++) {
      await criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: `Posto X ${i}`,
        categoriaId: viagem,
        valorCentavos: 10000,
        vencimento: '2026-11-20',
        caixaId: c.caixas.pj,
        formaPagamento: 'pix',
      });
    }
    expect(await sugerir('Posto X')).toEqual({ categoriaId: viagem, subcategoriaId: null, motivo: 'historico' });
    // "Posto" sozinho é a primeira palavra relevante de "Posto Y": mesmo histórico.
    expect((await sugerir('Posto Y'))?.categoriaId).toBe(viagem);
  });

  it('histórico antigo (mais de 12 meses), cancelado e apagado não contam', async () => {
    const velha = await criarCategoria(c.db, c.dono, { nome: 'Velha', tipo: 'despesa', escopo: 'pj' });
    const { ids: antigo } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Zebrinha antiga',
      categoriaId: velha,
      valorCentavos: 1000,
      vencimento: '2025-10-10',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
    });
    expect(antigo.length).toBe(1);
    expect(await sugerir('Zebrinha')).toBeNull();

    const { ids: cancel } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Girafa cancelada',
      categoriaId: velha,
      valorCentavos: 1000,
      vencimento: '2026-11-10',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
    });
    await cancelarLancamento(c.db, c.financeiro, cancel[0]!, 'teste');
    expect(await sugerir('Girafa')).toBeNull();

    const { ids: apag } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Tucano apagado',
      categoriaId: velha,
      valorCentavos: 1000,
      vencimento: '2026-11-10',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
    });
    await apagar(c.db, c.financeiro, 'lancamento', apag[0]!);
    expect(await sugerir('Tucano')).toBeNull();
  });

  it('desempate: mais usada vence; empatadas, a mais recente', async () => {
    const a = await criarCategoria(c.db, c.dono, { nome: 'Cat A', tipo: 'despesa', escopo: 'pj' });
    const b = await criarCategoria(c.db, c.dono, { nome: 'Cat B', tipo: 'despesa', escopo: 'pj' });
    const novo = (cat: string, venc: string) =>
      criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: 'Lhama teste',
        categoriaId: cat,
        valorCentavos: 1000,
        vencimento: venc,
        caixaId: c.caixas.pj,
        formaPagamento: 'pix',
      });
    await novo(a, '2026-09-10');
    await novo(b, '2026-11-10');
    expect((await sugerir('Lhama'))?.categoriaId).toBe(b); // empate: a mais recente
    await novo(a, '2026-08-10');
    expect((await sugerir('Lhama'))?.categoriaId).toBe(a); // 2 contra 1
  });

  it('subcategoria mais usada dentro da categoria vencedora', async () => {
    const cats = await listarCategorias(c.db, c.dono, 'pj');
    const log = cats.find((x) => x.nome === 'Logística')!;
    const [s1, s2] = [log.subcategorias.find((s) => s.nome === 'Pedágio')!, log.subcategorias.find((s) => s.nome === 'Hospedagem')!];
    const novo = (sub: string) =>
      criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: 'Capivara trecho',
        categoriaId: log.id,
        subcategoriaId: sub,
        valorCentavos: 1000,
        vencimento: '2026-11-10',
        caixaId: c.caixas.pj,
        formaPagamento: 'pix',
      });
    await novo(s1.id);
    await novo(s2.id);
    await novo(s2.id);
    expect(await sugerir('Capivara')).toEqual({ categoriaId: log.id, subcategoriaId: s2.id, motivo: 'historico' });
  });

  it('respeita o tipo e o escopo', async () => {
    // "Viagem"/Posto é despesa PJ: receita e PF não herdam.
    expect((await sugerir('Posto X', 'receita'))?.motivo).not.toBe('historico');
    expect(await sugerir('Posto X', 'despesa', 'pf')).toBeNull();
    // PF não tem Logística: a palavra Combustível não resolve.
    expect(await sugerir('Gasolina', 'despesa', 'pf')).toBeNull();
    // Mas "uber" PF poderia... não existe lá também: null.
    expect(await sugerir('Uber centro', 'despesa', 'pf')).toBeNull();
  });

  it('categoria inativa não é sugerida pelo histórico nem pelo dicionário', async () => {
    const inativa = await criarCategoria(c.db, c.dono, { nome: 'Sumida', tipo: 'despesa', escopo: 'pj' });
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Raposa gasto',
      categoriaId: inativa,
      valorCentavos: 1000,
      vencimento: '2026-11-10',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
    });
    expect((await sugerir('Raposa'))?.categoriaId).toBe(inativa);
    await removerCategoria(c.db, c.dono, inativa);
    expect(await sugerir('Raposa')).toBeNull();
  });

  it('exige financeiro ver; vendedor é negado', async () => {
    await expect(sugerirCategoria(c.db, c.vendedor, 'Gasolina', 'despesa', 'pj')).rejects.toThrow(AcessoNegado);
    expect(await sugerirCategoria(c.db, c.leitor, 'Gasolina', 'despesa', 'pj')).not.toBeNull();
  });
});
