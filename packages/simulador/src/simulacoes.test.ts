import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { evento, simulacao, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { AcessoNegado, carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import { eq, sql } from 'drizzle-orm';
import { gerarPdfProposta } from './proposta-pdf';
import {
  desativarRota,
  listarRotas,
  listarSimulacoes,
  obterSimulacao,
  propostaDaSimulacao,
  salvarModelo,
  salvarRota,
  salvarSimulacao,
} from './simulacoes';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let bruno: Acesso;
let fin: Acesso;
let prod: Acesso;
let casaAna: string;
let casaBruno: string;

const entrada = (mais: Record<string, unknown> = {}) => ({
  origem: 'Curitiba/PR',
  destino: 'Londrina/PR',
  distanciaKm: 760,
  transporte: 'carro',
  kmPorLitro: '9,5',
  precoLitroCentavos: 619,
  precoLitroData: '2026-12-01',
  pedagios: [{ nome: 'Praça Exemplo', valorCentavos: 2_790 }],
  pessoas: 3,
  alimentacaoPorPessoaCentavos: 6_000,
  outros: [{ nome: 'Custo interno exemplo', valorCentavos: 45_678 }],
  cacheCentavos: 1_500_000,
  data: '2027-02-20',
  incluso: 'Show de 2 horas\nEquipe técnica própria',
  ...mais,
});

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
  bruno = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Bruno Vendas', email: 'bruno@exemplo.test', papel: 'vendedor' }));
  fin = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Fin Exemplo', email: 'fin@exemplo.test', papel: 'financeiro' }));
  const idProd = await criarUsuario(db, dono, { nome: 'Prod Exemplo', email: 'prod@exemplo.test', papel: 'producao' });
  await definirPermissao(db, dono, idProd, 'crm', 'nenhum');
  prod = await carregarAcesso(db, idProd);
  const [c1] = await db.execute<{ id: string }>(
    sql`insert into cliente (nome, carteira_vendedor_id, cadastrado_por) values ('Casa Exemplo da Ana', ${ana.usuarioId}, ${ana.usuarioId}) returning id`,
  ).then((r) => (Array.isArray(r) ? r : (r as { rows: { id: string }[] }).rows));
  casaAna = c1!.id;
  const [c2] = await db.execute<{ id: string }>(
    sql`insert into cliente (nome, carteira_vendedor_id, cadastrado_por) values ('Casa Exemplo do Bruno', ${bruno.usuarioId}, ${bruno.usuarioId}) returning id`,
  ).then((r) => (Array.isArray(r) ? r : (r as { rows: { id: string }[] }).rows));
  casaBruno = c2!.id;
  // Dois shows já previstos em fevereiro/2027 (um verde, um amarelo) e um cancelado, que não conta.
  await db.insert(evento).values([
    { nome: 'Show A', data: '2027-02-05', cidade: 'Curitiba', status: 'verde', cacheCentavos: 900_000, criadoPor: dono.usuarioId },
    { nome: 'Show B', data: '2027-02-12', cidade: 'Maringá', status: 'amarelo', prazoReserva: '2027-01-20', criadoPor: dono.usuarioId },
    { nome: 'Show C', data: '2027-02-13', cidade: 'Joinville', status: 'cinza', motivoCancelamento: 'Exemplo', criadoPor: dono.usuarioId },
  ]);
});
afterAll(() => fechar());

