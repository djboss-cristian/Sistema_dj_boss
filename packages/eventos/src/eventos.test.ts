import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { cliente, evento, lancamento } from '@djboss/db/schema';
import { mensagemDeErro } from '@djboss/db/teste';
import { AcessoNegado, definirPermissao } from '@djboss/core';
import {
  adicionarDeslocamento,
  adicionarEquipe,
  cancelarEvento,
  criarEvento,
  definirParcelas,
  editarEvento,
  listarEventos,
  obterEvento,
  removerEquipe,
  resumoDeEventos,
} from './eventos';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
  // Vendedores fecham shows; quem cria e edita na agenda precisa de Eventos (editar).
  await definirPermissao(c.db, c.dono, c.vendedor.usuarioId, 'eventos', 'editar');
  c.vendedor = { ...c.vendedor, niveis: { ...c.vendedor.niveis, eventos: 'editar' } };
});
afterAll(() => c.fechar());

const doEvento = (id: string) =>
  c.db.select().from(lancamento).where(eq(lancamento.eventoId, id)).orderBy(lancamento.origemEvento, lancamento.criadoEm);
const ativos = async (id: string) => (await doEvento(id)).filter((l) => l.status !== 'cancelado');

describe('ligação com o financeiro', () => {
  it('show verde gera a receita do cachê e a comissão de 20%, com vencimento na quarta do repasse', async () => {
    const id = await criarEvento(c.db, c.dono, SHOW_VERDE);
    const ls = await ativos(id);
    expect(ls).toHaveLength(2);
    const cache = ls.find((l) => l.origemEvento === 'cache')!;
    const comissao = ls.find((l) => l.origemEvento === 'comissao')!;
    expect(cache).toMatchObject({ tipo: 'receita', valorCentavos: 1000000, competencia: '2027-03-01', vencimento: '2027-03-10', status: 'previsto' });
    expect(comissao).toMatchObject({ tipo: 'despesa', valorCentavos: 200000, competencia: '2027-03-01', vencimento: '2027-03-10', tipoDespesa: 'por_evento' });
    expect(cache.caixaId).toBe(c.caixas.pj);
  });

  it('a receita do cachê leva o contratante (cliente do CRM), também quando ele é escolhido depois', async () => {
    const [cli] = await c.db
      .insert(cliente)
      .values({ nome: 'Casa Exemplo Contratante', carteiraVendedorId: c.dono.usuarioId, cadastradoPor: c.dono.usuarioId })
      .returning();
    const comCliente = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Com cliente', clienteId: cli!.id });
    expect((await ativos(comCliente)).find((l) => l.origemEvento === 'cache')!.clienteId).toBe(cli!.id);
    expect((await ativos(comCliente)).find((l) => l.origemEvento === 'comissao')!.clienteId).toBeNull();
    const depois = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Cliente depois' });
    await editarEvento(c.db, c.dono, depois, { clienteId: cli!.id });
    expect((await ativos(depois)).find((l) => l.origemEvento === 'cache')!.clienteId).toBe(cli!.id);
  });

  it('comissão com centavos ímpares arredonda e a soma fecha com o cachê', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Ímpar', cacheCentavos: 100003 });
    const ls = await ativos(id);
    expect(ls.find((l) => l.origemEvento === 'comissao')!.valorCentavos).toBe(20001);
  });

  it('reserva amarela não gera receita e precisa de prazo', async () => {
    expect(await mensagemDeErro(criarEvento(c.db, c.dono, { ...SHOW_VERDE, status: 'amarelo' }))).toMatch(/prazo/i);
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Reserva', status: 'amarelo', prazoReserva: '2027-02-20' });
    expect(await doEvento(id)).toHaveLength(0);
  });

  it('verde precisa de cachê', async () => {
    expect(await mensagemDeErro(criarEvento(c.db, c.dono, { ...SHOW_VERDE, cacheCentavos: null }))).toMatch(/cachê/i);
  });

  it('amarelo → verde gera; verde → amarelo cancela com motivo; de novo verde gera sem duplicar', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Vai e volta', status: 'amarelo', prazoReserva: '2027-02-20' });
    await editarEvento(c.db, c.dono, id, { status: 'verde' });
    expect(await ativos(id)).toHaveLength(2);
    await editarEvento(c.db, c.dono, id, { status: 'amarelo', prazoReserva: '2027-02-25' });
    expect(await ativos(id)).toHaveLength(0);
    const cancelados = await doEvento(id);
    expect(cancelados.every((l) => l.status === 'cancelado' && l.motivoCancelamento)).toBe(true);
    await editarEvento(c.db, c.dono, id, { status: 'verde' });
    expect(await ativos(id)).toHaveLength(2);
    expect(await doEvento(id)).toHaveLength(4);
  });

  it('mudar cachê ou data atualiza os lançamentos ainda não repassados', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Muda' });
    await editarEvento(c.db, c.dono, id, { cacheCentavos: 1500000, data: '2027-03-13' });
    const ls = await ativos(id);
    expect(ls).toHaveLength(2);
    expect(ls.find((l) => l.origemEvento === 'cache')).toMatchObject({ valorCentavos: 1500000, vencimento: '2027-03-17' });
    expect(ls.find((l) => l.origemEvento === 'comissao')).toMatchObject({ valorCentavos: 300000, vencimento: '2027-03-17' });
  });

  it('corrigir só a data do show move a competência e a quarta do repasse; parcelas mantêm o próprio vencimento', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Troca a data', data: '2027-03-27' });
    expect((await ativos(id)).map((l) => l.vencimento)).toEqual(['2027-03-31', '2027-03-31']);
    await editarEvento(c.db, c.dono, id, { data: '2027-04-03' });
    const ls = await ativos(id);
    expect(ls).toHaveLength(2);
    for (const l of ls) expect(l).toMatchObject({ competencia: '2027-04-01', vencimento: '2027-04-07', status: 'previsto' });

    await definirParcelas(c.db, c.dono, id, [
      { vencimento: '2027-04-10', valorCentavos: 500000 },
      { vencimento: '2027-05-08', valorCentavos: 500000 },
    ]);
    await editarEvento(c.db, c.dono, id, { data: '2028-06-03' });
    const comParcelas = await ativos(id);
    expect(comParcelas).toHaveLength(4);
    for (const l of comParcelas) expect(l.competencia).toBe('2028-06-01');
    expect(comParcelas.filter((l) => l.parcelaNumero === 1).map((l) => l.vencimento)).toEqual(['2027-04-14', '2027-04-14']);
    expect(comParcelas.filter((l) => l.parcelaNumero === 2).map((l) => l.vencimento)).toEqual(['2027-05-12', '2027-05-12']);
  });

  it('cancelar (cinza) exige motivo e cancela cachê e comissão', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Cancela' });
    await expect(cancelarEvento(c.db, c.dono, id, ' ')).rejects.toThrow(/motivo/i);
    await cancelarEvento(c.db, c.dono, id, 'Contratante desistiu');
    const [e] = await c.db.select().from(evento).where(eq(evento.id, id));
    expect(e).toMatchObject({ status: 'cinza', motivoCancelamento: 'Contratante desistiu' });
    expect(await ativos(id)).toHaveLength(0);
  });

  it('comissão editável por show: nasce com 20% e pode ser 10%, atualizando a despesa', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Comissão 10', comissaoBp: 1000 });
    expect((await ativos(id)).find((l) => l.origemEvento === 'comissao')!.valorCentavos).toBe(100000);
    await editarEvento(c.db, c.dono, id, { comissaoBp: 1500 });
    expect((await ativos(id)).find((l) => l.origemEvento === 'comissao')!.valorCentavos).toBe(150000);
    const [e] = await c.db.select().from(evento).where(eq(evento.id, id));
    expect(e!.comissaoBp).toBe(1500);
    const padrao = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Comissão padrão' });
    const [p] = await c.db.select().from(evento).where(eq(evento.id, padrao));
    expect(p!.comissaoBp).toBe(2000);
  });

  it('comissão fora de 0% a 100% é recusada', async () => {
    expect(await mensagemDeErro(criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'X', comissaoBp: 10001 }))).toMatch(/comissão/i);
    expect(await mensagemDeErro(criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'X', comissaoBp: -1 }))).toMatch(/comissão/i);
  });

  it('o banco não deixa apagar evento', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Fica' });
    expect(await mensagemDeErro(c.db.delete(evento).where(eq(evento.id, id)))).toMatch(/não pode ser excluído/);
  });
});

