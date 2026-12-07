import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { apagar, carregarAcesso, criarFuncao, criarPessoa, criarUsuario, definirPermissao, expurgar, type Acesso } from '@djboss/core';
import { mensagemDeErro } from '@djboss/db/teste';
import { categoria, eventoEquipe, lancamento, subcategoria } from '@djboss/db/schema';
import { criarLancamento, definirRateio, garantirSubcategoriaDaFuncao, marcarComoPago } from '@djboss/financeiro';
import { adicionarEquipe, criarEvento, equipeDoShow, lancarValorDaEquipe, obterEvento, removerEquipe } from './eventos';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

// Dados fictícios. Show de sábado 06/03/2027.
let c: Awaited<ReturnType<typeof montarCenario>>;
let iluminador: string;
let luz: string;
let prodEditor: Acesso;

const subDe = async (id: string | null) => (id ? (await c.db.select().from(subcategoria).where(eq(subcategoria.id, id)))[0]! : null);
const lanc = async (id: string) => (await c.db.select().from(lancamento).where(eq(lancamento.id, id)))[0]!;
const linha = async (id: string) => (await c.db.select().from(eventoEquipe).where(eq(eventoEquipe.id, id)))[0]!;

beforeAll(async () => {
  c = await montarCenario();
  iluminador = await criarFuncao(c.db, c.dono, 'Iluminador', 35000);
  await garantirSubcategoriaDaFuncao(c.db, c.dono, 'Iluminador');
  luz = await criarPessoa(c.db, c.dono, { nomeCompleto: 'Luz Exemplo da Silva', nomeArtistico: 'Luz Exemplo', funcaoId: iluminador, pix: 'luz@exemplo.test' });
  // Produção que edita a agenda, sem Financeiro.
  prodEditor = await carregarAcesso(
    c.db,
    await criarUsuario(c.db, c.dono, { nome: 'Prod Editor', email: 'prod.editor@exemplo.test', papel: 'producao' }),
  );
  await definirPermissao(c.db, c.dono, prodEditor.usuarioId, 'eventos', 'editar');
  prodEditor = await carregarAcesso(c.db, prodEditor.usuarioId);
});
afterAll(() => c.fechar());

const novoShow = (nome: string, data = '2027-03-06') => criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome, data });