describe('simulações salvas', () => {
  it('vendedor simula para cliente da própria carteira, mas não vê a análise interna', async () => {
    const id = await salvarSimulacao(db, ana, { titulo: 'Londrina em fevereiro', clienteId: casaAna, entrada: entrada() });
    const s = await obterSimulacao(db, ana, id);
    expect(s.entrada.cacheCentavos).toBe(1_500_000);
    expect(s.clienteNome).toBe('Casa Exemplo da Ana');
    expect(s.analise).toBeNull();
    await expect(salvarSimulacao(db, ana, { titulo: 'X', clienteId: casaBruno, entrada: entrada() })).rejects.toThrow(AcessoNegado);
  });

  it('Financeiro vê a análise com o rateio pelos shows previstos do mês (verdes e amarelos, mais este)', async () => {
    const id = await salvarSimulacao(db, fin, { titulo: 'Simulação do financeiro', entrada: entrada() });
    const s = await obterSimulacao(db, fin, id);
    expect(s.analise).not.toBeNull();
    expect(s.analise!.showsConsiderados).toBe(3);
    // 760 km ÷ 9,5 × 6,19 = 495,20; pedágio 27,90; alimentação 3 × 60 = 180; outros 456,78
    expect(s.analise!.custosCentavos).toBe(49_520 + 2_790 + 18_000 + 45_678);
    expect(s.analise!.comissaoCentavos).toBe(300_000);
  });

  it('cada vendedor vê só as suas simulações; produção não usa o simulador', async () => {
    await salvarSimulacao(db, bruno, { titulo: 'Simulação do Bruno', clienteId: casaBruno, entrada: entrada() });
    const daAna = (await listarSimulacoes(db, ana)).map((s) => s.titulo);
    expect(daAna).toContain('Londrina em fevereiro');
    expect(daAna).not.toContain('Simulação do Bruno');
    expect(daAna).not.toContain('Simulação do financeiro');
    expect((await listarSimulacoes(db, dono)).length).toBe(3);
    await expect(listarSimulacoes(db, prod)).rejects.toThrow(AcessoNegado);
    const [doBruno] = await db.select().from(simulacao).where(eq(simulacao.titulo, 'Simulação do Bruno'));
    await expect(obterSimulacao(db, ana, doBruno!.id)).rejects.toThrow(AcessoNegado);
  });

  it('erros de entrada aparecem em linguagem simples', async () => {
    expect(await mensagemDeErro(salvarSimulacao(db, ana, { titulo: 'X', entrada: entrada({ precoLitroCentavos: null }) }))).toMatch(/preço do litro/i);
    expect(await mensagemDeErro(salvarSimulacao(db, ana, { titulo: ' ', entrada: entrada() }))).toMatch(/nome/i);
  });

  it('simulação não pode ser apagada', async () => {
    expect(await mensagemDeErro(db.delete(simulacao))).toMatch(/não pode ser excluído/i);
  });
});

describe('rotas e modelos reutilizáveis', () => {
  it('rota salva com pedágios volta na lista e sai dela sem ser apagada', async () => {
    const id = await salvarRota(db, ana, {
      nome: 'Curitiba–Londrina',
      origem: 'Curitiba/PR',
      destino: 'Londrina/PR',
      distanciaKm: 760,
      pedagios: [{ nome: 'Praça Exemplo', valorCentavos: 2_790 }],
    });
    expect((await listarRotas(db, bruno)).map((r) => r.nome)).toContain('Curitiba–Londrina');
    await desativarRota(db, ana, id);
    expect((await listarRotas(db, ana)).map((r) => r.id)).not.toContain(id);
  });

  it('modelo da aba Outros precisa de pelo menos um custo', async () => {
    expect(await mensagemDeErro(salvarModelo(db, ana, { nome: 'Vazio', itens: [] }))).toMatch(/pelo menos um custo/i);
    expect(await salvarModelo(db, ana, { nome: 'Show em clube', itens: [{ nome: 'Seguro', valorCentavos: 10_000 }] })).toBeTruthy();
  });
});

/** Texto de um PDF do pdf-lib: abre os fluxos compactados e decodifica as strings em hexadecimal. */
function textoDoPdf(bytes: Uint8Array): string {
  const bruto = Buffer.from(bytes).toString('latin1');
  const partes: string[] = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (let m = re.exec(bruto); m; m = re.exec(bruto)) {
    try {
      partes.push(inflateSync(Buffer.from(m[1]!, 'latin1')).toString('latin1'));
    } catch {
      partes.push(m[1]!);
    }
  }
  const tudo = partes.join('\n');
  const hex = [...tudo.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((h) => Buffer.from(h[1]!, 'hex').toString('latin1'));
  return `${hex.join('\n')}\n${bruto}`;
}

describe('proposta externa', () => {
  it('no dado e no PDF: cachê e o que está incluído, sem custo, margem, comissão, rateio ou marcador', async () => {
    const [s] = await db.select().from(simulacao).where(eq(simulacao.titulo, 'Londrina em fevereiro'));
    const p = await propostaDaSimulacao(db, ana, s!.id);
    expect(p).toMatchObject({ cacheCentavos: 1_500_000, contratante: 'Casa Exemplo da Ana', cidade: 'Londrina/PR' });
    const texto = textoDoPdf(await gerarPdfProposta(p, '2026-12-03'));
    expect(texto).toContain('R$');
    expect(texto).toContain('15.000,00');
    expect(texto).toContain('Show de 2 horas');
    for (const proibido of ['Margem', 'Comiss', 'Rateio', 'Vale a pena', 'Custo', 'Combust', 'Ped', '456,78', '3.000,00', '27,90', '495,20']) {
      expect(texto).not.toContain(proibido);
    }
  });
});
