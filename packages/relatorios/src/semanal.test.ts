import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { auditoria, categoria, subcategoria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { cancelarLancamento, criarLancamento } from '@djboss/financeiro';
import { adicionarEquipe, criarEvento, lancarValorDaEquipe } from '@djboss/eventos';
import { montarCenario, SHOW_VERDE } from '../../eventos/src/teste-apoio';
import { PedidoInvalido } from './gerador';
import { baixarSemanal, desenharSemanal, pdfSemanal, relatorioSemanal, textoViagem, type RelatorioSemanal } from './semanal';

let c: Awaited<ReturnType<typeof montarCenario>>;
// 08/03/2032 é segunda-feira; a semana vai até 14/03.
const QUARTA = '2032-03-10';
const SEMANA = { de: '2032-03-08', ate: '2032-03-14' };
const paginas = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPageCount();

beforeAll(async () => {
  c = await montarCenario();
  const show = await criarEvento(c.db, c.dono, {
    ...SHOW_VERDE, nome: 'Festa Alfa', data: '2032-03-13', cidade: 'Cidade Alfa', uf: 'SP', cacheCentavos: 1_000_000, ajudaCustoCentavos: 180_000,
  });
  await adicionarEquipe(c.db, c.dono, show, { nome: 'Roadie Exemplo', funcao: 'Roadie' });
  const [comb] = await c.db
    .select({ categoriaId: categoria.id, subcategoriaId: subcategoria.id })
    .from(subcategoria)
    .innerJoin(categoria, eq(categoria.id, subcategoria.categoriaId))
    .where(and(eq(categoria.nome, 'Logística'), eq(categoria.escopo, 'pj'), eq(subcategoria.nome, 'Combustível')));
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa', tipoDespesa: 'por_evento', descricao: 'Combustível da viagem', categoriaId: comb!.categoriaId, subcategoriaId: comb!.subcategoriaId,
    valorCentavos: 131_000, vencimento: '2032-03-12', pago: true, dataPagamento: '2032-03-12', caixaId: c.caixas.pj, formaPagamento: 'pix', eventoId: show,
  });
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa', descricao: 'Aluguel do estúdio', categoriaId: c.cat('Administrativo'), valorCentavos: 60_000,
    vencimento: '2032-03-09', pago: true, dataPagamento: '2032-03-09', caixaId: c.caixas.pj, formaPagamento: 'pix',
  });
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa', descricao: 'Aluguel da semana passada', categoriaId: c.cat('Administrativo'), valorCentavos: 50_000,
    vencimento: '2032-03-02', pago: true, dataPagamento: '2032-03-02', caixaId: c.caixas.pj, formaPagamento: 'pix',
  });
  await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Festa Beta', data: '2032-03-20', cidade: 'Cidade Beta', uf: 'MG', status: 'amarelo', prazoReserva: '2032-03-15' });
  await criarLancamento(c.db, c.dono, {
    tipo: 'despesa', descricao: 'Contador exemplo', categoriaId: c.cat('Administrativo'), valorCentavos: 30_000,
    vencimento: '2032-03-17', caixaId: c.caixas.pj, formaPagamento: 'pix',
  });
});
afterAll(() => c.fechar());

const vazio = (extra: Partial<RelatorioSemanal> = {}): RelatorioSemanal => ({
  semana: SEMANA,
  numeros: { totalCentavos: 0, comissaoAgenciaCentavos: 0, despesasCentavos: 0, resultadoCentavos: 0 },
  shows: [],
  viagem: { ajudaCentavos: 0, viagemCentavos: 0, sobraCentavos: 0 },
  equipe: [],
  maioresDespesas: [],
  proximaSemana: { shows: [], contasAPagarCentavos: 0, quarta: null },
  ...extra,
});

describe('textoViagem', () => {
  it('sobrou e faltou', () => {
    expect(textoViagem({ ajudaCentavos: 180000, viagemCentavos: 131000, sobraCentavos: 49000 })).toBe('Ajuda R$ 1.800,00 × viagem R$ 1.310,00 = sobrou R$ 490,00');
    expect(textoViagem({ ajudaCentavos: 100000, viagemCentavos: 130000, sobraCentavos: -30000 })).toBe('Ajuda R$ 1.000,00 × viagem R$ 1.300,00 = faltou R$ 300,00');
  });
});

