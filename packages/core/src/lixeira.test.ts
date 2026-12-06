import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import {
  auditoria,
  caixa,
  cartao,
  categoria,
  cliente,
  despesaModelo,
  evento,
  eventoEquipe,
  eventoParcela,
  fatura,
  lancamento,
  negociacao,
  negociacaoHistorico,
  pessoa,
  usuario,
} from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import {
  AcessoNegado,
  apagar,
  carregarAcesso,
  criarUsuario,
  definirPermissao,
  expurgar,
  expurgarVencidos,
  listarLixeira,
  restaurar,
  type Acesso,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let financeiro: Acesso;
let vendedor: Acesso;
let caixaPj: string;
let catReceita: string;
let catDespesa: string;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  financeiro = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Fin Exemplo', email: 'fin@exemplo.test', papel: 'financeiro' }));
  vendedor = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Vend Exemplo', email: 'vend@exemplo.test', papel: 'vendedor' }));
  const [cx] = await db.insert(caixa).values({ nome: 'Operacional PJ', tipo: 'operacional_pj' }).returning();
  caixaPj = cx!.id;
  const [cr] = await db.insert(categoria).values({ nome: 'Shows', tipo: 'receita' }).returning();
  const [cd] = await db.insert(categoria).values({ nome: 'Equipe', tipo: 'despesa' }).returning();
  catReceita = cr!.id;
  catDespesa = cd!.id;
});
afterAll(() => fechar());

async function novoShow(nome: string, data = '2027-03-06') {
  const [e] = await db
    .insert(evento)
    .values({ nome, data, cidade: 'Cidade Exemplo', status: 'verde', cacheCentavos: 1000000, criadoPor: dono.usuarioId })
    .returning();
  return e!.id;
}

const base = (eventoId: string | null) => ({
  caixaId: caixaPj,
  formaPagamento: 'pix' as const,
  competencia: '2027-03-01',
  vencimento: '2027-03-10',
  eventoId,
  criadoPor: dono.usuarioId,
});

async function novoLancamento(v: Partial<typeof lancamento.$inferInsert> & { eventoId?: string | null }) {
  const [l] = await db
    .insert(lancamento)
    .values({
      tipo: 'despesa',
      descricao: 'Lançamento exemplo',
      categoriaId: catDespesa,
      valorCentavos: 10000,
      ...base(v.eventoId ?? null),
      ...v,
    })
    .returning();
  return l!;
}

