import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { auditoria, categoria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { CATEGORIA_AJUSTES, criarLancamento, dre } from '@djboss/financeiro';
import { montarCenario } from '../../eventos/src/teste-apoio';
import { LINHAS_DRE_INVESTIDOR, baixarDreInvestidor, dreInvestidor, montarDreInvestidor, pdfDreInvestidor, planilhaDreInvestidor } from './dre-investidor';
import { PedidoInvalido } from './gerador';

let c: Awaited<ReturnType<typeof montarCenario>>;
const ATE = '2034-03-31';
const pj = () => ({ caixaId: c.caixas.pj, formaPagamento: 'pix' as const, contaId: c.contaPj });

beforeAll(async () => {
  c = await montarCenario();
  const [ajustes] = await c.db.insert(categoria).values({ nome: CATEGORIA_AJUSTES, tipo: 'despesa', escopo: 'pj', ordem: 99 }).returning();
  const rec = (descricao: string, valor: number, dia: string) =>
    criarLancamento(c.db, c.dono, { ...pj(), tipo: 'receita', descricao, categoriaId: c.cat('Shows'), valorCentavos: valor, vencimento: dia, pago: true, dataPagamento: dia });
  const desp = (descricao: string, cat: string | { id: string }, valor: number, dia: string) =>
    criarLancamento(c.db, c.dono, { ...pj(), tipo: 'despesa', descricao, categoriaId: typeof cat === 'string' ? c.cat(cat) : cat.id, valorCentavos: valor, vencimento: dia, pago: true, dataPagamento: dia });
  await rec('Cachê de março deste ano', 500_000, '2034-03-05');
  await rec('Cachê de janeiro deste ano', 300_000, '2034-01-10');
  await rec('Cachê do ano passado', 400_000, '2033-02-10');
  await rec('Cachê antigo, fora dos 12 meses', 90_000, '2032-12-10');
  await desp('Aluguel do estúdio', 'Administrativo', 60_000, '2034-03-09');
  await desp('Aluguel de fevereiro do ano passado', 'Administrativo', 50_000, '2033-02-09');
  await desp('Juros da fatura', ajustes!, 7_000, '2034-03-12');
});
afterAll(() => c.fechar());

describe('montarDreInvestidor', () => {
  it('deriva receita líquida, margem bruta, EBITDA e resultado', () => {
    const r = montarDreInvestidor('jan/2034', [
      { linha: 'receita', total: 1_000_000 },
      { linha: 'deducao', total: 100_000 },
      { linha: 'custo', total: 300_000 },
      { linha: 'despesa', total: 200_000 },
      { linha: 'financeiro', total: 20_000 },
    ]);
    expect(r.receitaLiquida).toBe(900_000);
    expect(r.margemBruta).toBe(600_000);
    expect(r.margemBrutaBp).toBe(6667);
    expect(r.ebitda).toBe(400_000);
    expect(r.margemEbitdaBp).toBe(4444);
    expect(r.resultado).toBe(380_000);
  });

  it('margens ficam nulas quando a receita líquida é zero', () => {
    const r = montarDreInvestidor('vazio', []);
    expect(r.margemBrutaBp).toBeNull();
    expect(r.margemEbitdaBp).toBeNull();
    expect(r.resultado).toBe(0);
  });
});

describe('dreInvestidor', () => {
  it('traz 12 meses terminando no mês de "até", com o ano passado no mesmo intervalo', async () => {
    const r = await dreInvestidor(c.db, c.dono, { escopo: 'pj', ate: ATE });
    expect(r.meses).toHaveLength(12);
    expect(r.meses[0]!.rotulo).toBe('abr/2033');
    expect(r.meses[11]!.rotulo).toBe('mar/2034');
    expect(r.meses[11]!.receitaBruta).toBe(500_000);
    expect(r.meses[11]!.despesasOperacionais).toBe(60_000);
    expect(r.meses[11]!.resultadoFinanceiro).toBe(7_000);
    expect(r.esteAno.receitaBruta).toBe(800_000);
    expect(r.anoPassado.receitaBruta).toBe(400_000);
    expect(r.anoPassado.despesasOperacionais).toBe(50_000);
  });

  it('resultado igual ao DRE atual', async () => {
    const r = await dreInvestidor(c.db, c.dono, { escopo: 'pj', ate: ATE });
    const atual = await dre(c.db, c.dono, { escopo: 'pj', de: '2034-01-01', ate: '2034-03-01' });
    const passado = await dre(c.db, c.dono, { escopo: 'pj', de: '2033-01-01', ate: '2033-03-01' });
    expect(r.esteAno.resultado).toBe(atual.resultadoCentavos);
    expect(r.anoPassado.resultado).toBe(passado.resultadoCentavos);
    expect(r.esteAno.resultado).toBe(800_000 - 60_000 - 7_000);
  });

  it('só quem vê relatórios financeiros; escopo e data inválidos são pedido inválido', async () => {
    await expect(dreInvestidor(c.db, c.vendedor, { escopo: 'pj', ate: ATE })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(dreInvestidor(c.db, c.dono, { escopo: 'xx' as 'pj', ate: ATE })).rejects.toBeInstanceOf(PedidoInvalido);
    await expect(dreInvestidor(c.db, c.dono, { escopo: 'pj', ate: '2034-02-30' })).rejects.toBeInstanceOf(PedidoInvalido);
  });
});

describe('arquivos', () => {
  it('planilha tem fórmula', async () => {
    const r = await dreInvestidor(c.db, c.dono, { escopo: 'pj', ate: ATE });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await planilhaDreInvestidor(r)) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['12 meses', 'Este ano × ano passado']);
    const doze = wb.getWorksheet('12 meses')!;
    // Linha 9 = EBITDA; coluna B = primeiro mês.
    const ebitda = doze.getCell('B9').value as ExcelJS.CellFormulaValue;
    expect(ebitda.formula).toBe('B6-B8');
    expect((doze.getCell('B4').value as ExcelJS.CellFormulaValue).formula).toBe('B2-B3');
    expect((doze.getCell('B12').value as ExcelJS.CellFormulaValue).formula).toBe('B9-B11');
    // Receita bruta (valor puro) e resultado em cache batem com a conta.
    expect(doze.getCell('M2').value).toBe(5_000);
    expect((doze.getCell('M12').value as ExcelJS.CellFormulaValue).result).toBe((500_000 - 60_000 - 7_000) / 100);
    const anos = wb.getWorksheet('Este ano × ano passado')!;
    expect((anos.getCell('B9').value as ExcelJS.CellFormulaValue).formula).toBe('B6-B8');
    expect(anos.getCell('B2').value).toBe(8_000);
    expect((anos.getCell('D2').value as ExcelJS.CellFormulaValue).formula).toBeDefined();
  });

  it('PDF é gerado (duas tabelas)', async () => {
    const r = await dreInvestidor(c.db, c.dono, { escopo: 'pj', ate: ATE });
    const pdf = await pdfDreInvestidor(r, '2034-04-01');
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(2);
    for (const p of doc.getPages()) expect(p.getWidth()).toBeGreaterThan(p.getHeight());
    expect(doc.getTitle()).toContain('DRE para investidor');
  });

  it('as 13 colunas cabem na página (sem texto cortado) mesmo com valores de nove dígitos', async () => {
    const doc = await PDFDocument.create();
    const normal = await doc.embedFont(StandardFonts.Helvetica);
    const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
    const tam = 8;
    const util = 842 - 2 * 36;
    const rotulo = Math.max(...LINHAS_DRE_INVESTIDOR.map((l) => normal.widthOfTextAtSize(l.nome, tam)), negrito.widthOfTextAtSize('Linha', tam)) + 8;
    const numero = Math.max(normal.widthOfTextAtSize('-99.999.999', tam), negrito.widthOfTextAtSize('mar/2034', tam)) + 8;
    expect(rotulo + 12 * numero).toBeLessThanOrEqual(util);
  });

  it('baixar valida o formato, nega sem acesso e registra na auditoria', async () => {
    await expect(baixarDreInvestidor(c.db, c.dono, { escopo: 'pj', ate: ATE, formato: 'csv' as 'pdf' })).rejects.toBeInstanceOf(PedidoInvalido);
    await expect(baixarDreInvestidor(c.db, c.vendedor, { escopo: 'pj', ate: ATE, formato: 'pdf' })).rejects.toBeInstanceOf(AcessoNegado);
    const arq = await baixarDreInvestidor(c.db, c.dono, { escopo: 'pj', ate: ATE, formato: 'xlsx' });
    expect(arq.nome).toBe('dre-investidor-pj-2034-03-31.xlsx');
    expect(arq.bytes.length).toBeGreaterThan(1000);
    const linhas = await c.db.select().from(auditoria).where(eq(auditoria.registroId, 'dre-investidor'));
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.acao).toBe('EXPORTAR');
  });
});
