import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { evento, negociacao, negociacaoHistorico, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { AcessoNegado, carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import { criarCliente } from './clientes';
import { salvarConfiguracao } from '@djboss/financeiro';
import {
  alertasDoCrm,
  anotar,
  criarHold,
  criarNegociacao,
  definirProximaAtividade,
  liberarHold,
  listarFunil,
  moverEtapa,
  negociacoesDoCliente,
  obterNegociacao,
  previsaoPonderada,
} from './funil';
import { tabelaDeCaches } from './caches';
import { painelDoCrm } from './painel';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let bruno: Acesso;
let fin: Acesso;
let prod: Acesso;
let casaAna: string;
let casaBruno: string;

const HOJE = '2027-03-01';
const AGORA = new Date('2027-03-01T15:00:00Z');

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
  bruno = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Bruno Vendas', email: 'bruno@exemplo.test', papel: 'vendedor' }));
  const idFin = await criarUsuario(db, dono, { nome: 'Fin Exemplo', email: 'fin@exemplo.test', papel: 'financeiro' });
  await definirPermissao(db, dono, idFin, 'crm', 'ver');
  fin = await carregarAcesso(db, idFin);
  prod = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Prod Exemplo', email: 'prod@exemplo.test', papel: 'producao' }));
  casaAna = await criarCliente(db, ana, { nome: 'Casa Exemplo da Ana', cidade: 'Curitiba', uf: 'PR' });
  casaBruno = await criarCliente(db, bruno, { nome: 'Casa Exemplo do Bruno', cidade: 'Joinville', uf: 'SC' });
});
afterAll(() => fechar());

describe('negociação no funil', () => {
  it('nasce como lead, no cliente da própria carteira, com a data no histórico', async () => {
    const id = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Formatura em março', origem: 'instagram', valorCentavos: 800000 });
    const n = await obterNegociacao(db, ana, id);
    expect(n.negociacao).toMatchObject({ etapa: 'lead', origem: 'instagram', valorCentavos: 800000 });
    expect(n.historico).toEqual([expect.objectContaining({ tipo: 'etapa', de: null, para: 'lead', usuario: 'Ana Vendas' })]);
    expect(await mensagemDeErro(criarNegociacao(db, ana, { clienteId: casaAna, titulo: ' ' }))).toMatch(/título/i);
  });

  it('vendedor não abre negociação em cliente de outra carteira; produção não vê o funil', async () => {
    await expect(criarNegociacao(db, ana, { clienteId: casaBruno, titulo: 'X' })).rejects.toThrow(AcessoNegado);
    await expect(listarFunil(db, prod, { agora: AGORA })).rejects.toThrow(AcessoNegado);
  });

  it('mudar de etapa guarda de onde veio e quando; "perdido" exige o motivo', async () => {
    const id = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Rodeio de abril' });
    await moverEtapa(db, ana, id, 'qualificado');
    await moverEtapa(db, ana, id, 'proposta');
    expect(await mensagemDeErro(moverEtapa(db, ana, id, 'perdido'))).toMatch(/motivo/i);
    await moverEtapa(db, ana, id, 'perdido', 'Fechou com outro DJ');
    const n = await obterNegociacao(db, ana, id);
    expect(n.negociacao).toMatchObject({ etapa: 'perdido', motivoPerda: 'Fechou com outro DJ' });
    expect(n.historico.filter((h) => h.tipo === 'etapa').map((h) => `${h.de ?? '-'}>${h.para}`)).toEqual([
      '->lead',
      'lead>qualificado',
      'qualificado>proposta',
      'proposta>perdido',
    ]);
    expect(n.historico.at(-1)!.texto).toBe('Fechou com outro DJ');
    // Reabrir tira o motivo de perda da negociação (continua no histórico).
    await moverEtapa(db, ana, id, 'negociacao');
    expect((await obterNegociacao(db, ana, id)).negociacao.motivoPerda).toBeNull();
  });

  it('tempo de resposta: marca só a primeira saída de "lead"', async () => {
    const id = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Corporativo' });
    await moverEtapa(db, ana, id, 'qualificado');
    const primeira = (await obterNegociacao(db, ana, id)).negociacao.primeiraRespostaEm;
    expect(primeira).toBeInstanceOf(Date);
    await moverEtapa(db, ana, id, 'lead');
    await moverEtapa(db, ana, id, 'proposta');
    expect((await obterNegociacao(db, ana, id)).negociacao.primeiraRespostaEm).toEqual(primeira);
  });

  it('funil em colunas: vendedor vê só a carteira dele; administrador vê todas', async () => {
    await criarNegociacao(db, bruno, { clienteId: casaBruno, titulo: 'Expo em Joinville' });
    const daAna = (await listarFunil(db, ana, { agora: AGORA })).flatMap((c) => c.negociacoes);
    expect(daAna.length).toBeGreaterThan(0);
    expect(daAna.every((n) => n.clienteId === casaAna)).toBe(true);
    const doDono = (await listarFunil(db, dono, { agora: AGORA })).flatMap((c) => c.negociacoes);
    expect(doDono.some((n) => n.clienteId === casaBruno)).toBe(true);
    expect((await listarFunil(db, ana, { agora: AGORA })).map((c) => c.etapa)).toEqual(['lead', 'qualificado', 'proposta', 'negociacao', 'fechado', 'perdido']);
    await expect(obterNegociacao(db, ana, doDono.find((n) => n.clienteId === casaBruno)!.id)).rejects.toThrow(AcessoNegado);
  });

  it('a ficha do cliente lista as negociações dele', async () => {
    expect((await negociacoesDoCliente(db, ana, casaAna)).length).toBeGreaterThanOrEqual(3);
    await expect(negociacoesDoCliente(db, ana, casaBruno)).rejects.toThrow(AcessoNegado);
  });
});

