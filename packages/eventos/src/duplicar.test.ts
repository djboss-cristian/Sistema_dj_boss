import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { criarFuncao, criarPessoa, criarUsuario, carregarAcesso, definirPermissao, AcessoNegado, type Acesso } from '@djboss/core';
import { evento, eventoEquipe, eventoParcela, lancamento, pessoa, usuario } from '@djboss/db/schema';
import { hojeEmSaoPaulo, somarDias } from '@djboss/financeiro';
import { adicionarEquipe, criarEvento, definirParcelas, duplicarEvento, equipeDoShow } from './eventos';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

// Dados fictícios.
let c: Awaited<ReturnType<typeof montarCenario>>;
let luz: string;
let som: string;
let vendedor: Acesso;

const linhaEvento = async (id: string) => (await c.db.select().from(evento).where(eq(evento.id, id)))[0]!;
const lancamentosDo = (id: string) => c.db.select().from(lancamento).where(eq(lancamento.eventoId, id));
const equipeCrua = (id: string) => c.db.select().from(eventoEquipe).where(eq(eventoEquipe.eventoId, id));

beforeAll(async () => {
  c = await montarCenario();
  const funcao = await criarFuncao(c.db, c.dono, 'Iluminador', 35000);
  luz = await criarPessoa(c.db, c.dono, { nomeCompleto: 'Luz Exemplo da Silva', nomeArtistico: 'Luz Exemplo', funcaoId: funcao });
  som = await criarPessoa(c.db, c.dono, { nomeCompleto: 'Som Exemplo da Silva', funcaoId: funcao });
  await definirPermissao(c.db, c.dono, c.vendedor.usuarioId, 'eventos', 'editar');
  vendedor = await carregarAcesso(c.db, c.vendedor.usuarioId);
});
afterAll(() => c.fechar());

const hoje = () => hojeEmSaoPaulo();
// Datas do novo show sempre no futuro (relativas a hoje), para o teste não envelhecer.
const distante = () => somarDias(hoje(), 60);