describe('equipe e deslocamentos', () => {
  it('escala usuário do sistema ou nome livre e registra deslocamento', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Com equipe' });
    await adicionarEquipe(c.db, c.dono, id, { usuarioId: c.producao.usuarioId, funcao: 'Roadie' });
    const livre = await adicionarEquipe(c.db, c.dono, id, { nome: 'Filmmaker Exemplo', funcao: 'Filmmaker' });
    await adicionarDeslocamento(c.db, c.dono, id, { tipo: 'van', origem: 'Base', destino: 'Cidade Exemplo', saida: '2027-03-06 15:00', chegada: '2027-03-06 19:00' });
    await expect(
      adicionarDeslocamento(c.db, c.dono, id, { tipo: 'van', origem: 'A', destino: 'B', saida: '2027-03-06 19:00', chegada: '2027-03-06 18:00' }),
    ).rejects.toThrow(/chegada/i);
    let d = await obterEvento(c.db, c.dono, id);
    expect(d.equipe).toHaveLength(2);
    expect(d.deslocamentos).toHaveLength(1);
    await removerEquipe(c.db, c.dono, livre);
    d = await obterEvento(c.db, c.dono, id);
    expect(d.equipe).toHaveLength(1);
  });
});

describe('agenda: dobras e alertas', () => {
  it('dois shows no mesmo dia aparecem como dobra, sem alerta; sobreposição gera alerta', async () => {
    const a = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Dobra A', data: '2027-04-03', inicio: '20:00', fim: '22:00' });
    const b = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Dobra B', data: '2027-04-03', inicio: '23:30', fim: '01:30' });
    let lista = await listarEventos(c.db, c.dono, { de: '2027-04-01', ate: '2027-04-30' });
    expect(lista.filter((e) => e.dobra).map((e) => e.id).sort()).toEqual([a, b].sort());
    expect(lista.every((e) => e.alertas.length === 0)).toBe(true);

    await editarEvento(c.db, c.dono, b, { inicio: '21:00' });
    lista = await listarEventos(c.db, c.dono, { de: '2027-04-01', ate: '2027-04-30' });
    expect(lista.find((e) => e.id === a)!.alertas[0]).toMatchObject({ tipo: 'sobreposicao' });
  });

  it('show cancelado não conta como dobra', async () => {
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Sozinho', data: '2027-04-10' });
    const x = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Cancelado', data: '2027-04-10' });
    await cancelarEvento(c.db, c.dono, x, 'Teste');
    const lista = await listarEventos(c.db, c.dono, { de: '2027-04-10', ate: '2027-04-10' });
    expect(lista.some((e) => e.dobra)).toBe(false);
  });

  it('filtra por status e cidade', async () => {
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Outra cidade', data: '2027-05-01', cidade: 'Vila Exemplo' });
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Reserva maio', data: '2027-05-02', status: 'amarelo', prazoReserva: '2027-04-20' });
    const maio = { de: '2027-05-01', ate: '2027-05-31' };
    expect((await listarEventos(c.db, c.dono, { ...maio, status: 'amarelo' })).map((e) => e.nome)).toEqual(['Reserva maio']);
    expect((await listarEventos(c.db, c.dono, { ...maio, cidade: 'vila' })).map((e) => e.nome)).toEqual(['Outra cidade']);
  });
});

