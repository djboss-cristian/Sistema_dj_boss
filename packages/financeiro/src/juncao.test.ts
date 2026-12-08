import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { cupom, juncao, lancamento, transacaoBancaria } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { montarCenario } from './teste-apoio';
import { conciliacao } from './conciliacao';
import { importarTransacoes, lancarTransacao } from './importacao';
import { confirmarCupom } from './cupons';
import { criarLancamento, editarLancamento } from './lancamentos';
import { criarConta } from './cadastros';
import {
  candidatosParaCupom,
  candidatosParaTransacao,
  desfazerJuncao,
  duvidas,
  juntadosRecentes,
  juntarTransacao,
  naoEhNenhumDestes,
  juntarTransacoesSozinho,
} from './juncao';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

let seq = 0;
/** Movimento já guardado na área de conferência, sem passar pela junção da importação. */
async function movimento(data: string, valorCentavos: number, extra: Partial<typeof transacaoBancaria.$inferInsert> = {}) {
  const [t] = await c.db
    .insert(transacaoBancaria)
    .values({
      provedor: 'ofx',
      idExterno: `juncao-${++seq}`,
      escopo: 'pj',
      contaId: c.contaPj,
      data,
      descricao: `Movimento exemplo ${seq}`,
      valorCentavos,
      importadoPor: c.financeiro.usuarioId,
      ...extra,
    })
    .returning();
  return t!;
}

async function despesaPaga(valorCentavos: number, data: string, descricao = 'Despesa exemplo') {
  const { ids } = await criarLancamento(c.db, c.financeiro, {
    tipo: 'despesa',
    descricao,
    categoriaId: c.cat('Administrativo'),
    valorCentavos,
    vencimento: data,
    pago: true,
    dataPagamento: data,
    caixaId: c.caixas.pj,
    contaId: c.contaPj,
    formaPagamento: 'pix',
  });
  return ids[0]!;
}

async function receitaPrevista(valorCentavos: number, vencimento: string, descricao = 'Cachê exemplo', contaId?: string) {
  const { ids } = await criarLancamento(c.db, c.financeiro, {
    tipo: 'receita',
    descricao,
    categoriaId: c.cat('Outras receitas'),
    valorCentavos,
    vencimento,
    caixaId: c.caixas.pj,
    contaId,
    formaPagamento: 'pix',
  });
  return ids[0]!;
}

const lerTransacao = async (id: string) => (await c.db.select().from(transacaoBancaria).where(eq(transacaoBancaria.id, id)))[0]!;
const lerLancamento = async (id: string) => (await c.db.select().from(lancamento).where(eq(lancamento.id, id)))[0]!;
const contarLancamentos = async () => (await c.db.select({ n: sql<number>`count(*)::int` }).from(lancamento))[0]!.n;

