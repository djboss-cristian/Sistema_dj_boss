import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { AcessoNegado, carregarAcesso, criarUsuario } from '@djboss/core';
import { anexo, cupom, juncao, lancamento, pessoa } from '@djboss/db/schema';
import {
  aReembolsar,
  avisoDeCupomLido,
  caminhoDoCupom,
  candidatosParaCupom,
  confirmarCupom,
  contarParaConfirmar,
  criarAdiantamento,
  criarCartao,
  criarLancamento,
  desfazerJuncao,
  descartarCupom,
  ErroLeitorCupom,
  listarParaConfirmar,
  obterLancamento,
  lancarGastoDoAdiantamento,
  registrarCupom,
  saldosPorCaixa,
  salvarConfiguracao,
  situacaoDoAdiantamento,
  sugestaoDoCupom,
  usoDoMes,
  type LeituraCupom,
  type LeitorCupom,
} from './index';
import { montarCenario } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(async () => {
  await c.fechar();
});

const HOJE = '2026-12-10';
const foto = { bytes: new Uint8Array([1, 2, 3]), tipoMime: 'image/jpeg' };
let n = 0;
const envio = (extra: Record<string, unknown> = {}) => {
  n++;
  return { caminho: `cupons/${n}.jpg`, hashOriginal: `hash-${n}`, chaveOffline: `off-${n}`, foto, hoje: HOJE, ...extra };
};
const leitura = (extra: Partial<LeituraCupom> = {}): LeituraCupom => ({
  valorTotalCentavos: 5000,
  data: '2026-12-09',
  estabelecimento: 'Posto Exemplo',
  formaPagamento: 'pix',
  finalCartao: null,
  itens: [],
  ...extra,
});
const leitorFalso = (l: LeituraCupom = leitura()) => vi.fn<LeitorCupom>(async () => ({ leitura: l, tokens: 900 }));
const situacao = async (id: string) => (await c.db.select().from(cupom).where(eq(cupom.id, id)))[0]!;