describe('quem vê o quê', () => {
  let doVendedor: string;
  let escalado: string;
  beforeAll(async () => {
    doVendedor = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Do vendedor', data: '2027-06-05', vendedorId: c.vendedor.usuarioId });
    escalado = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Escalado', data: '2027-06-12', vendedorId: c.vendedor2.usuarioId });
    await adicionarEquipe(c.db, c.dono, escalado, { usuarioId: c.producao.usuarioId, funcao: 'Técnico' });
  });
  const junho = { de: '2027-06-01', ate: '2027-06-30' };

  it('administrador e financeiro veem todos, com cachê', async () => {
    for (const a of [c.dono, c.financeiro]) {
      const lista = await listarEventos(c.db, a, junho);
      expect(lista.map((e) => e.nome).sort()).toEqual(['Do vendedor', 'Escalado']);
      expect(lista.every((e) => e.cacheCentavos === 1000000)).toBe(true);
    }
  });

  it('vendedor vê só os que fechou', async () => {
    const lista = await listarEventos(c.db, c.vendedor, junho);
    expect(lista.map((e) => e.nome)).toEqual(['Do vendedor']);
    expect(lista[0]!.cacheCentavos).toBe(1000000);
    await expect(obterEvento(c.db, c.vendedor, escalado)).rejects.toThrow(/não encontrado/i);
  });

  it('produção vê só os shows em que foi escalada e sem cachê', async () => {
    const lista = await listarEventos(c.db, c.producao, junho);
    expect(lista.map((e) => e.nome)).toEqual(['Escalado']);
    expect(lista[0]!.cacheCentavos).toBeNull();
    const d = await obterEvento(c.db, c.producao, escalado);
    expect(d.cacheCentavos).toBeNull();
    expect(d.financeiro).toBeNull();
  });

  it('vendedor não vê o bloco financeiro (comissão, repasse, margem)', async () => {
    const d = await obterEvento(c.db, c.vendedor, doVendedor);
    expect(d.financeiro).toBeNull();
    expect((await obterEvento(c.db, c.dono, doVendedor)).financeiro).not.toBeNull();
  });

  it('sem permissão de eventos, nada', async () => {
    await expect(listarEventos(c.db, c.leitor, junho)).resolves.toBeDefined(); // leitor tem financeiro (ver)
    const semNada = { ...c.producao, niveis: { ...c.producao.niveis, eventos: 'nenhum' as const } };
    await expect(listarEventos(c.db, semNada, junho)).rejects.toThrow(AcessoNegado);
  });

  it('criar e editar exigem Eventos (editar); vendedor só edita os seus', async () => {
    await expect(criarEvento(c.db, c.producao, SHOW_VERDE)).rejects.toThrow(AcessoNegado);
    await expect(editarEvento(c.db, c.producao, escalado, { nome: 'X' })).rejects.toThrow(AcessoNegado);
    await expect(editarEvento(c.db, c.vendedor, escalado, { nome: 'X' })).rejects.toThrow(/não encontrado/i);
    const proprio = await criarEvento(c.db, c.vendedor, { ...SHOW_VERDE, nome: 'Fechado por ele', data: '2027-06-20' });
    const [e] = await c.db.select().from(evento).where(eq(evento.id, proprio));
    expect(e!.vendedorId).toBe(c.vendedor.usuarioId);
  });

  it('só quem tem Financeiro muda a comissão', async () => {
    await expect(editarEvento(c.db, c.vendedor, doVendedor, { comissaoBp: 1000 })).rejects.toThrow(AcessoNegado);
    await expect(criarEvento(c.db, c.vendedor, { ...SHOW_VERDE, nome: 'Com comissão', comissaoBp: 1000 })).rejects.toThrow(AcessoNegado);
  });
});

describe('painel do dia', () => {
  it('mostra os próximos 7 dias e reservas com prazo vencendo ou vencido', async () => {
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Semana que vem', data: '2027-07-05' });
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Longe', data: '2027-08-20' });
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Reserva vencida', data: '2027-09-10', status: 'amarelo', prazoReserva: '2027-06-30' });
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Reserva tranquila', data: '2027-09-11', status: 'amarelo', prazoReserva: '2027-08-30' });
    const r = await resumoDeEventos(c.db, c.dono, '2027-07-01');
    expect(r.proximos.map((e) => e.nome)).toEqual(['Semana que vem']);
    expect(r.reservasVencendo.map((e) => e.nome)).toEqual(['Reserva vencida']);
  });
});
