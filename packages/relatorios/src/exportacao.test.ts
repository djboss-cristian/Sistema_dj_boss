import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { eq } from 'drizzle-orm';
import { auditoria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { criarCliente } from '@djboss/crm';
import { criarLancamento } from '@djboss/financeiro';
import { montarCenario } from '../../financeiro/src/teste-apoio';
import { exportar, paraCsv, type Tabela } from './exportacao';

let c: Awaited<ReturnType<typeof montarCenario>>;

beforeAll(async () => {
  c = await montarCenario();
  const pj = { caixaId: c.caixas.pj, formaPagamento: 'pix' as const };
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'receita', descricao: 'Cachê São João (exemplo)', categoriaId: c.cat('Shows'), valorCentavos: 1_234_56, vencimento: '2032-03-03', pago: true, dataPagamento: '2032-03-04', contaId: c.contaPj });
  await criarLancamento(c.db, c.dono, { ...pj, tipo: 'despesa', descricao: 'Pedágio; ida e volta', categoriaId: c.cat('Logística'), valorCentavos: 9_870, vencimento: '2032-03-10' });
  await criarLancamento(c.db, c.dono, { tipo: 'despesa', descricao: 'Mercado PF', categoriaId: c.catPf('Mercado e alimentação'), valorCentavos: 7_000, vencimento: '2032-03-02', caixaId: c.caixas.pf, formaPagamento: 'pix' });
});
afterAll(() => c.fechar());

const filtros = { escopo: 'pj' as const, de: '2032-03-01', ate: '2032-03-31' };
/** Texto do arquivo sem o BOM (o TextDecoder já o remove). */
const texto = (b: Uint8Array) => new TextDecoder().decode(b);

describe('formatos', () => {
  it('CSV abre direto no Excel: BOM, separador ";", vírgula decimal, data brasileira e aspas quando precisa', () => {
    const t: Tabela = {
      titulo: 'Teste',
      colunas: [
        { titulo: 'Data', tipo: 'data' },
        { titulo: 'Descrição', tipo: 'texto' },
        { titulo: 'Valor', tipo: 'reais' },
      ],
      linhas: [['2032-03-04', 'Pedágio; "ida"', -123_456]],
    };
    const bytes = paraCsv(t);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(texto(bytes)).toBe('Data;Descrição;Valor\r\n04/03/2032;"Pedágio; ""ida""";-1234,56\r\n');
  });
});