describe('equipe com valor', () => {
  it('adicionar um iluminador com 40000 cria a despesa prevista ligada', async () => {
    const show = await novoShow('Show com iluminador');
    const id = await adicionarEquipe(c.db, c.dono, show, { pessoaId: luz, funcao: 'Iluminador', valorCentavos: 40000 });
    const e = await linha(id);
    expect(e.pessoaId).toBe(luz);
    expect(e.valorCentavos).toBe(40000);
    expect(e.lancamentoId).not.toBeNull();

    const l = await lanc(e.lancamentoId!);
    expect(l).toMatchObject({
      tipo: 'despesa',
      status: 'previsto',
      valorCentavos: 40000,
      eventoId: show,
      formaPagamento: 'pix',
      vencimento: '2027-03-06',
      caixaId: c.caixas.pj,
      observacoes: 'Pix: luz@exemplo.test',
      origemEvento: null,
    });
    // Categoria Equipe, subcategoria = função.
    expect(l.categoriaId).toBe(c.cat('Equipe'));
    expect((await subDe(l.subcategoriaId))!.nome).toBe('Iluminador');

    const lista = await equipeDoShow(c.db, c.dono, show);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id, origem: 'equipe', nome: 'Luz Exemplo', funcao: 'Iluminador', valorCentavos: 40000, status: 'previsto' });
  });

  it('pessoa sem pix: a despesa sai sem observação; função sem cadastro cai em "Equipe do show"', async () => {
    const show = await novoShow('Show do roadie');
    const id = await adicionarEquipe(c.db, c.dono, show, { nome: 'Roadie Avulso', funcao: 'Ajudante de palco', valorCentavos: 15000 });
    const l = await lanc((await linha(id)).lancamentoId!);
    expect(l.observacoes).toBeNull();
    expect((await subDe(l.subcategoriaId))!.nome).toBe('Equipe do show');
  });

  it('uma despesa "Equipe do show" lançada no financeiro aparece em equipeDoShow', async () => {
    const show = await novoShow('Show com despesa do financeiro');
    const outro = await novoShow('Outro show do fim de semana', '2027-03-07');
    const doShow = (await c.db.select().from(subcategoria).where(eq(subcategoria.nome, 'Equipe do show')))[0]!.id;
    const direto = (
      await criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: 'Técnico de som (exemplo)',
        categoriaId: c.cat('Equipe'),
        subcategoriaId: doShow,
        valorCentavos: 25000,
        vencimento: '2027-03-06',
        caixaId: c.caixas.pj,
        formaPagamento: 'pix',
        eventoId: show,
      })
    ).ids[0]!;
    // Dividida entre os dois shows: entra só a parte deste.
    const dividida = (
      await criarLancamento(c.db, c.financeiro, {
        tipo: 'despesa',
        descricao: 'Motorista do fim de semana (exemplo)',
        categoriaId: c.cat('Equipe'),
        subcategoriaId: doShow,
        valorCentavos: 30000,
        vencimento: '2027-03-06',
        caixaId: c.caixas.pj,
        formaPagamento: 'pix',
      })
    ).ids[0]!;
    await definirRateio(c.db, c.financeiro, dividida, [{ eventoId: show }, { eventoId: outro }], 'igual');
    // Outra categoria (Logística) não é equipe.
    await criarLancamento(c.db, c.financeiro, {
      tipo: 'despesa',
      descricao: 'Combustível (exemplo)',
      categoriaId: c.cat('Logística'),
      valorCentavos: 9000,
      vencimento: '2027-03-06',
      caixaId: c.caixas.pj,
      formaPagamento: 'pix',
      eventoId: show,
    });
    // A que já tem equipe ligada não aparece duas vezes.
    const comEquipe = await adicionarEquipe(c.db, c.dono, show, { pessoaId: luz, funcao: 'Iluminador', valorCentavos: 40000 });

    const lista = await equipeDoShow(c.db, c.dono, show);
    expect(lista.map((x) => [x.origem, x.nome, x.valorCentavos])).toEqual([
      ['equipe', 'Luz Exemplo', 40000],
      ['financeiro', 'Técnico de som (exemplo)', 25000],
      ['financeiro', 'Motorista do fim de semana (exemplo)', 15000],
    ]);
    expect(lista.find((x) => x.lancamentoId === direto)).toMatchObject({ id: null, funcao: 'Equipe do show', status: 'previsto' });
    const ligado = (await linha(comEquipe)).lancamentoId;
    expect(lista.filter((x) => x.lancamentoId === ligado)).toHaveLength(1);
    expect((await equipeDoShow(c.db, c.dono, outro)).map((x) => x.valorCentavos)).toEqual([15000]);

    // Cancelada ou na lixeira: sai.
    await apagar(c.db, c.financeiro, 'lancamento', direto);
    expect((await equipeDoShow(c.db, c.dono, show)).some((x) => x.lancamentoId === direto)).toBe(false);

    // Quem não vê o Financeiro não vê as despesas nem os valores.
    for (const a of [prodEditor]) {
      await adicionarEquipe(c.db, c.dono, show, { usuarioId: a.usuarioId, funcao: 'Produção' });
      const dela = await equipeDoShow(c.db, a, show);
      expect(dela.every((x) => x.origem === 'equipe' && x.valorCentavos == null && x.status == null)).toBe(true);
    }
  });

  it('remover cancela a despesa prevista', async () => {
    const show = await novoShow('Show que perde o iluminador');
    const id = await adicionarEquipe(c.db, c.dono, show, { pessoaId: luz, funcao: 'Iluminador', valorCentavos: 40000 });
    const lancamentoId = (await linha(id)).lancamentoId!;
    await removerEquipe(c.db, c.dono, id);
    expect(await c.db.select().from(eventoEquipe).where(eq(eventoEquipe.id, id))).toHaveLength(0);
    const l = await lanc(lancamentoId);
    expect(l.status).toBe('cancelado');
    expect(l.motivoCancelamento).toMatch(/equipe/i);
  });

  it('já pago: remover é recusado e o pagamento fica', async () => {
    const show = await novoShow('Show já pago');
    const id = await adicionarEquipe(c.db, c.dono, show, { pessoaId: luz, funcao: 'Iluminador', valorCentavos: 40000 });
    const lancamentoId = (await linha(id)).lancamentoId!;
    await marcarComoPago(c.db, c.dono, lancamentoId, { dataPagamento: '2027-03-06' });
    await expect(removerEquipe(c.db, c.dono, id)).rejects.toThrow('Essa pessoa já foi paga. Cancele o pagamento antes.');
    expect((await lanc(lancamentoId)).status).toBe('pago');
    expect((await equipeDoShow(c.db, c.dono, show))[0]!.status).toBe('pago');
  });

  it('uma pessoa de Produção sem Financeiro adiciona sem valor', async () => {
    const show = await novoShow('Show da produção');
    await adicionarEquipe(c.db, c.dono, show, { usuarioId: prodEditor.usuarioId, funcao: 'Produção' });
    const antes = (await c.db.select().from(lancamento).where(eq(lancamento.eventoId, show))).length;
    const id = await adicionarEquipe(c.db, prodEditor, show, { pessoaId: luz, funcao: 'Iluminador', valorCentavos: 40000 });
    const e = await linha(id);
    expect(e.lancamentoId).toBeNull();
    expect((await c.db.select().from(lancamento).where(eq(lancamento.eventoId, show))).length).toBe(antes);

    // Ela não vê o valor; o administrador vê "Valor pendente" e lança.
    expect((await equipeDoShow(c.db, prodEditor, show)).find((x) => x.id === id)).toMatchObject({ valorCentavos: null, status: null });
    expect((await equipeDoShow(c.db, c.dono, show)).find((x) => x.id === id)).toMatchObject({ valorCentavos: 40000, status: 'pendente' });
    await expect(lancarValorDaEquipe(c.db, prodEditor, id, 40000)).rejects.toThrow();
    await lancarValorDaEquipe(c.db, c.dono, id, 40000);
    const l = await lanc((await linha(id)).lancamentoId!);
    expect(l).toMatchObject({ status: 'previsto', valorCentavos: 40000, eventoId: show, observacoes: 'Pix: luz@exemplo.test' });
    expect((await equipeDoShow(c.db, c.dono, show)).find((x) => x.id === id)!.status).toBe('previsto');
    // Ela remove: a despesa prevista é cancelada mesmo sem Financeiro.
    await removerEquipe(c.db, prodEditor, id);
    expect((await lanc(l.id)).status).toBe('cancelado');
  });

  it('o vendedor não vê valores da equipe', async () => {
    const show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show do vendedor', vendedorId: c.vendedor.usuarioId });
    await adicionarEquipe(c.db, c.dono, show, { pessoaId: luz, funcao: 'Iluminador', valorCentavos: 40000 });
    const lista = await equipeDoShow(c.db, c.vendedor, show);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ valorCentavos: null, status: null, lancamentoId: null });
  });

  it('exatamente um entre usuário, pessoa e nome', async () => {
    const show = await novoShow('Show da regra');
    await expect(adicionarEquipe(c.db, c.dono, show, { pessoaId: luz, nome: 'Outro', funcao: 'Iluminador' })).rejects.toThrow(/um dos/);
    expect(
      await mensagemDeErro(c.db.insert(eventoEquipe).values({ eventoId: show, pessoaId: luz, nome: 'Duplo', funcao: 'X' })),
    ).toMatch(/evento_equipe_pessoa/);
    await adicionarEquipe(c.db, c.dono, show, { pessoaId: luz, funcao: 'Iluminador' });
    await expect(adicionarEquipe(c.db, c.dono, show, { pessoaId: luz, funcao: 'Iluminador' })).rejects.toThrow(/já está/);
  });
});