describe('lixeira: apagar e restaurar', () => {
  it('apagar um show leva os lançamentos dele (inclusive os de antes do controle) no mesmo lote', async () => {
    const show = await novoShow('Show da lixeira');
    const cache = await novoLancamento({
      tipo: 'receita',
      categoriaId: catReceita,
      descricao: 'Cachê (parcela 1/2)',
      valorCentavos: 500000,
      eventoId: show,
      origemEvento: 'cache',
      parcelaNumero: 1,
      parcelaTotal: 2,
      status: 'pago',
      dataPagamento: '2027-03-10',
      antesDoControle: true,
    });
    const comissao = await novoLancamento({
      descricao: 'Comissão (parcela 2/2)',
      valorCentavos: 100000,
      eventoId: show,
      origemEvento: 'comissao',
      parcelaNumero: 2,
      parcelaTotal: 2,
    });
    await db.insert(eventoParcela).values({
      eventoId: show,
      numero: 1,
      total: 2,
      vencimento: '2027-03-06',
      valorCentavos: 500000,
      recebidaAntesDoControle: true,
      criadoPor: dono.usuarioId,
    });
    await db.insert(eventoEquipe).values({ eventoId: show, nome: 'Técnico Exemplo', funcao: 'Técnico' });

    const { lote } = await apagar(db, dono, 'evento', show);
    const [e] = await db.select().from(evento).where(eq(evento.id, show));
    expect(e!.apagadoEm).not.toBeNull();
    expect(e!.apagadoPor).toBe(dono.usuarioId);
    expect(e!.loteLixeira).toBe(lote);
    const ls = await db.select().from(lancamento).where(eq(lancamento.eventoId, show));
    expect(ls.every((l) => l.loteLixeira === lote && l.apagadoEm)).toBe(true);

    const lista = await listarLixeira(db, dono);
    const item = lista.find((i) => i.lote === lote)!;
    expect(item).toMatchObject({ tipo: 'evento', itensLigados: 2, apagadoPor: dono.usuarioId });
    expect(item.rotulo).toContain('Show da lixeira');

    await restaurar(db, dono, lote);
    const [volta] = await db.select().from(evento).where(eq(evento.id, show));
    expect(volta).toMatchObject({ apagadoEm: null, apagadoPor: null, loteLixeira: null });
    const [c] = await db.select().from(lancamento).where(eq(lancamento.id, cache.id));
    expect(c).toMatchObject({
      status: 'pago',
      antesDoControle: true,
      valorCentavos: 500000,
      dataPagamento: '2027-03-10',
      apagadoEm: null,
      loteLixeira: null,
    });
    const [co] = await db.select().from(lancamento).where(eq(lancamento.id, comissao.id));
    expect(co).toMatchObject({ status: 'previsto', valorCentavos: 100000, apagadoEm: null });
    expect((await listarLixeira(db, dono)).some((i) => i.lote === lote)).toBe(false);
  });

  it('show com recebimento de verdade não vai para a lixeira', async () => {
    const show = await novoShow('Show recebido');
    await novoLancamento({
      tipo: 'receita',
      categoriaId: catReceita,
      valorCentavos: 1000000,
      eventoId: show,
      origemEvento: 'cache',
      status: 'pago',
      dataPagamento: '2027-03-10',
    });
    expect(await mensagemDeErro(apagar(db, dono, 'evento', show))).toMatch(/recebimento registrado/);
  });

  it('lançamento gerado pelo show não é apagado sozinho', async () => {
    const show = await novoShow('Show gerado');
    const l = await novoLancamento({ eventoId: show, origemEvento: 'comissao' });
    expect(await mensagemDeErro(apagar(db, dono, 'lancamento', l.id))).toMatch(/do show/);
  });

  it('cliente leva as negociações; com show na agenda, não apaga', async () => {
    const [cl] = await db.insert(cliente).values({ nome: 'Casa Exemplo', carteiraVendedorId: vendedor.usuarioId, cadastradoPor: dono.usuarioId }).returning();
    const [n] = await db.insert(negociacao).values({ clienteId: cl!.id, titulo: 'Festa exemplo', criadoPor: vendedor.usuarioId }).returning();
    const { lote } = await apagar(db, vendedor, 'cliente', cl!.id);
    const [nn] = await db.select().from(negociacao).where(eq(negociacao.id, n!.id));
    expect(nn!.loteLixeira).toBe(lote);
    // O vendedor vê o lote do cliente dele; o financeiro (sem CRM) não.
    expect((await listarLixeira(db, vendedor)).map((i) => i.lote)).toContain(lote);
    expect((await listarLixeira(db, financeiro)).map((i) => i.lote)).not.toContain(lote);
    // Negociação de cliente na lixeira não volta sozinha.
    await restaurar(db, vendedor, lote);
    expect((await db.select().from(negociacao).where(eq(negociacao.id, n!.id)))[0]!.apagadoEm).toBeNull();

    const show = await novoShow('Show do cliente');
    await db.update(evento).set({ clienteId: cl!.id }).where(eq(evento.id, show));
    expect(await mensagemDeErro(apagar(db, vendedor, 'cliente', cl!.id))).toMatch(/shows/);
  });

  it('despesa recorrente leva só os lançamentos previstos', async () => {
    const [m] = await db
      .insert(despesaModelo)
      .values({
        tipo: 'fixa_mensal',
        descricao: 'Aluguel exemplo',
        categoriaId: catDespesa,
        caixaId: caixaPj,
        formaPagamento: 'boleto',
        valorCentavos: 300000,
        diaVencimento: 10,
        inicio: '2027-01-01',
        criadoPor: dono.usuarioId,
      })
      .returning();
    const pago = await novoLancamento({ despesaModeloId: m!.id, competencia: '2027-01-01', status: 'pago', dataPagamento: '2027-01-10' });
    const previsto = await novoLancamento({ despesaModeloId: m!.id, competencia: '2027-02-01' });
    const { lote } = await apagar(db, financeiro, 'despesa_modelo', m!.id);
    const [p] = await db.select().from(lancamento).where(eq(lancamento.id, pago.id));
    const [pr] = await db.select().from(lancamento).where(eq(lancamento.id, previsto.id));
    expect(p!.apagadoEm).toBeNull();
    expect(pr!.loteLixeira).toBe(lote);
  });

  it('sem edição no módulo do item: AcessoNegado', async () => {
    const l = await novoLancamento({ descricao: 'Despesa avulsa' });
    await expect(apagar(db, vendedor, 'lancamento', l.id)).rejects.toThrow(AcessoNegado);
    const show = await novoShow('Show sem permissão');
    await expect(apagar(db, financeiro, 'evento', show)).rejects.toThrow(AcessoNegado);
    const { lote } = await apagar(db, financeiro, 'lancamento', l.id);
    await expect(restaurar(db, vendedor, lote)).rejects.toThrow(AcessoNegado);
    await expect(expurgar(db, financeiro, lote)).rejects.toThrow(AcessoNegado);
    // Item já apagado não é apagado de novo.
    expect(await mensagemDeErro(apagar(db, financeiro, 'lancamento', l.id))).toMatch(/não encontrad/);
  });
});