describe('holds (opções de data)', () => {
  let neg: string;
  beforeAll(async () => {
    neg = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Hold de teste' });
  });

  it('segura a data até a validade; validade depois da data ou já vencida é recusada', async () => {
    expect(await mensagemDeErro(criarHold(db, ana, neg, { data: '2027-03-10', validade: '2027-03-12' }, HOJE))).toMatch(/validade/i);
    expect(await mensagemDeErro(criarHold(db, ana, neg, { data: '2027-03-10', validade: '2027-02-20' }, HOJE))).toMatch(/validade/i);
    const id = await criarHold(db, ana, neg, { data: '2027-03-20', validade: '2027-03-02' }, HOJE);
    expect((await obterNegociacao(db, ana, neg)).holds).toEqual([expect.objectContaining({ id, data: '2027-03-20', situacao: 'ativo' })]);
  });

  it('hold não é show: não cria nada na agenda', async () => {
    const shows = await db.select().from(evento);
    expect(shows).toHaveLength(0);
  });

  it('Painel do dia: avisa do hold que vence dentro do prazo da Configuração (padrão 2 dias) e do vencido', async () => {
    await criarHold(db, ana, neg, { data: '2027-04-10', validade: '2027-03-20' }, HOJE);
    const a = await alertasDoCrm(db, ana, { hoje: HOJE, agora: AGORA });
    expect(a.holds.map((h) => h.validade)).toEqual(['2027-03-02']);
    const depois = await alertasDoCrm(db, ana, { hoje: '2027-03-05', agora: AGORA });
    expect(depois.holds).toEqual([expect.objectContaining({ validade: '2027-03-02', vencido: true })]);
    expect((await alertasDoCrm(db, bruno, { hoje: HOJE, agora: AGORA })).holds).toHaveLength(0);
  });

  it('liberar exige motivo e tira o aviso', async () => {
    const [h] = (await obterNegociacao(db, ana, neg)).holds.filter((x) => x.validade === '2027-03-02');
    expect(await mensagemDeErro(liberarHold(db, ana, h!.id, ''))).toMatch(/motivo/i);
    await liberarHold(db, ana, h!.id, 'Casa escolheu outra data');
    expect((await alertasDoCrm(db, ana, { hoje: HOJE, agora: AGORA })).holds).toHaveLength(0);
    await expect(liberarHold(db, bruno, h!.id, 'x')).rejects.toThrow(AcessoNegado);
  });
});