describe('junção sem duplicidade', () => {
  it('transação com um par exato junta sozinha', async () => {
    const l = await despesaPaga(15000, '2027-08-02', 'Aluguel exemplo');
    const t = await movimento('2027-08-03', -15000);
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(1);
    const depois = await lerTransacao(t.id);
    expect(depois).toMatchObject({ classe: 'conciliada', lancamentoId: l });
    const [j] = await c.db.select().from(juncao).where(eq(juncao.transacaoId, t.id));
    expect(j).toMatchObject({ tipo: 'transacao', automatica: true, criadoPor: null, lancamentoIds: [l] });

    const r = await conciliacao(c.db, c.financeiro, { escopo: 'pj', de: '2027-08-01', ate: '2027-08-31' });
    expect(r.movimentosSemLancamento.map((x) => x.id)).not.toContain(t.id);
    expect(r.lancamentosSemMovimento.map((x) => x.id)).not.toContain(l);
  });

  it('dois candidatos viram dúvida', async () => {
    const a = await despesaPaga(15000, '2027-08-10', 'Fornecedor exemplo A');
    const b = await despesaPaga(15000, '2027-08-11', 'Fornecedor exemplo B');
    const t = await movimento('2027-08-11', -15000);
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(0);
    expect((await lerTransacao(t.id)).lancamentoId).toBeNull();

    const d = (await duvidas(c.db, c.financeiro, { escopo: 'pj', de: '2027-08-01', ate: '2027-08-31' })).filter((x) => x.transacaoId === t.id);
    expect(d).toHaveLength(1);
    expect(d[0]!.candidatos.map((x) => x.lancamentoIds[0]).sort()).toEqual([a, b].sort());
    await expect(duvidas(c.db, c.vendedor, { escopo: 'pj', de: '2027-08-01', ate: '2027-08-31' })).rejects.toThrow(AcessoNegado);

    // Resolver a dúvida à mão grava a junção com quem fez.
    await expect(juntarTransacao(c.db, c.leitor, t.id, [a])).rejects.toThrow(AcessoNegado);
    const id = await juntarTransacao(c.db, c.financeiro, t.id, [a]);
    const [j] = await c.db.select().from(juncao).where(eq(juncao.id, id));
    expect(j).toMatchObject({ automatica: false, criadoPor: c.financeiro.usuarioId, lancamentoIds: [a] });
    expect(await lerTransacao(t.id)).toMatchObject({ classe: 'conciliada', lancamentoId: a });
    expect((await duvidas(c.db, c.financeiro, { escopo: 'pj', de: '2027-08-01', ate: '2027-08-31' })).map((x) => x.transacaoId)).not.toContain(t.id);
  });

  it('"Não é nenhum destes" tira da dúvida, não junta sozinho e segue em movimento sem lançamento', async () => {
    await despesaPaga(23000, '2027-09-10', 'Fornecedor exemplo C');
    await despesaPaga(23000, '2027-09-11', 'Fornecedor exemplo D');
    const t = await movimento('2027-09-11', -23000);
    const periodo = { escopo: 'pj' as const, de: '2027-09-01', ate: '2027-09-30' };
    expect((await duvidas(c.db, c.financeiro, periodo)).map((x) => x.transacaoId)).toContain(t.id);

    await expect(naoEhNenhumDestes(c.db, c.vendedor, t.id)).rejects.toThrow(AcessoNegado);
    await expect(naoEhNenhumDestes(c.db, c.leitor, t.id)).rejects.toThrow(AcessoNegado);
    await naoEhNenhumDestes(c.db, c.financeiro, t.id);

    expect(await lerTransacao(t.id)).toMatchObject({ classe: 'pendente', naoJuntar: true });
    expect((await duvidas(c.db, c.financeiro, periodo)).map((x) => x.transacaoId)).not.toContain(t.id);
    // Mesmo com um único par exato, a junção automática pula o movimento marcado.
    const unico = await movimento('2027-09-20', -47000);
    await despesaPaga(47000, '2027-09-20', 'Fornecedor exemplo E');
    await naoEhNenhumDestes(c.db, c.financeiro, unico.id);
    expect(await juntarTransacoesSozinho(c.db, [t.id, unico.id])).toBe(0);
    expect((await lerTransacao(unico.id)).classe).toBe('pendente');
    const r = await conciliacao(c.db, c.financeiro, { escopo: 'pj', de: '2027-09-01', ate: '2027-09-30' });
    expect(r.movimentosSemLancamento.map((x) => x.id)).toContain(t.id);
  });

  it('"Não é nenhum destes" só vale para movimento pendente e em aberto', async () => {
    const l = await despesaPaga(31000, '2027-09-15', 'Gráfica exemplo B');
    const t = await movimento('2027-09-15', -31000);
    await juntarTransacao(c.db, c.financeiro, t.id, [l]);
    await expect(naoEhNenhumDestes(c.db, c.financeiro, t.id)).rejects.toThrow('Este movimento já foi juntado.');
  });

  it('valor diferente vira dúvida', async () => {
    const l = await despesaPaga(15000, '2027-08-20', 'Gráfica exemplo');
    const t = await movimento('2027-08-20', -15400);
    const cand = await candidatosParaTransacao(c.db, t.id);
    expect(cand.exatos).toEqual([]);
    expect(cand.parecidos.map((x) => x.lancamentoIds)).toEqual([[l]]);
    expect(cand.parecidos[0]).toMatchObject({ valorCentavos: 15000, data: '2027-08-20', cupomId: null });
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(0);
    expect((await lerTransacao(t.id)).classe).toBe('pendente');
    const d = (await duvidas(c.db, c.financeiro, { escopo: 'pj', de: '2027-08-01', ate: '2027-08-31' })).filter((x) => x.transacaoId === t.id);
    expect(d.map((x) => x.candidatos.map((k) => k.lancamentoIds[0]))).toEqual([[l]]);
  });

  it('pix de cachê quita a parcela prevista', async () => {
    const l = await receitaPrevista(500000, '2027-09-08');
    const t = await movimento('2027-09-05', 500000, { descricao: 'Pix recebido exemplo' });
    const antes = await contarLancamentos();
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(1);
    expect(await contarLancamentos()).toBe(antes);
    expect(await lerLancamento(l)).toMatchObject({ status: 'pago', dataPagamento: '2027-09-05', contaId: c.contaPj });
    expect(await lerTransacao(t.id)).toMatchObject({ classe: 'conciliada', lancamentoId: l });
    const [j] = await c.db.select().from(juncao).where(eq(juncao.transacaoId, t.id));
    expect(j!.tipo).toBe('pix_cache');
  });

  it('pix de cachê com vencimento a 7 dias também quita', async () => {
    const l = await receitaPrevista(410000, '2027-09-27', 'Cachê exemplo 7 dias');
    const t = await movimento('2027-09-20', 410000);
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(1);
    expect(await lerLancamento(l)).toMatchObject({ status: 'pago', dataPagamento: '2027-09-20', contaId: c.contaPj });
    const [j] = await c.db.select().from(juncao).where(eq(juncao.transacaoId, t.id));
    expect(j!.tipo).toBe('pix_cache');
  });

  it('pix de cachê não quita receita de outra conta', async () => {
    const outra = await criarConta(c.db, c.dono, { caixaId: c.caixas.pj, banco: 'Banco Exemplo', apelido: 'Outra conta PJ', ultimosDigitos: '0002' });
    const l = await receitaPrevista(430000, '2027-09-25', 'Cachê da outra conta', outra);
    const t = await movimento('2027-09-24', 430000);
    expect(await candidatosParaTransacao(c.db, t.id)).toEqual({ exatos: [], parecidos: [] });
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(0);
    expect(await lerLancamento(l)).toMatchObject({ status: 'previsto', contaId: outra });
    expect((await lerTransacao(t.id)).classe).toBe('pendente');
  });

  it('duas junções ao mesmo tempo não ligam o mesmo lançamento a dois movimentos', async () => {
    const l = await receitaPrevista(270000, '2027-10-20', 'Cachê disputado');
    const t1 = await movimento('2027-10-20', 270000);
    const t2 = await movimento('2027-10-21', 270000);
    const r = await Promise.all([juntarTransacoesSozinho(c.db, [t1.id]), juntarTransacoesSozinho(c.db, [t2.id])]);
    expect(r[0] + r[1]).toBe(1);
    const ligados = (await c.db.select().from(transacaoBancaria).where(eq(transacaoBancaria.lancamentoId, l)));
    expect(ligados).toHaveLength(1);
    const js = (await c.db.select().from(juncao)).filter((j) => j.lancamentoIds.includes(l));
    expect(js).toHaveLength(1);
  });

  it('juntar à mão confere o tipo (saída com despesa, entrada com receita) e o caixa do movimento', async () => {
    const receita = await receitaPrevista(4200, '2028-02-03', 'Receita exemplo do tipo');
    const saida = await movimento('2028-02-03', -4200);
    await expect(juntarTransacao(c.db, c.financeiro, saida.id, [receita])).rejects.toThrow('Este movimento é uma saída: escolha uma despesa.');
    const despesa = await despesaPaga(4300, '2028-02-03', 'Despesa exemplo do tipo');
    const entrada = await movimento('2028-02-03', 4300);
    await expect(juntarTransacao(c.db, c.financeiro, entrada.id, [despesa])).rejects.toThrow('Este movimento é uma entrada: escolha uma receita.');
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Despesa exemplo do PF',
      categoriaId: c.catPf('Moradia'),
      valorCentavos: 4400,
      vencimento: '2028-02-03',
      caixaId: c.caixas.pf,
      formaPagamento: 'pix',
    });
    const saidaPj = await movimento('2028-02-03', -4400);
    await expect(juntarTransacao(c.db, c.financeiro, saidaPj.id, ids)).rejects.toThrow('Este lançamento é de outro caixa: escolha um do mesmo caixa do movimento (PJ ou PF).');
    expect(await lerTransacao(saida.id)).toMatchObject({ classe: 'pendente', lancamentoId: null });
    expect(await lerTransacao(saidaPj.id)).toMatchObject({ classe: 'pendente', lancamentoId: null });
  });

  it('fatura depois de cupom com 3 categorias', async () => {
    const [cp] = await c.db
      .insert(cupom)
      .values({ caminho: 'cupons/exemplo-fatura.jpg', situacao: 'confirmado', enviadoPor: c.financeiro.usuarioId })
      .returning();
    const ids: string[] = [];
    for (const [valor, cat] of [
      [10000, 'Administrativo'],
      [7500, 'Logística'],
      [4000, 'Administrativo'],
    ] as const) {
      const r = await criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: 'Mercado exemplo',
        categoriaId: c.cat(cat),
        valorCentavos: valor,
        vencimento: '2027-10-05',
        dataCompra: '2027-10-05',
        caixaId: c.caixas.pj,
        cartaoId: c.cartaoPj,
        formaPagamento: 'cartao_credito',
      });
      ids.push(r.ids[0]!);
    }
    await c.db.update(lancamento).set({ cupomId: cp!.id }).where(sql`${lancamento.id} in ${ids}`);

    const t = await movimento('2027-10-06', -21500, { contaId: null, cartaoId: c.cartaoPj, finalCartao: '1111', descricao: 'MERCADO EXEMPLO' });
    const cand = await candidatosParaTransacao(c.db, t.id);
    expect(cand.exatos).toHaveLength(1);
    expect(cand.exatos[0]).toMatchObject({ valorCentavos: 21500, cupomId: cp!.id });
    expect([...cand.exatos[0]!.lancamentoIds].sort()).toEqual([...ids].sort());

    const antes = await contarLancamentos();
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(1);
    expect(await contarLancamentos()).toBe(antes);
    expect(await lerTransacao(t.id)).toMatchObject({ classe: 'conciliada', lancamentoId: ids[0] });
    const [j] = await c.db.select().from(juncao).where(eq(juncao.transacaoId, t.id));
    expect([...j!.lancamentoIds].sort()).toEqual([...ids].sort());
  });

  it('desfazer restaura e não repete', async () => {
    const l = await receitaPrevista(320000, '2027-11-10', 'Parcela exemplo');
    const t = await movimento('2027-11-09', 320000);
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(1);
    const recentes = await juntadosRecentes(c.db, c.financeiro, { escopo: 'pj', desde: '2020-01-01' });
    const item = recentes.find((x) => x.valorCentavos === 320000)!;
    expect(item).toMatchObject({ tipo: 'pix_cache', automatica: true });
    expect((await juntadosRecentes(c.db, c.financeiro, { escopo: 'pf', desde: '2020-01-01' })).map((x) => x.juncaoId)).not.toContain(item.juncaoId);

    // Edição feita depois da junção não é desfeita junto.
    await editarLancamento(c.db, c.financeiro, l, { descricao: 'Parcela exemplo (editada)' });
    await expect(desfazerJuncao(c.db, c.leitor, item.juncaoId)).rejects.toThrow(AcessoNegado);
    await desfazerJuncao(c.db, c.financeiro, item.juncaoId);

    expect(await lerTransacao(t.id)).toMatchObject({ classe: 'pendente', lancamentoId: null });
    expect(await lerLancamento(l)).toMatchObject({
      status: 'previsto',
      dataPagamento: null,
      contaId: null,
      descricao: 'Parcela exemplo (editada)',
    });
    const [j] = await c.db.select().from(juncao).where(eq(juncao.id, item.juncaoId));
    expect(j!.desfeitaEm).not.toBeNull();
    expect(j!.desfeitaPor).toBe(c.financeiro.usuarioId);
    expect((await juntadosRecentes(c.db, c.financeiro, { escopo: 'pj', desde: '2020-01-01' })).map((x) => x.juncaoId)).not.toContain(item.juncaoId);

    await expect(desfazerJuncao(c.db, c.financeiro, item.juncaoId)).rejects.toThrow('Essa junção já foi desfeita.');
  });

  it('importar chama a junção', async () => {
    await despesaPaga(8800, '2027-12-02', 'Internet exemplo');
    await importarTransacoes(c.db, c.financeiro, {
      provedor: 'ofx',
      escopo: 'pj',
      contaId: c.contaPj,
      transacoes: [{ idExterno: 'juncao-importar-1', data: '2027-12-03', descricao: 'Débito internet', valorCentavos: -8800 }],
    });
    const [t] = await c.db.select().from(transacaoBancaria).where(eq(transacaoBancaria.idExterno, 'juncao-importar-1'));
    expect(t!.classe).toBe('conciliada');
    expect(t!.lancamentoId).not.toBeNull();
  });

  it('candidatos para cupom não trazem lançamento que já é de um cupom', async () => {
    const livre = await despesaPaga(6100, '2028-01-10', 'Compra livre exemplo');
    const doCupom = await despesaPaga(6100, '2028-01-10', 'Compra de cupom exemplo');
    const [cp] = await c.db
      .insert(cupom)
      .values({ caminho: 'cupons/exemplo-candidato.jpg', situacao: 'confirmado', enviadoPor: c.financeiro.usuarioId })
      .returning();
    await c.db.update(lancamento).set({ cupomId: cp!.id }).where(eq(lancamento.id, doCupom));
    const cand = await candidatosParaCupom(c.db, { valorCentavos: 6100, data: '2028-01-10', cartaoId: null, contaId: c.contaPj });
    expect(cand.exatos.map((k) => k.lancamentoIds)).toEqual([[livre]]);
    expect(cand.parecidos).toEqual([]);
  });
});