describe('cupons', () => {
  it('configuração: modelo, limite e categorias financeiras têm padrão', async () => {
    const { lerConfiguracao } = await import('./index');
    expect(await lerConfiguracao(c.db, 'cupom_modelo')).toBe('claude-haiku-5-5');
    expect(await lerConfiguracao(c.db, 'cupom_limite_mensal')).toBe(300);
    expect(await lerConfiguracao(c.db, 'dre_categorias_financeiras')).toEqual([{ nome: 'Juros' }, { nome: 'Tarifas bancárias' }, { nome: 'IOF' }]);
  });

  it('lê o cupom e deixa para confirmar', async () => {
    const leitor = leitorFalso();
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
    expect(r).toMatchObject({ repetido: false, lido: true, aviso: null });
    const l = await situacao(r.cupomId);
    expect(l.situacao).toBe('para_confirmar');
    expect(l.tokensUsados).toBeGreaterThan(0);
    expect(l.modelo).toBe('claude-haiku-5-5');
    expect(l.lidoEm).not.toBeNull();
  });

  it('foto repetida não é lida de novo', async () => {
    const leitor = leitorFalso();
    const d = envio();
    const a = await registrarCupom(c.db, c.dono, { ...d, leitor });
    const b = await registrarCupom(c.db, c.dono, { ...d, caminho: 'cupons/outro.jpg', chaveOffline: 'off-outra', leitor });
    expect(leitor).toHaveBeenCalledTimes(1);
    expect(b).toMatchObject({ repetido: true, cupomId: a.cupomId });
    // Mesma chave offline com outro hash também é repetida.
    const d2 = envio();
    const e = await registrarCupom(c.db, c.dono, { ...d2, leitor });
    const f = await registrarCupom(c.db, c.dono, { ...envio(), chaveOffline: d2.chaveOffline, leitor });
    expect(f).toMatchObject({ repetido: true, cupomId: e.cupomId });
    expect(leitor).toHaveBeenCalledTimes(2);
  });

  it('produção envia, mas não vê a lista', async () => {
    const id = await criarUsuario(c.db, c.dono, { nome: 'Prod Exemplo', email: 'prod@exemplo.test', papel: 'producao' });
    const prod = await carregarAcesso(c.db, id);
    const r = await registrarCupom(c.db, prod, { ...envio(), leitor: leitorFalso() });
    expect(r.repetido).toBe(false);
    await expect(listarParaConfirmar(c.db, prod)).rejects.toThrow(AcessoNegado);
    await expect(registrarCupom(c.db, c.leitor, { ...envio(), leitor: leitorFalso() })).rejects.toThrow(AcessoNegado);
    await expect(registrarCupom(c.db, c.vendedor, { ...envio(), leitor: leitorFalso() })).rejects.toThrow(AcessoNegado);
  });

  it('sem leitor grava sem leitura e avisa', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: null });
    expect(r).toMatchObject({ lido: false, aviso: 'Leitura automática desligada: preencha à mão.' });
    expect((await situacao(r.cupomId)).lidoEm).toBeNull();
  });

  it('valor ilegível', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ valorTotalCentavos: null })) });
    expect((await situacao(r.cupomId)).erroLeitura).toBe('Não consegui ler o valor. Preencha à mão.');
    expect((await situacao(r.cupomId)).situacao).toBe('para_confirmar');
  });

  it('falha do leitor não troca de modelo', async () => {
    const leitor = vi.fn<LeitorCupom>(async () => {
      throw new Error('fora do ar');
    });
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
    expect(leitor).toHaveBeenCalledTimes(1);
    expect(leitor.mock.calls[0]![1]).toBe('claude-haiku-5-5');
    expect((await situacao(r.cupomId)).erroLeitura).toBe('Não foi possível ler a foto: preencha à mão.');
  });

  it('resposta fora do esquema (ErroLeitorCupom) conta como leitura cobrada', async () => {
    const leitor = vi.fn<LeitorCupom>(async () => {
      throw new ErroLeitorCupom('fora do esquema', 777);
    });
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
    const s = await situacao(r.cupomId);
    expect(r.lido).toBe(true);
    expect(s.erroLeitura).toBe('Não foi possível ler a foto: preencha à mão.');
    const [linha] = await c.db.select().from(cupom).where(eq(cupom.id, r.cupomId));
    expect(linha!.tokensUsados).toBe(777);
    expect(linha!.lidoEm).not.toBeNull();
    expect(linha!.modelo).toBe('claude-haiku-5-5');
  });

  it('saída inválida da IA vira erro de leitura', async () => {
    const leitor = leitorFalso(leitura({ finalCartao: '12' }));
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
    expect((await situacao(r.cupomId)).erroLeitura).toBe('Não foi possível ler a foto: preencha à mão.');
  });

  it('limite do mês', async () => {
    const antes = (await usoDoMes(c.db, c.dono, HOJE)).leituras;
    await salvarConfiguracao(c.db, c.dono, 'cupom_limite_mensal', antes + 1);
    try {
      const leitor = leitorFalso();
      await registrarCupom(c.db, c.dono, { ...envio(), leitor });
      const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
      expect(leitor).toHaveBeenCalledTimes(1);
      expect(r).toMatchObject({ lido: false, aviso: 'Limite de leituras do mês atingido: preencha à mão.' });
      const uso = await usoDoMes(c.db, c.dono, HOJE);
      expect(uso).toMatchObject({ leituras: antes + 1, limite: antes + 1 });
      expect(uso.tokens).toBeGreaterThan(0);
    } finally {
      await salvarConfiguracao(c.db, c.dono, 'cupom_limite_mensal', 300);
    }
  });

  it('saída inválida da IA conta no limite; erro sem resposta não conta', async () => {
    const antes = await usoDoMes(c.db, c.dono, HOJE);
    await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ finalCartao: '12' })) });
    const meio = await usoDoMes(c.db, c.dono, HOJE);
    expect(meio.leituras).toBe(antes.leituras + 1);
    expect(meio.tokens).toBe(antes.tokens + 900);
    const falha = vi.fn<LeitorCupom>(async () => {
      throw new Error('fora do ar');
    });
    await registrarCupom(c.db, c.dono, { ...envio(), leitor: falha });
    expect((await usoDoMes(c.db, c.dono, HOJE)).leituras).toBe(meio.leituras);
  });

  it('sugestão separa itens por categoria e acha o cartão', async () => {
    const l = leitura({
      valorTotalCentavos: 21500,
      formaPagamento: 'cartao_credito',
      finalCartao: '1111',
      itens: [
        { descricao: 'GASOLINA COMUM', valorCentavos: 20000 },
        { descricao: 'SALGADO', valorCentavos: 1500 },
      ],
    });
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(l) });
    const s = await sugestaoDoCupom(c.db, c.dono, r.cupomId);
    expect(s.cartaoId).toBe(c.cartaoPj);
    expect(s.caixaId).toBe(c.caixas.pj);
    expect(s.contaId).toBeNull();
    expect(s.grupos).toHaveLength(2);
    const [g1, g2] = s.grupos;
    expect(g1!.categoriaId).toBe(c.cat('Logística'));
    expect(g1!.valorCentavos).toBe(20000);
    expect(g2!.categoriaId).not.toBe(g1!.categoriaId);
    expect(s.grupos.reduce((t, g) => t + g.valorCentavos, 0)).toBe(21500);
  });

  it('regra de categoria vale na sugestão do cupom: por item e pelo estabelecimento quando não há itens', async () => {
    const { criarRegra } = await import('./index');
    await criarRegra(c.db, c.dono, { escopo: 'pj', texto: 'lava jato brilho', categoriaId: c.cat('Administrativo') });
    await criarRegra(c.db, c.dono, { escopo: 'pj', texto: 'salgado', categoriaId: c.cat('Administrativo') });
    const semItens = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ estabelecimento: 'LAVA JATO BRILHO LTDA' })) });
    const s = await sugestaoDoCupom(c.db, c.dono, semItens.cupomId);
    expect(s.grupos[0]!.categoriaId).toBe(c.cat('Administrativo'));
    const comItens = await registrarCupom(c.db, c.dono, {
      ...envio(),
      leitor: leitorFalso(leitura({ valorTotalCentavos: 1500, itens: [{ descricao: 'Salgado Açaí', valorCentavos: 1500 }] })),
    });
    const si = await sugestaoDoCupom(c.db, c.dono, comItens.cupomId);
    expect(si.grupos[0]!.categoriaId).toBe(c.cat('Administrativo'));
  });

  it('pix vira a conta do caixa PJ; sem itens é um grupo só; soma que não fecha vira Outros itens', async () => {
    const pix = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    const s = await sugestaoDoCupom(c.db, c.dono, pix.cupomId);
    expect(s.contaId).toBe(c.contaPj);
    expect(s.grupos).toEqual([{ categoriaId: null, descricao: 'Posto Exemplo', valorCentavos: 5000 }]);

    const parcial = await registrarCupom(c.db, c.dono, {
      ...envio(),
      leitor: leitorFalso(leitura({ valorTotalCentavos: 10000, itens: [{ descricao: 'GASOLINA COMUM', valorCentavos: 7000 }] })),
    });
    const sp = await sugestaoDoCupom(c.db, c.dono, parcial.cupomId);
    expect(sp.grupos).toHaveLength(2);
    expect(sp.grupos[1]).toEqual({ categoriaId: null, descricao: 'Outros itens', valorCentavos: 3000 });
  });

  it('cupom sem leitura: sugestão vazia, sem grupos', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: null });
    const s = await sugestaoDoCupom(c.db, c.dono, r.cupomId);
    expect(s).toMatchObject({ valorTotalCentavos: null, data: null, grupos: [], cartaoId: null, eventoSugeridoId: null });
  });

  it('listarParaConfirmar traz só os para confirmar, com o nome de quem enviou', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    const lista = await listarParaConfirmar(c.db, c.financeiro);
    const achado = lista.find((x) => x.cupomId === r.cupomId)!;
    expect(achado.enviadoPorNome).toBe('Dono Exemplo');
    await descartarCupom(c.db, c.financeiro, r.cupomId);
    expect((await listarParaConfirmar(c.db, c.financeiro)).some((x) => x.cupomId === r.cupomId)).toBe(false);
  });

  it('aviso de cupom lido: título com o valor, corpo com o estabelecimento e link para confirmar', async () => {
    const id = await criarUsuario(c.db, c.dono, { nome: 'Prod Aviso', email: 'prod-aviso@exemplo.test', papel: 'producao' });
    const prod = await carregarAcesso(c.db, id);
    const r = await registrarCupom(c.db, prod, { ...envio(), leitor: leitorFalso(leitura({ valorTotalCentavos: 28740 })) });
    expect(await avisoDeCupomLido(c.db, prod, r.cupomId)).toEqual({
      chave: `cupom:${r.cupomId}`,
      titulo: 'Cupom de R$ 287,40 lido. Confirmar?',
      corpo: 'Posto Exemplo',
      url: `/financeiro/cupons/${r.cupomId}`,
    });
    // Cupom de outra pessoa: produção não monta o aviso; vendedor nunca.
    const outro = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    await expect(avisoDeCupomLido(c.db, prod, outro.cupomId)).rejects.toThrow(AcessoNegado);
    await expect(avisoDeCupomLido(c.db, c.vendedor, r.cupomId)).rejects.toThrow(AcessoNegado);
    // Sem leitura ou sem valor: sem aviso.
    const semLeitura = await registrarCupom(c.db, c.dono, { ...envio(), leitor: null });
    expect(await avisoDeCupomLido(c.db, c.dono, semLeitura.cupomId)).toBeNull();
    const semValor = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ valorTotalCentavos: null })) });
    expect(await avisoDeCupomLido(c.db, c.dono, semValor.cupomId)).toBeNull();
  });

  it('contagem para a aba e caminho da foto respeitam o acesso', async () => {
    const antes = await contarParaConfirmar(c.db, c.financeiro);
    const d = envio();
    const r = await registrarCupom(c.db, c.dono, { ...d, leitor: null });
    expect(await contarParaConfirmar(c.db, c.financeiro)).toBe(antes + 1);
    await expect(contarParaConfirmar(c.db, c.leitor)).rejects.toThrow(AcessoNegado);
    expect(await caminhoDoCupom(c.db, c.leitor, r.cupomId)).toBe(d.caminho);
    await expect(caminhoDoCupom(c.db, c.vendedor, r.cupomId)).rejects.toThrow(AcessoNegado);
    expect(await sugestaoDoCupom(c.db, c.dono, r.cupomId)).toMatchObject({ naoJuntar: false, situacao: 'para_confirmar' });
    await descartarCupom(c.db, c.dono, r.cupomId);
    expect(await contarParaConfirmar(c.db, c.financeiro)).toBe(antes);
  });

  it('descartar libera o hash', async () => {
    const leitor = leitorFalso();
    const d = envio();
    const a = await registrarCupom(c.db, c.dono, { ...d, leitor });
    const { caminho } = await descartarCupom(c.db, c.dono, a.cupomId);
    expect(caminho).toBe(d.caminho);
    expect((await situacao(a.cupomId)).situacao).toBe('descartado');
    const b = await registrarCupom(c.db, c.dono, { ...d, caminho: 'cupons/novo.jpg', leitor });
    expect(b.repetido).toBe(false);
    expect(b.cupomId).not.toBe(a.cupomId);
    expect(leitor).toHaveBeenCalledTimes(2);
    await expect(descartarCupom(c.db, c.dono, a.cupomId)).rejects.toThrow();
  });

  it('sugere o show do dia (a até 2 dias) só quando há exatamente um', async () => {
    const { evento } = await import('@djboss/db/schema');
    await c.db
      .insert(evento)
      .values({ nome: 'Show Exemplo', data: '2027-03-11', cidade: 'Cidade Exemplo', status: 'cinza', motivoCancelamento: 'x', criadoPor: c.dono.usuarioId })
      .returning();
    const [e2] = await c.db
      .insert(evento)
      .values({ nome: 'Show Exemplo 2', data: '2027-03-12', cidade: 'Cidade Exemplo', status: 'amarelo', prazoReserva: '2027-03-01', criadoPor: c.dono.usuarioId })
      .returning();
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ data: '2027-03-10' })) });
    // O cancelado (cinza) não conta: só o de 12/03 está a até 2 dias.
    expect((await sugestaoDoCupom(c.db, c.dono, r.cupomId)).eventoSugeridoId).toBe(e2!.id);
    const r2 = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ data: '2027-03-20' })) });
    expect((await sugestaoDoCupom(c.db, c.dono, r2.cupomId)).eventoSugeridoId).toBeNull();
  });
});