describe('equipe e lixeira de pessoas', () => {
  it('a pessoa apagada continua com o nome na equipe; não apaga quem está num show futuro', async () => {
    const p = await criarPessoa(c.db, c.dono, { nomeCompleto: 'Fumaça Exemplo', funcaoId: iluminador });
    const passado = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show passado', data: '2020-01-04' });
    const futuro = await novoShow('Show futuro da fumaça', '2099-01-03');
    const nofuturo = await adicionarEquipe(c.db, c.dono, futuro, { pessoaId: p, funcao: 'Iluminador' });
    await expect(apagar(c.db, c.dono, 'pessoa', p)).rejects.toThrow(/show/);
    await removerEquipe(c.db, c.dono, nofuturo);

    await adicionarEquipe(c.db, c.dono, passado, { pessoaId: p, funcao: 'Iluminador' });
    const { lote } = await apagar(c.db, c.dono, 'pessoa', p);
    expect((await obterEvento(c.db, c.dono, passado)).equipe.map((x) => x.nome)).toEqual(['Fumaça Exemplo']);
    expect((await equipeDoShow(c.db, c.dono, passado)).map((x) => x.nome)).toEqual(['Fumaça Exemplo']);

    // Expurgo (LGPD): a ficha sai, a equipe do show fica com o nome.
    await expurgar(c.db, c.dono, lote);
    expect((await equipeDoShow(c.db, c.dono, passado)).map((x) => [x.nome, x.pessoaId])).toEqual([['Fumaça Exemplo', null]]);
  });

  it('a despesa da equipe expurgada da lixeira solta a ligação', async () => {
    const show = await novoShow('Show da despesa expurgada');
    const id = await adicionarEquipe(c.db, c.dono, show, { nome: 'Avulso Exemplo', funcao: 'Roadie', valorCentavos: 12000 });
    const lancamentoId = (await linha(id)).lancamentoId!;
    const { lote } = await apagar(c.db, c.financeiro, 'lancamento', lancamentoId);
    expect((await equipeDoShow(c.db, c.dono, show))[0]!.status).toBe('pendente');
    await expurgar(c.db, c.dono, lote);
    expect((await linha(id)).lancamentoId).toBeNull();
  });
});