describe('exportação para o contador', () => {
  it('colunas fixas, só o caixa e o período pedidos, e fica na auditoria', async () => {
    const r = await exportar(c.db, c.dono, { relatorio: 'contador', formato: 'csv', filtros });
    expect(r.nome).toMatch(/^contador-pj-2032-03-01-a-2032-03-31\.csv$/);
    expect(r.tipoMime).toMatch(/text\/csv/);
    const linhas = texto(r.bytes).trim().split('\r\n');
    expect(linhas[0]).toBe('Data;Competência;Descrição;Tipo;Categoria;Valor;Forma de pagamento;Conta ou cartão;Caixa;Status;Comprovante');
    expect(linhas).toHaveLength(3);
    expect(linhas[1]).toBe('04/03/2032;03/2032;Cachê São João (exemplo);Receita;Shows;1234,56;Pix;Conta PJ;Operacional PJ;Pago;Não');
    expect(linhas[2]).toContain('"Pedágio; ida e volta"');
    expect(linhas[2]).toContain('-98,70');

    const reg = await c.db.select().from(auditoria).where(eq(auditoria.tabela, 'exportacao'));
    expect(reg.at(-1)).toMatchObject({ usuarioId: c.dono.usuarioId, acao: 'EXPORTAR', registroId: 'contador' });
    expect(reg.at(-1)!.depois).toMatchObject({ formato: 'csv', linhas: 2, filtros: { escopo: 'pj' } });
  });

  it('XLSX guarda valores e datas como número e data, não texto', async () => {
    const r = await exportar(c.db, c.dono, { relatorio: 'contador', formato: 'xlsx', filtros });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(r.bytes) as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(ws.getRow(1).getCell(6).value).toBe('Valor');
    expect(ws.getRow(2).getCell(6).value).toBe(1234.56);
    expect(ws.getRow(2).getCell(1).value).toBeInstanceOf(Date);
    expect(ws.getRow(3).getCell(6).value).toBe(-98.7);
  });

  it('PDF dos relatórios sai como PDF', async () => {
    for (const relatorio of ['dre', 'mes-a-mes', 'dividas', 'shows'] as const) {
      const r = await exportar(c.db, c.dono, { relatorio, formato: 'pdf', filtros });
      expect(new TextDecoder().decode(r.bytes.slice(0, 5))).toBe('%PDF-');
    }
  });

  it('sem Financeiro e Relatórios não exporta valores', async () => {
    await expect(exportar(c.db, c.vendedor, { relatorio: 'contador', formato: 'csv', filtros })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(exportar(c.db, c.vendedor, { relatorio: 'dre', formato: 'xlsx', filtros })).rejects.toBeInstanceOf(AcessoNegado);
  });
});

describe('carteira do CRM', () => {
  it('o vendedor exporta só a própria carteira, sem código; para o administrador é a base toda e pede o código', async () => {
    await criarCliente(c.db, c.dono, { nome: 'Casa do Dono Exemplo', cidade: 'Curitiba', uf: 'PR' });
    await criarCliente(c.db, c.vendedor, { nome: 'Casa do Vendedor Exemplo', cidade: 'Joinville', uf: 'SC' });
    const r = await exportar(c.db, c.vendedor, { relatorio: 'carteira', formato: 'csv', filtros: {} });
    expect(texto(r.bytes)).toContain('Casa do Vendedor Exemplo');
    expect(texto(r.bytes)).not.toContain('Casa do Dono Exemplo');
    const reg = await c.db.select().from(auditoria).where(eq(auditoria.registroId, 'carteira'));
    expect(reg).toHaveLength(1);
    await expect(exportar(c.db, c.dono, { relatorio: 'carteira', formato: 'csv', filtros: {} })).rejects.toThrow(/código/);
    await expect(exportar(c.db, c.financeiro, { relatorio: 'carteira', formato: 'csv', filtros: {} })).rejects.toBeInstanceOf(AcessoNegado);
  });
});

describe('exportar tudo', () => {
  it('sem o código do autenticador é recusado; com o código, sai tudo (PJ e PF) e fica na auditoria', async () => {
    await expect(exportar(c.db, c.dono, { relatorio: 'tudo-lancamentos', formato: 'csv', filtros: {} })).rejects.toThrow(/código/);
    const r = await exportar(c.db, c.dono, { relatorio: 'tudo-lancamentos', formato: 'csv', filtros: {}, codigoConfirmado: true });
    const texto = new TextDecoder().decode(r.bytes);
    expect(texto).toContain('Mercado PF');
    expect(texto).toContain('Pedágio');
    const reg = await c.db.select().from(auditoria).where(eq(auditoria.registroId, 'tudo-lancamentos'));
    expect(reg).toHaveLength(1);
  });

  it('só o administrador exporta tudo, mesmo com o código', async () => {
    await expect(exportar(c.db, c.financeiro, { relatorio: 'tudo-lancamentos', formato: 'csv', filtros: {}, codigoConfirmado: true })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(exportar(c.db, c.vendedor, { relatorio: 'tudo-crm', formato: 'xlsx', filtros: {}, codigoConfirmado: true })).rejects.toBeInstanceOf(AcessoNegado);
    const crm = await exportar(c.db, c.dono, { relatorio: 'tudo-crm', formato: 'xlsx', filtros: {}, codigoConfirmado: true });
    expect(crm.nome).toMatch(/\.xlsx$/);
  });
});