describe('confirmar cupom', () => {
  const lancamentosDoCupom = (cupomId: string) =>
    c.db
      .select()
      .from(lancamento)
      .where(and(eq(lancamento.cupomId, cupomId), isNull(lancamento.apagadoEm)))
      .orderBy(lancamento.criadoEm, lancamento.id);
  const confirmacao = (extra: Record<string, unknown> = {}) => ({
    data: '2026-12-09',
    descricao: 'Posto Exemplo',
    caixaId: c.caixas.pj,
    formaPagamento: 'pix' as const,
    contaId: c.contaPj as string | null,
    cartaoId: null as string | null,
    eventoId: null,
    centroCustoId: null,
    pagoPorPessoaId: null as string | null,
    grupos: [
      { categoriaId: c.cat('Logística'), valorCentavos: 3000 },
      { categoriaId: c.cat('Administrativo'), valorCentavos: 2000 },
    ],
    juntarCom: null as string[] | null,
    ...extra,
  });

  /** Cartão novo (só deste cenário), uma compra de 21500 já vinda da fatura e um cupom do mesmo valor. */
  async function compraDaFaturaECupom(final: string) {
    const cartaoId = await criarCartao(c.db, c.dono, {
      caixaId: c.caixas.pj,
      apelido: `Cartão exemplo ${final}`,
      bandeira: 'Exemplo',
      ultimosDigitos: final,
      diaFechamento: 3,
      diaVencimento: 10,
    });
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'POSTO EXEMPLO',
      categoriaId: c.cat('Administrativo'),
      valorCentavos: 21500,
      vencimento: '2027-05-10',
      dataCompra: '2027-05-10',
      caixaId: c.caixas.pj,
      cartaoId,
      formaPagamento: 'cartao_credito',
    });
    const r = await registrarCupom(c.db, c.dono, {
      ...envio(),
      leitor: leitorFalso(leitura({ valorTotalCentavos: 21500, data: '2027-05-10', formaPagamento: 'cartao_credito', finalCartao: final })),
    });
    const cand = await candidatosParaCupom(c.db, { valorCentavos: 21500, data: '2027-05-10', cartaoId, contaId: null, ignorarCupomId: r.cupomId });
    expect(cand.exatos).toHaveLength(1);
    return { cartaoId, existenteId: ids[0]!, cupomId: r.cupomId, juntarCom: cand.exatos[0]!.lancamentoIds };
  }
  const daCompra = (cartaoId: string, juntarCom: string[]) =>
    confirmacao({
      data: '2027-05-10',
      formaPagamento: 'cartao_credito',
      contaId: null,
      cartaoId,
      grupos: [
        { categoriaId: c.cat('Logística'), valorCentavos: 20000 },
        { categoriaId: c.cat('Administrativo'), valorCentavos: 1500 },
      ],
      juntarCom,
    });
  const ativosDoCartao = (cartaoId: string) =>
    c.db
      .select()
      .from(lancamento)
      .where(and(eq(lancamento.cartaoId, cartaoId), isNull(lancamento.apagadoEm), sql`${lancamento.status} <> 'cancelado'`));

  it('confirma separado em 2 categorias', async () => {
    const d = envio();
    const r = await registrarCupom(c.db, c.dono, { ...d, leitor: leitorFalso() });
    await expect(confirmarCupom(c.db, c.leitor, r.cupomId, confirmacao())).rejects.toThrow(AcessoNegado);
    const res = await confirmarCupom(c.db, c.financeiro, r.cupomId, confirmacao());
    expect(res.juncaoId).toBeNull();
    expect(res.lancamentoIds).toHaveLength(2);

    // Mesma transação, mesmo criadoEm: a ordem vem do resultado.
    const todos = await lancamentosDoCupom(r.cupomId);
    expect(todos.map((l) => l.id).sort()).toEqual([...res.lancamentoIds].sort());
    const ls = res.lancamentoIds.map((id) => todos.find((l) => l.id === id)!);
    expect(ls.reduce((t, l) => t + l.valorCentavos!, 0)).toBe(5000);
    expect(ls[0]).toMatchObject({
      descricao: 'Posto Exemplo · Logística',
      categoriaId: c.cat('Logística'),
      status: 'pago',
      dataPagamento: '2026-12-09',
      vencimento: '2026-12-09',
      contaId: c.contaPj,
      tipo: 'despesa',
    });
    expect(ls[1]).toMatchObject({ descricao: 'Posto Exemplo · Administrativo', status: 'pago' });

    const anexos = await c.db.select().from(anexo).where(eq(anexo.caminho, d.caminho));
    expect(anexos).toHaveLength(1);
    expect(anexos[0]!.lancamentoId).toBe(res.lancamentoIds[0]);
    // O primeiro já tem a foto nos anexos; o segundo mostra a foto pelo cupom.
    expect((await obterLancamento(c.db, c.financeiro, res.lancamentoIds[0]!)).cupomCaminho).toBeNull();
    expect((await obterLancamento(c.db, c.financeiro, res.lancamentoIds[1]!)).cupomCaminho).toBe(d.caminho);

    const s = await situacao(r.cupomId);
    expect(s).toMatchObject({ situacao: 'confirmado', confirmadoPor: c.financeiro.usuarioId });
    expect(s.confirmadoEm).not.toBeNull();
    await expect(confirmarCupom(c.db, c.financeiro, r.cupomId, confirmacao())).rejects.toThrow('Este cupom não está para confirmar.');
  });

  it('um grupo só leva só a descrição; pago por outra pessoa fica previsto', async () => {
    const [p] = await c.db.insert(pessoa).values({ nomeCompleto: 'Pessoa Exemplo Cupom', criadoPor: c.dono.usuarioId }).returning();
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    const res = await confirmarCupom(
      c.db,
      c.financeiro,
      r.cupomId,
      confirmacao({ formaPagamento: 'dinheiro', pagoPorPessoaId: p!.id, grupos: [{ categoriaId: c.cat('Logística'), valorCentavos: 5000 }] }),
    );
    const [l] = await lancamentosDoCupom(r.cupomId);
    expect(res.lancamentoIds).toEqual([l!.id]);
    expect(l).toMatchObject({ descricao: 'Posto Exemplo', status: 'previsto', dataPagamento: null, contaId: null, pagoPorPessoaId: p!.id });
  });

  it('cartão: compra lançada na fatura', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    await confirmarCupom(
      c.db,
      c.financeiro,
      r.cupomId,
      confirmacao({ formaPagamento: 'cartao_credito', contaId: null, cartaoId: c.cartaoPj, data: '2026-12-15' }),
    );
    const ls = await lancamentosDoCupom(r.cupomId);
    expect(ls).toHaveLength(2);
    for (const l of ls) expect(l).toMatchObject({ cartaoId: c.cartaoPj, dataCompra: '2026-12-15', status: 'previsto' });
    expect(ls[0]!.faturaId).not.toBeNull();
  });

  it('junta com lançamento da fatura e divide', async () => {
    const x = await compraDaFaturaECupom('2222');
    const [antes] = await c.db.select().from(lancamento).where(eq(lancamento.id, x.existenteId));
    const res = await confirmarCupom(c.db, c.financeiro, x.cupomId, daCompra(x.cartaoId, x.juntarCom));
    expect(res.juncaoId).not.toBeNull();
    expect(res.lancamentoIds[0]).toBe(x.existenteId);
    expect(res.lancamentoIds).toHaveLength(2);

    const ativos = await ativosDoCartao(x.cartaoId);
    expect(ativos).toHaveLength(2);
    expect(ativos.reduce((t, l) => t + l.valorCentavos!, 0)).toBe(21500);

    const [existente] = await c.db.select().from(lancamento).where(eq(lancamento.id, x.existenteId));
    expect(existente).toMatchObject({ valorCentavos: 20000, categoriaId: c.cat('Logística'), cupomId: x.cupomId });
    const novo = ativos.find((l) => l.id !== x.existenteId)!;
    expect(novo).toMatchObject({
      valorCentavos: 1500,
      categoriaId: c.cat('Administrativo'),
      cupomId: x.cupomId,
      cartaoId: x.cartaoId,
      faturaId: antes!.faturaId,
      status: antes!.status,
      dataCompra: antes!.dataCompra,
      vencimento: antes!.vencimento,
      competencia: antes!.competencia,
      contaId: antes!.contaId,
    });

    // Juntado: o lançamento que já existia não ganha anexo (R8), mas o detalhe mostra a foto do cupom.
    const caminho = (await situacao(x.cupomId)).caminho;
    const det = await obterLancamento(c.db, c.leitor, x.existenteId);
    expect(det.anexos.some((a) => a.caminho === caminho)).toBe(false);
    expect(det.cupomCaminho).toBe(caminho);

    const [j] = await c.db.select().from(juncao).where(eq(juncao.id, res.juncaoId!));
    expect(j).toMatchObject({ tipo: 'cupom', cupomId: x.cupomId, lancamentoIds: [x.existenteId], criadosIds: [novo.id], automatica: false, criadoPor: c.financeiro.usuarioId });
    expect((await situacao(x.cupomId)).situacao).toBe('confirmado');
  });

  it('soma que não fecha dá erro', async () => {
    const x = await compraDaFaturaECupom('3333');
    const c2 = daCompra(x.cartaoId, x.juntarCom);
    c2.grupos[1]!.valorCentavos = 1000;
    await expect(confirmarCupom(c.db, c.financeiro, x.cupomId, c2)).rejects.toThrow('A soma das categorias tem que fechar com o valor do lançamento.');
    const ativos = await ativosDoCartao(x.cartaoId);
    expect(ativos).toHaveLength(1);
    expect(ativos[0]!.valorCentavos).toBe(21500);
    expect((await situacao(x.cupomId)).situacao).toBe('para_confirmar');
  });

  it('desfazer a junção do cupom devolve para confirmar', async () => {
    const x = await compraDaFaturaECupom('4444');
    const res = await confirmarCupom(c.db, c.financeiro, x.cupomId, daCompra(x.cartaoId, x.juntarCom));
    const caminho = (await situacao(x.cupomId)).caminho;
    await desfazerJuncao(c.db, c.financeiro, res.juncaoId!);

    expect(await situacao(x.cupomId)).toMatchObject({ situacao: 'para_confirmar', naoJuntar: true });
    expect((await sugestaoDoCupom(c.db, c.financeiro, x.cupomId)).naoJuntar).toBe(true);
    const [original] = await c.db.select().from(lancamento).where(eq(lancamento.id, x.existenteId));
    expect(original).toMatchObject({ valorCentavos: 21500, categoriaId: c.cat('Administrativo'), cupomId: null });
    const ativos = await ativosDoCartao(x.cartaoId);
    expect(ativos.map((l) => l.id)).toEqual([x.existenteId]);

    // "Não juntar": só dá para lançar separado.
    await expect(confirmarCupom(c.db, c.financeiro, x.cupomId, daCompra(x.cartaoId, x.juntarCom))).rejects.toThrow(
      'Este cupom foi marcado para não juntar: lance separado.',
    );
    const sep = await confirmarCupom(c.db, c.financeiro, x.cupomId, daCompra(x.cartaoId, null as unknown as string[]));
    expect(sep.juncaoId).toBeNull();
    expect(sep.lancamentoIds).toHaveLength(2);
    // A confirmação separada anexa de novo (caminho único).
    const anexosSep = await c.db.select().from(anexo).where(eq(anexo.caminho, caminho));
    expect(anexosSep.map((x2) => x2.lancamentoId)).toEqual([sep.lancamentoIds[0]]);
  });

  it('junta com gasto do adiantamento e divide: saldo e gasto do adiantamento não mudam; desfazer devolve', async () => {
    const [p] = await c.db.insert(pessoa).values({ nomeCompleto: 'Pessoa Exemplo Viagem', criadoPor: c.dono.usuarioId }).returning();
    const ad = await criarAdiantamento(c.db, c.financeiro, {
      pessoaId: p!.id,
      caixaId: c.caixas.pj,
      contaId: c.contaPj,
      valorCentavos: 100000,
      data: '2031-05-01',
      descricao: 'Viagem exemplo',
    });
    const gasto = await lancarGastoDoAdiantamento(c.db, c.financeiro, ad, {
      descricao: 'Mercado exemplo',
      categoriaId: c.cat('Administrativo'),
      valorCentavos: 30000,
      data: '2031-05-02',
    });
    const saldoPj = async () => (await saldosPorCaixa(c.db, c.dono, 'pj')).find((s) => s.caixaId === c.caixas.pj)!.saldoCentavos;
    const saldoAntes = await saldoPj();
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    const res = await confirmarCupom(
      c.db,
      c.financeiro,
      r.cupomId,
      confirmacao({
        data: '2031-05-02',
        descricao: 'Mercado exemplo',
        formaPagamento: 'dinheiro',
        contaId: null,
        grupos: [
          { categoriaId: c.cat('Administrativo'), valorCentavos: 20000 },
          { categoriaId: c.cat('Logística'), valorCentavos: 10000 },
        ],
        juntarCom: [gasto],
      }),
    );
    const novo = (await c.db.select().from(lancamento).where(eq(lancamento.id, res.lancamentoIds[1]!)))[0]!;
    expect(novo).toMatchObject({ valorCentavos: 10000, adiantamentoId: ad, contaId: null, formaPagamento: 'dinheiro' });
    expect(await saldoPj()).toBe(saldoAntes);
    expect((await situacaoDoAdiantamento(c.db, c.financeiro, ad)).gastoCentavos).toBe(30000);

    await desfazerJuncao(c.db, c.financeiro, res.juncaoId!);
    expect(await saldoPj()).toBe(saldoAntes);
    expect((await situacaoDoAdiantamento(c.db, c.financeiro, ad)).gastoCentavos).toBe(30000);
  });

  it('junta com despesa paga por outra pessoa e divide: "A reembolsar" não muda; desfazer devolve', async () => {
    const [p] = await c.db.insert(pessoa).values({ nomeCompleto: 'Pessoa Exemplo Reembolso', criadoPor: c.dono.usuarioId }).returning();
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Táxi exemplo',
      categoriaId: c.cat('Administrativo'),
      valorCentavos: 8000,
      vencimento: '2031-06-02',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
      pagoPorPessoaId: p!.id,
    });
    const total = async () => (await aReembolsar(c.db, c.financeiro, 'pj')).find((x) => x.pessoaId === p!.id)?.totalCentavos;
    expect(await total()).toBe(8000);
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    const res = await confirmarCupom(
      c.db,
      c.financeiro,
      r.cupomId,
      confirmacao({
        data: '2031-06-02',
        descricao: 'Táxi exemplo',
        contaId: null,
        grupos: [
          { categoriaId: c.cat('Administrativo'), valorCentavos: 5000 },
          { categoriaId: c.cat('Logística'), valorCentavos: 3000 },
        ],
        juntarCom: [ids[0]!],
      }),
    );
    const novo = (await c.db.select().from(lancamento).where(eq(lancamento.id, res.lancamentoIds[1]!)))[0]!;
    expect(novo).toMatchObject({ valorCentavos: 3000, pagoPorPessoaId: p!.id, status: 'previsto' });
    expect(await total()).toBe(8000);

    await desfazerJuncao(c.db, c.financeiro, res.juncaoId!);
    expect(await total()).toBe(8000);
  });
});