describe('grupos juntados na conciliação', () => {
  const novoCupom = async (nome: string) =>
    (await c.db.insert(cupom).values({ caminho: `cupons/${nome}.jpg`, enviadoPor: c.financeiro.usuarioId }).returning())[0]!.id;
  const dividir = (data: string, juntarCom: string[]) => ({
    data,
    descricao: 'Loja exemplo',
    caixaId: c.caixas.pj,
    formaPagamento: 'pix' as const,
    contaId: c.contaPj,
    cartaoId: null,
    eventoId: null,
    centroCustoId: null,
    pagoPorPessoaId: null,
    grupos: [
      { categoriaId: c.cat('Administrativo'), valorCentavos: 5000 },
      { categoriaId: c.cat('Logística'), valorCentavos: 3000 },
    ],
    juntarCom,
  });
  const semMovimento = async (de: string, ate: string) =>
    (await conciliacao(c.db, c.financeiro, { escopo: 'pj', de, ate })).lancamentosSemMovimento.map((l) => l.id);

  it('grupo do cupom juntado com um movimento não aparece como pago sem movimento', async () => {
    const [cp] = await c.db
      .insert(cupom)
      .values({ caminho: 'cupons/exemplo-grupo-conta.jpg', situacao: 'confirmado', enviadoPor: c.financeiro.usuarioId })
      .returning();
    const ids = [await despesaPaga(5000, '2028-03-02', 'Loja exemplo A'), await despesaPaga(3000, '2028-03-02', 'Loja exemplo B')];
    await c.db.update(lancamento).set({ cupomId: cp!.id }).where(sql`${lancamento.id} in ${ids}`);
    const t = await movimento('2028-03-02', -8000);
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(1);
    const fora = await semMovimento('2028-03-01', '2028-03-31');
    for (const id of ids) expect(fora).not.toContain(id);
  });

  it('cupom juntado com lançamento já ligado ao movimento entra na junção do movimento; desfazer tira', async () => {
    // Previsto que a junção passou a pago: os novos do cupom também voltam se a junção do movimento for desfeita.
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Loja exemplo',
      categoriaId: c.cat('Administrativo'),
      valorCentavos: 8000,
      vencimento: '2028-04-02',
      caixaId: c.caixas.pj,
      contaId: c.contaPj,
      formaPagamento: 'pix',
    });
    const l = ids[0]!;
    const t = await movimento('2028-04-02', -8000);
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(1);
    const [jm] = await c.db.select().from(juncao).where(eq(juncao.transacaoId, t.id));

    const res = await confirmarCupom(c.db, c.financeiro, await novoCupom('exemplo-ja-ligado'), dividir('2028-04-02', [l]));
    const novo = res.lancamentoIds[1]!;
    expect((await lerLancamento(novo)).status).toBe('pago');
    expect((await c.db.select().from(juncao).where(eq(juncao.id, jm!.id)))[0]!.lancamentoIds).toEqual([l, novo]);
    expect(await semMovimento('2028-04-01', '2028-04-30')).not.toContain(novo);
    // Outro movimento igual não junta com o novo do cupom.
    const t2 = await movimento('2028-04-02', -3000);
    expect((await candidatosParaTransacao(c.db, t2.id)).exatos.flatMap((k) => k.lancamentoIds)).not.toContain(novo);

    await desfazerJuncao(c.db, c.financeiro, res.juncaoId!);
    expect((await c.db.select().from(juncao).where(eq(juncao.id, jm!.id)))[0]!.lancamentoIds).toEqual([l]);
    expect(await lerLancamento(l)).toMatchObject({ valorCentavos: 8000, status: 'pago' });
  });

  it('desfazer a junção do movimento devolve também os novos do cupom para previsto', async () => {
    const { ids } = await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Loja exemplo',
      categoriaId: c.cat('Administrativo'),
      valorCentavos: 8000,
      vencimento: '2028-05-02',
      caixaId: c.caixas.pj,
      contaId: c.contaPj,
      formaPagamento: 'pix',
    });
    const t = await movimento('2028-05-02', -8000);
    expect(await juntarTransacoesSozinho(c.db, [t.id])).toBe(1);
    const [jm] = await c.db.select().from(juncao).where(eq(juncao.transacaoId, t.id));
    const res = await confirmarCupom(c.db, c.financeiro, await novoCupom('exemplo-desfaz-movimento'), dividir('2028-05-02', [ids[0]!]));
    await desfazerJuncao(c.db, c.financeiro, jm!.id);
    expect(await lerLancamento(ids[0]!)).toMatchObject({ status: 'previsto', dataPagamento: null });
    expect(await lerLancamento(res.lancamentoIds[1]!)).toMatchObject({ status: 'previsto', dataPagamento: null });
  });

  it('cupom juntado com lançamento criado do movimento: o novo do cupom também conta como ligado', async () => {
    const t = await movimento('2028-06-02', -8000);
    const l = await lancarTransacao(c.db, c.financeiro, t.id, { categoriaId: c.cat('Administrativo') });
    const res = await confirmarCupom(c.db, c.financeiro, await novoCupom('exemplo-criado-do-movimento'), dividir('2028-06-02', [l]));
    const novo = res.lancamentoIds[1]!;
    expect(await semMovimento('2028-06-01', '2028-06-30')).not.toContain(novo);
    const t2 = await movimento('2028-06-02', -3000);
    expect((await candidatosParaTransacao(c.db, t2.id)).exatos.flatMap((k) => k.lancamentoIds)).not.toContain(novo);
    await desfazerJuncao(c.db, c.financeiro, res.juncaoId!);
    expect(await semMovimento('2028-06-01', '2028-06-30')).not.toContain(l);
  });
});