describe('lixeira: expurgo', () => {
  it('fora do expurgo, o banco continua sem exclusão física', async () => {
    const l = await novoLancamento({ descricao: 'Não sai' });
    expect(await mensagemDeErro(db.delete(lancamento).where(eq(lancamento.id, l.id)))).toMatch(/não pode ser excluído/);
  });

  it('expurgar o lote do show apaga tudo do banco, e a auditoria registra', async () => {
    const show = await novoShow('Show expurgado');
    const l = await novoLancamento({ eventoId: show, descricao: 'Custo do show' });
    await db.insert(eventoParcela).values({ eventoId: show, numero: 1, total: 2, vencimento: '2027-03-06', valorCentavos: 500000, criadoPor: dono.usuarioId });
    await db.insert(eventoEquipe).values({ eventoId: show, nome: 'Roadie Exemplo', funcao: 'Roadie' });
    const { lote } = await apagar(db, dono, 'evento', show);
    await expurgar(db, dono, lote);
    expect(await db.select().from(evento).where(eq(evento.id, show))).toHaveLength(0);
    expect(await db.select().from(lancamento).where(eq(lancamento.id, l.id))).toHaveLength(0);
    expect(await db.select().from(eventoParcela).where(eq(eventoParcela.eventoId, show))).toHaveLength(0);
    const audit = await db.select().from(auditoria).where(and(eq(auditoria.registroId, show), eq(auditoria.acao, 'DELETE')));
    expect(audit).toHaveLength(1);
    expect(audit[0]!.usuarioId).toBe(dono.usuarioId);
  });

  it('pessoa: os dados pessoais saem de verdade e a foto volta para ser removida do armazenamento', async () => {
    const [p] = await db
      .insert(pessoa)
      .values({ nomeCompleto: 'Pessoa Fictícia', cpf: '52998224725', pix: 'pix-ficticio', fotoCaminho: 'pessoas/x.jpg', criadoPor: dono.usuarioId })
      .returning();
    const { lote } = await apagar(db, dono, 'pessoa', p!.id);
    const r = await expurgar(db, dono, lote);
    expect(r.arquivos).toContainEqual({ bucket: 'producao', caminho: 'pessoas/x.jpg' });
    expect(await db.select().from(pessoa).where(eq(pessoa.id, p!.id))).toHaveLength(0);
    const [a] = await db.select().from(auditoria).where(and(eq(auditoria.registroId, p!.id), eq(auditoria.acao, 'DELETE')));
    expect(a!.antes).not.toHaveProperty('cpf');
    expect(a!.antes).not.toHaveProperty('pix');
  });

  it('expurgarVencidos apaga só os lotes mais velhos que o prazo, com o histórico da negociação', async () => {
    const [cl] = await db.insert(cliente).values({ nome: 'Casa Vencida', carteiraVendedorId: dono.usuarioId, cadastradoPor: dono.usuarioId }).returning();
    const [n] = await db.insert(negociacao).values({ clienteId: cl!.id, titulo: 'Negociação vencida', criadoPor: dono.usuarioId }).returning();
    await db.insert(negociacaoHistorico).values({ negociacaoId: n!.id, tipo: 'nota', texto: 'Anotação fictícia', usuarioId: dono.usuarioId });
    const velho = await apagar(db, dono, 'cliente', cl!.id);
    await db.execute(sql`update cliente set apagado_em = '2020-01-01T12:00:00-03:00' where id = ${cl!.id}`);
    await db.execute(sql`update negociacao set apagado_em = '2020-01-01T12:00:00-03:00' where id = ${n!.id}`);
    const novo = await apagar(db, dono, 'lancamento', (await novoLancamento({ descricao: 'Recente' })).id);

    const r = await expurgarVencidos(db, '2020-01-31', 30);
    expect(r.lotes).toBe(0);
    const r2 = await expurgarVencidos(db, '2020-02-01', 30);
    expect(r2.lotes).toBe(1);
    expect(await db.select().from(cliente).where(eq(cliente.id, cl!.id))).toHaveLength(0);
    expect(await db.select().from(negociacao).where(eq(negociacao.id, n!.id))).toHaveLength(0);
    expect((await listarLixeira(db, dono)).map((i) => i.lote)).toContain(novo.lote);
    expect((await listarLixeira(db, dono)).map((i) => i.lote)).not.toContain(velho.lote);
    const deletes = await db.select().from(auditoria).where(and(eq(auditoria.registroId, cl!.id), eq(auditoria.acao, 'DELETE')));
    expect(deletes).toHaveLength(1);
  });
});