describe('lead parado', () => {
  it('negociação aberta sem movimento há 7 dias (padrão) avisa o vendedor; anotar conta como movimento', async () => {
    const agora = new Date();
    const id = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Esquecida' });
    await db.update(negociacao).set({ ultimaAtividadeEm: new Date(agora.getTime() - 9.2 * 86_400_000) }).where(eq(negociacao.id, id));
    const a = await alertasDoCrm(db, ana, { hoje: HOJE, agora });
    expect(a.parados).toEqual([expect.objectContaining({ id, titulo: 'Esquecida', dias: 9 })]);
    const funil = await listarFunil(db, ana, { agora });
    expect(funil.find((c) => c.etapa === 'lead')!.negociacoes.find((n) => n.id === id)!.parado).toBe(true);
    expect(funil.flatMap((c) => c.negociacoes).filter((n) => n.parado).map((n) => n.id)).toEqual([id]);
    await anotar(db, ana, id, 'Liguei, pediu retorno semana que vem');
    expect((await alertasDoCrm(db, ana, { hoje: HOJE, agora: new Date() })).parados.some((p) => p.id === id)).toBe(false);
  });

  it('fechado e perdido não contam como parados', async () => {
    const id = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Perdida antiga' });
    await moverEtapa(db, ana, id, 'perdido', 'Sem verba');
    await db.update(negociacao).set({ ultimaAtividadeEm: new Date(Date.now() - 60 * 86_400_000) }).where(eq(negociacao.id, id));
    expect((await alertasDoCrm(db, ana, { hoje: HOJE })).parados.some((p) => p.id === id)).toBe(false);
  });
});

describe('tabela de cachês', () => {
  beforeAll(async () => {
    const base = { cidade: 'Curitiba', uf: 'PR', status: 'verde' as const, criadoPor: dono.usuarioId };
    await db.insert(evento).values([
      { ...base, nome: 'Show 1', data: '2026-05-01', clienteId: casaAna, cacheCentavos: 900000 },
      { ...base, nome: 'Show 2', data: '2026-09-01', clienteId: casaAna, cacheCentavos: 1100000 },
      { ...base, nome: 'Show 3', data: '2026-10-01', clienteId: casaBruno, cidade: 'Joinville', uf: 'SC', cacheCentavos: 1500000 },
      { ...base, nome: 'Cancelado', data: '2026-11-01', clienteId: casaAna, cacheCentavos: 100, status: 'cinza', motivoCancelamento: 'Teste' },
    ]);
  });

  it('por casa e cidade: último, menor e maior cachê; cancelado não entra', async () => {
    const t = await tabelaDeCaches(db, fin, {});
    expect(t.find((l) => l.casa === 'Casa Exemplo da Ana')).toMatchObject({
      cidade: 'Curitiba',
      shows: 2,
      ultimoCentavos: 1100000,
      ultimaData: '2026-09-01',
      menorCentavos: 900000,
      maiorCentavos: 1100000,
    });
  });

  it('vendedor vê só os cachês da própria carteira; produção não vê', async () => {
    expect((await tabelaDeCaches(db, ana, {})).map((l) => l.casa)).toEqual(['Casa Exemplo da Ana']);
    expect((await tabelaDeCaches(db, fin, { cidade: 'joinville' })).map((l) => l.casa)).toEqual(['Casa Exemplo do Bruno']);
    await expect(tabelaDeCaches(db, prod, {})).rejects.toThrow(AcessoNegado);
  });
});

describe('painel do CRM', () => {
  it('conversão por origem (fechados ÷ decididos) e tempo de resposta, da carteira de quem vê', async () => {
    const p = await painelDoCrm(db, ana);
    const insta = p.origens.find((o) => o.origem === 'instagram')!;
    expect(insta).toMatchObject({ total: 1, abertos: 1, fechados: 0, perdidos: 0, conversaoPct: null });
    const outro = p.origens.find((o) => o.origem === 'outro')!;
    expect(outro.perdidos).toBe(1);
    expect(outro.conversaoPct).toBe(0);
    expect(p.origens.some((o) => o.total > 0 && o.origem === 'formulario')).toBe(false);
    expect(p.respostaMedianaHoras).not.toBeNull();
    expect((await painelDoCrm(db, bruno)).origens.reduce((s, o) => s + o.total, 0)).toBe(1);
  });
});