describe('função vira subcategoria de Equipe', () => {
  it('garante a subcategoria ativa e não duplica', async () => {
    const equipe = c.cat('Equipe');
    await garantirSubcategoriaDaFuncao(c.db, c.dono, 'Iluminador');
    await garantirSubcategoriaDaFuncao(c.db, c.dono, 'iluminador');
    const subs = await c.db.select().from(subcategoria).where(eq(subcategoria.categoriaId, equipe));
    expect(subs.filter((s) => s.nome.toLowerCase() === 'iluminador')).toHaveLength(1);
    // Arquivada: volta a ficar ativa.
    await c.db.update(subcategoria).set({ ativo: false }).where(eq(subcategoria.nome, 'Iluminador'));
    await garantirSubcategoriaDaFuncao(c.db, c.dono, 'Iluminador');
    expect((await c.db.select().from(subcategoria).where(eq(subcategoria.nome, 'Iluminador')))[0]!.ativo).toBe(true);
    // Só quem edita o Financeiro.
    await expect(garantirSubcategoriaDaFuncao(c.db, c.vendedor, 'Roadie')).rejects.toThrow();
    // A categoria Equipe segue sendo do sistema.
    expect((await c.db.select().from(categoria).where(eq(categoria.id, equipe)))[0]!.nome).toBe('Equipe');
  });
});