describe('lixeira: travas de fatura (iguais às do cancelamento)', () => {
  async function faturaPaga() {
    const [k] = await db
      .insert(cartao)
      .values({ caixaId: caixaPj, apelido: 'Cartão exemplo', bandeira: 'Exemplo', ultimosDigitos: '1111', diaFechamento: 3, diaVencimento: 10 })
      .returning();
    const [f] = await db.insert(fatura).values({ cartaoId: k!.id, mesReferencia: '2027-03-01', fechamento: '2027-03-03', vencimento: '2027-03-10' }).returning();
    const compra = await novoLancamento({ descricao: 'Compra exemplo', formaPagamento: 'cartao_credito', cartaoId: k!.id, faturaId: f!.id, dataCompra: '2027-03-01', status: 'pago', dataPagamento: '2027-03-10' });
    const pagamento = await novoLancamento({ tipo: 'pagamento_fatura', categoriaId: null, descricao: 'Fatura exemplo', faturaPagaId: f!.id, status: 'pago', dataPagamento: '2027-03-10' });
    return { cartaoId: k!.id, faturaId: f!.id, compra: compra.id, pagamento: pagamento.id };
  }

  it('compra de fatura já paga não vai para a lixeira', async () => {
    const f = await faturaPaga();
    expect(await mensagemDeErro(apagar(db, financeiro, 'lancamento', f.compra))).toBe('Esta compra está numa fatura já paga. Cancele o pagamento da fatura antes.');
    const [l] = await db.select().from(lancamento).where(eq(lancamento.id, f.compra));
    expect(l!.apagadoEm).toBeNull();
  });

  it('o pagamento da fatura se cancela, não se apaga', async () => {
    const f = await faturaPaga();
    expect(await mensagemDeErro(apagar(db, financeiro, 'lancamento', f.pagamento))).toBe('Cancele o pagamento da fatura em vez de apagá-lo.');
  });

  it('lote do show ou da despesa recorrente com compra de fatura paga: recusa o lote inteiro', async () => {
    const f = await faturaPaga();
    const show = await novoShow('Show com compra no cartão');
    // Compra prevista numa fatura paga (por exemplo, lançada à mão depois do pagamento).
    const compraDoShow = await novoLancamento({ descricao: 'Som exemplo', formaPagamento: 'cartao_credito', cartaoId: f.cartaoId, faturaId: f.faturaId, dataCompra: '2027-03-01', eventoId: show });
    expect(await mensagemDeErro(apagar(db, dono, 'evento', show))).toBe(
      'A compra "Som exemplo", que iria junto, está numa fatura já paga. Cancele o pagamento da fatura antes.',
    );
    const [e] = await db.select().from(evento).where(eq(evento.id, show));
    expect(e!.apagadoEm).toBeNull();
    const [m] = await db
      .insert(despesaModelo)
      .values({ tipo: 'fixa_mensal', descricao: 'Assinatura exemplo', categoriaId: catDespesa, caixaId: caixaPj, formaPagamento: 'cartao_credito', cartaoId: f.cartaoId, valorCentavos: 5000, diaVencimento: 10, inicio: '2027-01-01', criadoPor: dono.usuarioId })
      .returning();
    await novoLancamento({ descricao: 'Assinatura (março)', formaPagamento: 'cartao_credito', cartaoId: f.cartaoId, faturaId: f.faturaId, dataCompra: '2027-03-01', despesaModeloId: m!.id });
    expect(await mensagemDeErro(apagar(db, financeiro, 'despesa_modelo', m!.id))).toBe(
      'A compra "Assinatura (março)", que iria junto, está numa fatura já paga. Cancele o pagamento da fatura antes.',
    );
    const [l] = await db.select().from(lancamento).where(eq(lancamento.id, compraDoShow.id));
    expect(l!.apagadoEm).toBeNull();
  });

  it('compra apagada não volta se a fatura foi paga enquanto estava na lixeira', async () => {
    const [k] = await db
      .insert(cartao)
      .values({ caixaId: caixaPj, apelido: 'Cartão dois', bandeira: 'Exemplo', ultimosDigitos: '2222', diaFechamento: 3, diaVencimento: 10 })
      .returning();
    const [f] = await db.insert(fatura).values({ cartaoId: k!.id, mesReferencia: '2027-04-01', fechamento: '2027-04-03', vencimento: '2027-04-10' }).returning();
    const compra = await novoLancamento({ descricao: 'Compra depois', formaPagamento: 'cartao_credito', cartaoId: k!.id, faturaId: f!.id, dataCompra: '2027-03-01' });
    const { lote } = await apagar(db, financeiro, 'lancamento', compra.id);
    await novoLancamento({ tipo: 'pagamento_fatura', categoriaId: null, descricao: 'Fatura abril', faturaPagaId: f!.id, status: 'pago', dataPagamento: '2027-04-10' });
    expect(await mensagemDeErro(restaurar(db, financeiro, lote))).toBe(
      'A fatura da compra "Compra depois" foi paga depois que ela foi apagada. Cancele o pagamento da fatura antes de restaurar.',
    );
  });
});