describe('duplicar show', () => {
  it('a cópia mantém os dados, vira reserva com prazo em 7 dias e não traz lançamentos', async () => {
    const origem = await criarEvento(c.db, c.dono, {
      ...SHOW_VERDE,
      nome: 'Show de origem',
      local: 'Casa Exemplo',
      ajudaCustoCentavos: 100000,
      comissaoBp: 1500,
      observacoes: 'Observação que não vai',
    });
    await definirParcelas(c.db, c.dono, origem, [
      { vencimento: '2027-02-01', valorCentavos: 400000 },
      { vencimento: '2027-03-01', valorCentavos: 600000 },
    ]);
    await adicionarEquipe(c.db, c.dono, origem, { pessoaId: luz, funcao: 'Iluminador', valorCentavos: 40000 });
    await adicionarEquipe(c.db, c.dono, origem, { nome: 'Roadie Livre', funcao: 'Roadie' });
    expect((await lancamentosDo(origem)).length).toBeGreaterThan(0);

    const id = await duplicarEvento(c.db, c.dono, origem, distante());
    const novo = await linhaEvento(id);
    expect(id).not.toBe(origem);
    expect(novo).toMatchObject({
      nome: 'Show de origem',
      data: distante(),
      local: 'Casa Exemplo',
      cidade: 'Cidade Exemplo',
      uf: 'SP',
      contratante: 'Contratante Fictício',
      cacheCentavos: 1000000,
      ajudaCustoCentavos: 100000,
      comissaoBp: 1500,
      status: 'amarelo',
      prazoReserva: somarDias(hoje(), 7),
      origem: 'manual',
      systemOneId: null,
      semFinanceiro: false,
      observacoes: null,
    });
    expect(await lancamentosDo(id)).toEqual([]);
    expect(await c.db.select().from(eventoParcela).where(eq(eventoParcela.eventoId, id))).toEqual([]);

    const equipe = await equipeCrua(id);
    expect(equipe.map((m) => [m.pessoaId, m.nome, m.funcao, m.valorCentavos, m.lancamentoId]).sort()).toEqual(
      [
        [luz, null, 'Iluminador', 40000, null],
        [null, 'Roadie Livre', 'Roadie', null, null],
      ].sort(),
    );
    // O valor copiado fica pendente para o financeiro lançar.
    const visao = await equipeDoShow(c.db, c.dono, id);
    expect(visao.find((m) => m.pessoaId === luz)).toMatchObject({ status: 'pendente', valorCentavos: 40000 });

    // O show de origem não muda.
    expect((await equipeCrua(origem)).find((m) => m.pessoaId === luz)!.lancamentoId).not.toBeNull();
    expect((await linhaEvento(origem)).status).toBe('verde');
  });

  it('sem Financeiro, a equipe vem sem valor e a comissão volta à padrão', async () => {
    const origem = await criarEvento(c.db, c.dono, {
      ...SHOW_VERDE,
      nome: 'Show do vendedor',
      data: '2027-04-10',
      vendedorId: vendedor.usuarioId,
      comissaoBp: 1500,
    });
    await adicionarEquipe(c.db, c.dono, origem, { pessoaId: luz, funcao: 'Iluminador', valorCentavos: 40000 });

    const id = await duplicarEvento(c.db, vendedor, origem, distante());
    const novo = await linhaEvento(id);
    expect(novo).toMatchObject({ vendedorId: vendedor.usuarioId, cacheCentavos: 1000000, comissaoBp: 2000, status: 'amarelo' });
    const equipe = await equipeCrua(id);
    expect(equipe).toHaveLength(1);
    expect(equipe[0]).toMatchObject({ pessoaId: luz, funcao: 'Iluminador', valorCentavos: null, lancamentoId: null });
    expect(await lancamentosDo(id)).toEqual([]);
  });

  it('o vendedor não duplica show fora da carteira dele', async () => {
    const alheio = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show alheio', data: '2027-05-01', vendedorId: c.vendedor2.usuarioId });
    await expect(duplicarEvento(c.db, vendedor, alheio, distante())).rejects.toThrow(/não encontrado/i);
    const antes = await c.db.select().from(evento).where(and(eq(evento.nome, 'Show alheio')));
    expect(antes).toHaveLength(1);
  });

  it('exige permissão para criar show', async () => {
    const origem = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show só leitura', data: '2027-05-08' });
    await expect(duplicarEvento(c.db, c.leitor, origem, distante())).rejects.toThrow(AcessoNegado);
  });

  it('a nova data é obrigatória e vem como AAAA-MM-DD', async () => {
    const origem = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show da data', data: '2027-05-15' });
    await expect(duplicarEvento(c.db, c.dono, origem, '')).rejects.toThrow('Informe a data do novo show.');
    await expect(duplicarEvento(c.db, c.dono, origem, '12/11/2027')).rejects.toThrow('Informe a data do novo show.');
  });

  it('o prazo da reserva nunca passa da nova data; data passada é recusada; hoje vale', async () => {
    const origem = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show do prazo', data: '2027-05-29' });
    const perto = await duplicarEvento(c.db, c.dono, origem, somarDias(hoje(), 3));
    expect((await linhaEvento(perto)).prazoReserva).toBe(somarDias(hoje(), 3));
    const hojeId = await duplicarEvento(c.db, c.dono, origem, hoje());
    expect((await linhaEvento(hojeId)).prazoReserva).toBe(hoje());
    const longe = await duplicarEvento(c.db, c.dono, origem, somarDias(hoje(), 30));
    expect((await linhaEvento(longe)).prazoReserva).toBe(somarDias(hoje(), 7));
    await expect(duplicarEvento(c.db, c.dono, origem, somarDias(hoje(), -1))).rejects.toThrow('A data do novo show já passou.');
  });

  it('pessoa na lixeira e usuário desligado ficam fora da equipe copiada', async () => {
    const origem = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show da equipe velha', data: '2027-05-22' });
    await adicionarEquipe(c.db, c.dono, origem, { pessoaId: luz, funcao: 'Iluminador' });
    await adicionarEquipe(c.db, c.dono, origem, { pessoaId: som, funcao: 'Iluminador' });
    const outro = await criarUsuario(c.db, c.dono, { nome: 'Saiu Exemplo', email: 'saiu@exemplo.test', papel: 'producao' });
    await adicionarEquipe(c.db, c.dono, origem, { usuarioId: outro, funcao: 'Produtor' });
    await c.db.update(pessoa).set({ apagadoEm: new Date() }).where(eq(pessoa.id, som));
    await c.db.update(usuario).set({ ativo: false }).where(eq(usuario.id, outro));

    const id = await duplicarEvento(c.db, c.dono, origem, distante());
    expect((await equipeCrua(id)).map((m) => m.pessoaId)).toEqual([luz]);
  });
});
