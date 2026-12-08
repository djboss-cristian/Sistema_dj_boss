import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { AcessoNegado } from '@djboss/core';
import { criarLancamento, marcarComoPago, salvarConfiguracao } from '@djboss/financeiro';
import { criarEvento } from './eventos';
import { dadosDoRecibo, PedidoInvalido, pdfRecibo, valorPorExtenso } from './recibo';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
let semPagamento: string;
let pago: string;
beforeAll(async () => {
  c = await montarCenario();
  semPagamento = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Sem pagamento', data: '2027-03-06' });
  pago = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show pago (exemplo)', data: '2027-03-13' });
  const receita = async (descricao: string, valorCentavos: number, dataPagamento: string) => {
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'receita',
      descricao,
      categoriaId: c.cat('Shows'),
      valorCentavos,
      vencimento: '2027-03-13',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
      eventoId: pago,
    });
    await marcarComoPago(c.db, c.financeiro, ids[0]!, { dataPagamento });
  };
  await receita('Cachê (exemplo)', 800000, '2027-03-10');
  await receita('Ajuda de custo (exemplo)', 200000, '2027-03-15');
  // Uma receita ainda prevista não conta.
  await criarLancamento(c.db, c.financeiro, {
    tipo: 'receita',
    descricao: 'Previsto (exemplo)',
    categoriaId: c.cat('Shows'),
    valorCentavos: 50000,
    vencimento: '2027-04-13',
    caixaId: c.caixas.pj,
    formaPagamento: 'pix',
    eventoId: pago,
  });
});
afterAll(() => c.fechar());

describe('valor por extenso', () => {
  it('escreve reais e centavos', () => {
    expect(valorPorExtenso(123456)).toBe('mil duzentos e trinta e quatro reais e cinquenta e seis centavos');
    expect(valorPorExtenso(100)).toBe('um real');
    expect(valorPorExtenso(5)).toBe('cinco centavos');
    expect(valorPorExtenso(100000000)).toBe('um milhão de reais');
    expect(valorPorExtenso(1000000)).toBe('dez mil reais');
    expect(valorPorExtenso(250000)).toBe('dois mil e quinhentos reais');
    expect(valorPorExtenso(10000000)).toBe('cem mil reais');
    expect(valorPorExtenso(1)).toBe('um centavo');
  });
});

describe('recibo do cachê', () => {
  it('sem receita paga, recusa', async () => {
    await expect(dadosDoRecibo(c.db, c.financeiro, semPagamento)).rejects.toThrow(new PedidoInvalido('Nenhum valor recebido deste show ainda.'));
  });

  it('soma o recebido e usa a data do último pagamento', async () => {
    const r = await dadosDoRecibo(c.db, c.financeiro, pago);
    expect(r.recebidoCentavos).toBe(1000000);
    expect(r.recebidoEm).toBe('2027-03-15');
    expect(r.contratante).toBe('Contratante Fictício');
    expect(r.show).toEqual({ nome: 'Show pago (exemplo)', data: '2027-03-13', cidade: 'Cidade Exemplo' });
    expect(r.emitente.cnpj).toBeNull();
  });

  it('traz o emitente da Configuração', async () => {
    await salvarConfiguracao(c.db, c.dono, 'nome_documentos', 'Empresa Exemplo Ltda');
    await salvarConfiguracao(c.db, c.dono, 'cnpj', '11.222.333/0001-81');
    await salvarConfiguracao(c.db, c.dono, 'endereco_empresa', 'Rua Exemplo, 1, Cidade Exemplo/SP');
    const r = await dadosDoRecibo(c.db, c.financeiro, pago);
    expect(r.emitente).toEqual({ nome: 'Empresa Exemplo Ltda', cnpj: '11.222.333/0001-81', endereco: 'Rua Exemplo, 1, Cidade Exemplo/SP' });
  });

  it('gera um PDF de 1 página', async () => {
    const r = await dadosDoRecibo(c.db, c.financeiro, pago);
    const bytes = await pdfRecibo(r, '2027-03-16');
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-');
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it('o vendedor não vê', async () => {
    await expect(dadosDoRecibo(c.db, c.vendedor, pago)).rejects.toThrow(AcessoNegado);
  });
});