describe('lixeira: restaurar exige os pais fora da lixeira', () => {
  it('show apagado, depois o cliente dele: o show só volta depois do cliente; o expurgo não mexe em show vivo', async () => {
    const [cl] = await db.insert(cliente).values({ nome: 'Casa Pai', carteiraVendedorId: dono.usuarioId, cadastradoPor: dono.usuarioId }).returning();
    const [e] = await db
      .insert(evento)
      .values({ nome: 'Show do cliente', data: '2027-05-01', cidade: 'Cidade Exemplo', status: 'verde', cacheCentavos: 1000000, clienteId: cl!.id, criadoPor: dono.usuarioId })
      .returning();
    const s = await apagar(db, dono, 'evento', e!.id);
    const c = await apagar(db, dono, 'cliente', cl!.id);
    expect(await mensagemDeErro(restaurar(db, dono, s.lote))).toBe('Restaure antes o cliente Casa Pai.');
    const [ainda] = await db.select().from(evento).where(eq(evento.id, e!.id));
    expect(ainda!.apagadoEm).not.toBeNull();

    // Com o cliente expurgado, o show (ainda na lixeira) perde o vínculo e guarda o nome como contratante.
    await expurgar(db, dono, c.lote);
    const [depois] = await db.select().from(evento).where(eq(evento.id, e!.id));
    expect(depois).toMatchObject({ clienteId: null, contratante: 'Casa Pai' });
    expect(depois!.apagadoEm).not.toBeNull();
    await restaurar(db, dono, s.lote);
  });

  it('show apagado, depois o cliente: restaurando o cliente, o show volta', async () => {
    const [cl] = await db.insert(cliente).values({ nome: 'Casa Volta', carteiraVendedorId: dono.usuarioId, cadastradoPor: dono.usuarioId }).returning();
    const [e] = await db
      .insert(evento)
      .values({ nome: 'Show volta', data: '2027-05-02', cidade: 'Cidade Exemplo', status: 'verde', cacheCentavos: 1000000, clienteId: cl!.id, criadoPor: dono.usuarioId })
      .returning();
    const s = await apagar(db, dono, 'evento', e!.id);
    const c = await apagar(db, dono, 'cliente', cl!.id);
    await restaurar(db, dono, c.lote);
    await restaurar(db, dono, s.lote);
    const [x] = await db.select().from(evento).where(eq(evento.id, e!.id));
    expect(x).toMatchObject({ apagadoEm: null, clienteId: cl!.id });
  });

  it('lançamento de despesa recorrente: só volta depois da despesa recorrente', async () => {
    const [m] = await db
      .insert(despesaModelo)
      .values({ tipo: 'fixa_mensal', descricao: 'Internet exemplo', categoriaId: catDespesa, caixaId: caixaPj, formaPagamento: 'boleto', valorCentavos: 10000, diaVencimento: 10, inicio: '2027-01-01', criadoPor: dono.usuarioId })
      .returning();
    const l = await novoLancamento({ despesaModeloId: m!.id, descricao: 'Internet (março)' });
    const doLanc = await apagar(db, financeiro, 'lancamento', l.id);
    const doModelo = await apagar(db, financeiro, 'despesa_modelo', m!.id);
    expect(await mensagemDeErro(restaurar(db, financeiro, doLanc.lote))).toBe('Restaure antes a despesa recorrente Internet exemplo.');
    await restaurar(db, financeiro, doModelo.lote);
    await restaurar(db, financeiro, doLanc.lote);
  });

  it('lançamento do cliente e ajuste da parcela também conferem o pai', async () => {
    const [cl] = await db.insert(cliente).values({ nome: 'Casa Lanc', carteiraVendedorId: dono.usuarioId, cadastradoPor: dono.usuarioId }).returning();
    const l = await novoLancamento({ clienteId: cl!.id, descricao: 'Lançamento do cliente' });
    const a = await apagar(db, financeiro, 'lancamento', l.id);
    const c = await apagar(db, dono, 'cliente', cl!.id);
    expect(await mensagemDeErro(restaurar(db, financeiro, a.lote))).toBe('Restaure antes o cliente Casa Lanc.');
    await restaurar(db, dono, c.lote);
    await restaurar(db, financeiro, a.lote);

    const parcela = await novoLancamento({ descricao: 'Parcela exemplo' });
    const juros = await novoLancamento({ descricao: 'Juros exemplo', ajusteDeId: parcela.id, tipoAjuste: 'juros' });
    const j = await apagar(db, financeiro, 'lancamento', juros.id);
    const p = await apagar(db, financeiro, 'lancamento', parcela.id);
    expect(await mensagemDeErro(restaurar(db, financeiro, j.lote))).toBe('Restaure antes o lançamento Parcela exemplo.');
    await restaurar(db, financeiro, p.lote);
    await restaurar(db, financeiro, j.lote);
  });
});

describe('lixeira: pessoa é só do administrador', () => {
  it('Produção (editar) não apaga, não restaura e não vê pessoas na lixeira', async () => {
    const prod = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Prod Exemplo', email: 'prod-lixeira@exemplo.test', papel: 'producao' }));
    await definirPermissao(db, dono, prod.usuarioId, 'producao', 'editar');
    const prodEditar = await carregarAcesso(db, prod.usuarioId);
    const [p] = await db.insert(pessoa).values({ nomeCompleto: 'Pessoa Restrita', criadoPor: dono.usuarioId }).returning();
    await expect(apagar(db, prodEditar, 'pessoa', p!.id)).rejects.toBeInstanceOf(AcessoNegado);
    const { lote } = await apagar(db, dono, 'pessoa', p!.id);
    await expect(restaurar(db, prodEditar, lote)).rejects.toBeInstanceOf(AcessoNegado);
    const lista = await listarLixeira(db, prodEditar).catch((e) => {
      if (e instanceof AcessoNegado) return [];
      throw e;
    });
    expect(lista.some((i) => i.tipo === 'pessoa')).toBe(false);
    expect((await listarLixeira(db, dono)).some((i) => i.lote === lote)).toBe(true);
    await restaurar(db, dono, lote);
  });
});