describe('relatorioSemanal', () => {
  it('a semana vai de segunda a domingo e os números batem', async () => {
    const r = await relatorioSemanal(c.db, c.dono, { referencia: QUARTA, escopo: 'pj' });
    expect(r.semana).toEqual(SEMANA);
    expect(r.shows.map((s) => s.nome)).toEqual(['Festa Alfa']);
    const s = r.shows[0]!;
    expect(s.totalCentavos).toBe(1_000_000);
    expect(s.ajudaCentavos).toBe(180_000);
    expect(s.cacheCentavos).toBe(820_000);
    expect(s.despesasCentavos).toBe(131_000);
    expect(s.resultadoCentavos).toBe(s.totalCentavos - s.comissaoCentavos - s.despesasCentavos);
    expect(r.numeros.resultadoCentavos).toBe(r.numeros.totalCentavos - r.numeros.comissaoAgenciaCentavos - r.numeros.despesasCentavos);
    expect(r.numeros.totalCentavos).toBe(1_000_000);
    expect(r.viagem).toEqual({ ajudaCentavos: 180_000, viagemCentavos: 131_000, sobraCentavos: 49_000 });
    expect(r.equipe.map((m) => m.nome)).toEqual([]); // sem valor lançado, a equipe não entra na lista de pagamentos
  });

  it('maiores despesas comparam com a semana anterior; próxima semana traz shows e contas', async () => {
    const r = await relatorioSemanal(c.db, c.dono, { referencia: SEMANA.ate, escopo: 'pj' });
    const adm = r.maioresDespesas.find((d) => d.categoria === 'Administrativo')!;
    expect(adm).toEqual({ categoria: 'Administrativo', estaSemanaCentavos: 60_000, semanaAnteriorCentavos: 50_000 });
    expect(r.maioresDespesas.length).toBeLessThanOrEqual(5);
    expect(r.proximaSemana.shows.map((s) => s.nome)).toEqual(['Festa Beta']);
    // O contador (30.000) e a comissão do show da semana, que vence na quarta seguinte (17/03).
    expect(r.proximaSemana.contasAPagarCentavos).toBe(30_000 + r.shows[0]!.comissaoCentavos);
    expect(r.shows[0]!.comissaoCentavos).toBe(164_000);
  });

  it('só quem vê relatórios financeiros; escopo e data inválidos são pedido inválido', async () => {
    await expect(relatorioSemanal(c.db, c.vendedor, { referencia: QUARTA, escopo: 'pj' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(relatorioSemanal(c.db, c.dono, { referencia: QUARTA, escopo: 'xx' as 'pj' })).rejects.toBeInstanceOf(PedidoInvalido);
    await expect(relatorioSemanal(c.db, c.dono, { referencia: '2032-02-31', escopo: 'pj' })).rejects.toBeInstanceOf(PedidoInvalido);
  });
});

describe('pdfSemanal', () => {
  it('semana vazia gera 1 página', async () => {
    expect(await paginas(await pdfSemanal(vazio(), '2032-03-15'))).toBe(1);
  });

  it('20 shows ainda cabem em 1 página', async () => {
    const shows = Array.from({ length: 20 }, (_, i) => ({
      nome: `Show de exemplo com nome bem comprido número ${i + 1}`, data: '2032-03-13', totalCentavos: 1_000_000, ajudaCentavos: 100_000,
      cacheCentavos: 900_000, comissaoCentavos: 90_000, despesasCentavos: 50_000, resultadoCentavos: 860_000,
    }));
    const r = vazio({
      shows,
      equipe: Array.from({ length: 20 }, (_, i) => ({ nome: `Pessoa ${i + 1}`, valorCentavos: 10_000 })),
      maioresDespesas: Array.from({ length: 5 }, (_, i) => ({ categoria: `Categoria ${i}`, estaSemanaCentavos: 1000, semanaAnteriorCentavos: 900 })),
      proximaSemana: { shows: shows.map((s) => ({ nome: s.nome, data: s.data, cidade: 'Cidade Exemplo (SP)' })), contasAPagarCentavos: 5_000, quarta: { data: QUARTA, esperadoCentavos: 123_456 } },
    });
    expect(await paginas(await pdfSemanal(r, '2032-03-15'))).toBe(1);
  });
});

describe('cabe na página', () => {
  it('pior caso (20 shows, 20 pessoas, 15 categorias): termina acima da margem e mostra os "+N"', async () => {
    const shows = Array.from({ length: 20 }, (_, i) => ({
      nome: `Show ${i + 1}`, data: '2032-03-13', totalCentavos: 1_000_000, ajudaCentavos: 100_000,
      cacheCentavos: 900_000, comissaoCentavos: 90_000, despesasCentavos: 50_000, resultadoCentavos: 860_000,
    }));
    const r = vazio({
      shows,
      equipe: Array.from({ length: 20 }, (_, i) => ({ nome: `Pessoa ${i + 1}`, valorCentavos: 10_000 })),
      maioresDespesas: Array.from({ length: 15 }, (_, i) => ({ categoria: `Categoria ${i}`, estaSemanaCentavos: 1000, semanaAnteriorCentavos: 900 })),
      proximaSemana: { shows: shows.map((s) => ({ nome: s.nome, data: s.data, cidade: 'Cidade (SP)' })), contasAPagarCentavos: 5_000, quarta: { data: QUARTA, esperadoCentavos: 1 } },
    });
    const d = await desenharSemanal(r, '2032-03-15');
    expect(d.yFinal).toBeGreaterThanOrEqual(d.margemInferior);
    expect(d.linhasMais).toEqual(expect.arrayContaining(['+12 shows', '+12 pessoas', '+10 categorias']));
    expect(d.linhasMais).toContain('+15 shows');
  });
});

describe('equipe com valores', () => {
  it('soma por nome, ignora cancelado e ordena do maior para o menor', async () => {
    const cc = await montarCenario();
    try {
      const mk = (nome: string, data: string) => criarEvento(cc.db, cc.dono, { ...SHOW_VERDE, nome, data, cacheCentavos: 500_000 });
      const s1 = await mk('Eq Um', '2032-03-09');
      const s2 = await mk('Eq Dois', '2032-03-11');
      const lanca = async (show: string, nome: string, funcao: string, valor: number, cancelar = false) => {
        const id = await adicionarEquipe(cc.db, cc.dono, show, { nome, funcao });
        const lid = await lancarValorDaEquipe(cc.db, cc.dono, id, valor);
        if (cancelar) await cancelarLancamento(cc.db, cc.dono, lid, 'Teste fictício');
      };
      await lanca(s1, 'Ana Exemplo', 'Roadie', 20_000);
      await lanca(s2, 'Ana Exemplo', 'Roadie', 15_000);
      await lanca(s1, 'Beto Exemplo', 'Filmmaker', 50_000);
      await lanca(s2, 'Caio Exemplo', 'Técnico', 99_000, true);
      const r = await relatorioSemanal(cc.db, cc.dono, { referencia: QUARTA, escopo: 'pj' });
      expect(r.equipe).toEqual([
        { nome: 'Beto Exemplo', valorCentavos: 50_000 },
        { nome: 'Ana Exemplo', valorCentavos: 35_000 },
      ]);
    } finally {
      await cc.fechar();
    }
  });
});

describe('baixarSemanal', () => {
  it('gera o PDF, registra na auditoria e nega a quem não pode', async () => {
    const arq = await baixarSemanal(c.db, c.dono, { referencia: QUARTA, escopo: 'pj' });
    expect(arq.tipoMime).toBe('application/pdf');
    expect(arq.nome).toBe('semanal-pj-2032-03-08.pdf');
    expect(await paginas(arq.bytes)).toBe(1);
    const reg = await c.db.select().from(auditoria).where(eq(auditoria.registroId, 'semanal'));
    expect(reg).toHaveLength(1);
    expect(reg[0]).toMatchObject({ tabela: 'exportacao', acao: 'EXPORTAR' });
    await expect(baixarSemanal(c.db, c.vendedor, { referencia: QUARTA, escopo: 'pj' })).rejects.toBeInstanceOf(AcessoNegado);
  });
});