describe('próxima atividade e previsão ponderada (Bloco C)', () => {
  it('definir grava texto e data, anota no histórico e o cartão mostra semProximoPasso/atividadeAtrasada', async () => {
    const id = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Com próximo passo' });
    await definirProximaAtividade(db, ana, id, { texto: 'Ligar para confirmar', data: '2027-02-27' });
    const n = await obterNegociacao(db, ana, id);
    expect(n.negociacao.proximaAtividade).toBe('Ligar para confirmar');
    expect(n.negociacao.proximaAtividadeEm).toBe('2027-02-27');
    expect(n.historico.some((h) => h.tipo === 'nota' && h.texto === 'Próxima atividade em 2027-02-27: Ligar para confirmar')).toBe(true);
    const cartao = (await listarFunil(db, ana, { agora: AGORA, hoje: HOJE })).flatMap((c) => c.negociacoes).find((x) => x.id === id)!;
    expect(cartao.semProximoPasso).toBe(false);
    expect(cartao.atividadeAtrasada).toBe(true);

    const semPasso = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Sem próximo passo' });
    const cartao2 = (await listarFunil(db, ana, { agora: AGORA, hoje: HOJE })).flatMap((c) => c.negociacoes).find((x) => x.id === semPasso)!;
    expect(cartao2.semProximoPasso).toBe(true);
    expect(cartao2.atividadeAtrasada).toBe(false);

    // Limpar volta a ficar sem próximo passo.
    await definirProximaAtividade(db, ana, id, { texto: null, data: null });
    const cartao3 = (await listarFunil(db, ana, { agora: AGORA, hoje: HOJE })).flatMap((c) => c.negociacoes).find((x) => x.id === id)!;
    expect(cartao3.semProximoPasso).toBe(true);
    expect(cartao3.atividadeAtrasada).toBe(false);
    expect((await obterNegociacao(db, ana, id)).negociacao.proximaAtividade).toBeNull();
  });

  it('vendedor não define atividade em negociação de outra carteira', async () => {
    const id = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Só da Ana' });
    await expect(definirProximaAtividade(db, bruno, id, { texto: 'Invadir', data: '2027-03-05' })).rejects.toThrow(AcessoNegado);
  });

  it('previsão ponderada: valor × chance da etapa (lead 10%, qualificado 25%, proposta 50%, negociação 75%)', async () => {
    // Carteira da Ana, valores em centavos. Os demais testes deste arquivo também criam
    // negociações, então some só as linhas deste teste pela etapa.
    const p1 = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Prev proposta', valorCentavos: 1000000 });
    await moverEtapa(db, ana, p1, 'proposta');
    const p2 = await criarNegociacao(db, ana, { clienteId: casaAna, titulo: 'Prev negociação', valorCentavos: 400000 });
    await moverEtapa(db, ana, p2, 'negociacao');
    const antes = await previsaoPonderada(db, ana, HOJE);
    const porEtapaAntes = new Map(antes.porEtapa.map((e) => [e.etapa, e]));
    expect(porEtapaAntes.get('proposta')?.ponderadoCentavos).toBeGreaterThanOrEqual(500000);
    expect(porEtapaAntes.get('negociacao')?.ponderadoCentavos).toBeGreaterThanOrEqual(300000);
    expect(antes.totalCentavos).toBe(antes.porEtapa.reduce((s, e) => s + e.ponderadoCentavos, 0));

    // Mudando a chance da proposta para 60% (6000 bp): o acréscimo é 10% do valor.
    await salvarConfiguracao(db, dono, 'crm_chance_etapa', { lead: 1000, qualificado: 2500, proposta: 6000, negociacao: 7500 });
    const depois = await previsaoPonderada(db, ana, HOJE);
    const acrescimo = depois.porEtapa.find((e) => e.etapa === 'proposta')!.ponderadoCentavos - porEtapaAntes.get('proposta')!.ponderadoCentavos;
    expect(acrescimo).toBe(100000);
  });

  it('previsão: fechado/perdido e sem valor não entram; vendedor vê só a própria carteira', async () => {
    const p = await previsaoPonderada(db, ana, HOJE);
    // Nenhuma negociação fechada/perdida entra nas etapas.
    expect(p.porEtapa.map((e) => e.etapa)).toEqual(['lead', 'qualificado', 'proposta', 'negociacao']);
    const doBruno = await previsaoPonderada(db, bruno, HOJE);
    expect(doBruno.totalCentavos).toBe(0);
  });
});

describe('o banco protege o funil', () => {
  it('histórico não muda nem some; negociação não é apagada', async () => {
    await expect(db.update(negociacaoHistorico).set({ texto: 'x' })).rejects.toThrow();
    await expect(db.execute(sql`delete from negociacao_historico`)).rejects.toThrow();
    await expect(db.execute(sql`delete from negociacao`)).rejects.toThrow();
  });
});
