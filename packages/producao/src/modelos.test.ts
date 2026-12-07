import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { fichaCampo, fichaSecao, ficha } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { criarEvento } from '@djboss/eventos';
import { montarCenario, SHOW_VERDE } from '../../eventos/src/teste-apoio';
import { abrirFicha, usarModelo } from './ficha';
import { arquivarModelo, criarModelo, editarModelo, listarModelos, marcarPadrao, modeloPadrao } from './modelos';

let c: Awaited<ReturnType<typeof montarCenario>>;

beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

async function valorDoCampo(eventoId: string, chave: string): Promise<string | null> {
  const [f] = await c.db.select().from(ficha).where(eq(ficha.eventoId, eventoId));
  const secoes = await c.db.select().from(fichaSecao).where(eq(fichaSecao.fichaId, f!.id));
  const campos = await c.db.select().from(fichaCampo);
  const ids = new Set(secoes.map((s) => s.id));
  return campos.find((x) => ids.has(x.secaoId) && x.chave === chave)?.valor ?? null;
}

describe('modelos de documento', () => {
  it('só o administrador cria, edita, marca padrão e arquiva; ver exige Produção', async () => {
    await expect(criarModelo(c.db, c.producao, { tipo: 'rider_camarim', nome: 'X', conteudo: 'Água' })).rejects.toBeInstanceOf(AcessoNegado);
    await expect(listarModelos(c.db, c.vendedor, 'rider_camarim')).rejects.toBeInstanceOf(AcessoNegado);
    expect(await listarModelos(c.db, c.producao, 'rider_camarim')).toEqual([]);
  });

  it('valida o conteúdo por tipo', async () => {
    await expect(criarModelo(c.db, c.dono, { tipo: 'rider_camarim', nome: 'Vazio', conteudo: '  ' })).rejects.toThrow(/conteúdo|texto/i);
    await expect(criarModelo(c.db, c.dono, { tipo: 'room_list', nome: 'Ruim', conteudo: [{ tipo: 'suite', hospedes: 'X' }] })).rejects.toThrow(/opç/);
    await expect(criarModelo(c.db, c.dono, { tipo: 'flight_list', nome: 'Vazia', conteudo: [] })).rejects.toThrow(/linha/i);
    await expect(criarModelo(c.db, c.dono, { tipo: 'checklist', nome: 'Ruim', conteudo: 'texto' })).rejects.toThrow(/lista/i);
    await expect(criarModelo(c.db, c.dono, { tipo: 'invalido' as never, nome: 'X', conteudo: 'x' })).rejects.toThrow(/tipo/i);
    await expect(criarModelo(c.db, c.dono, { tipo: 'rider_camarim', nome: ' ', conteudo: 'x' })).rejects.toThrow(/nome/i);
  });

  it('marcar outro como padrão desmarca o anterior', async () => {
    const a = await criarModelo(c.db, c.dono, { tipo: 'rider_tecnico', nome: 'Rider clube', conteudo: 'Retorno\nMicrofone', padrao: true });
    const b = await criarModelo(c.db, c.dono, { tipo: 'rider_tecnico', nome: 'Rider festival', conteudo: 'Palco grande' });
    expect(await modeloPadrao(c.db, 'rider_tecnico')).toBe('Retorno\nMicrofone');
    await marcarPadrao(c.db, c.dono, b);
    expect(await modeloPadrao(c.db, 'rider_tecnico')).toBe('Palco grande');
    const lista = await listarModelos(c.db, c.dono, 'rider_tecnico');
    expect(lista.filter((m) => m.padrao).map((m) => m.id)).toEqual([b]);
    expect(lista.find((m) => m.id === a)!.padrao).toBe(false);
  });

  it('o primeiro modelo do tipo já nasce como padrão; editar muda nome e conteúdo', async () => {
    const id = await criarModelo(c.db, c.dono, { tipo: 'rider_efeitos', nome: 'Efeitos básicos', conteudo: 'Fumaça' });
    expect((await listarModelos(c.db, c.dono, 'rider_efeitos'))[0]!.padrao).toBe(true);
    await editarModelo(c.db, c.dono, id, { nome: 'Efeitos', conteudo: 'Fumaça e CO2' });
    const [m] = await listarModelos(c.db, c.dono, 'rider_efeitos');
    expect(m).toMatchObject({ nome: 'Efeitos', conteudo: 'Fumaça e CO2' });
  });

  it('nome repetido no mesmo tipo é recusado com mensagem clara', async () => {
    await criarModelo(c.db, c.dono, { tipo: 'checklist', nome: 'Passagem de som', conteudo: ['Teste de retorno'] });
    await expect(criarModelo(c.db, c.dono, { tipo: 'checklist', nome: 'Passagem de som', conteudo: ['Outro'] })).rejects.toThrow(/já existe/i);
  });

  it('a ficha nova usa o modelo padrão; arquivar o padrão deixa o tipo sem padrão', async () => {
    const quartos = await criarModelo(c.db, c.dono, { tipo: 'room_list', nome: 'Equipe fixa', conteudo: [{ tipo: 'duplo', hospedes: 'Roadie Exemplo' }] });
    const rider = await criarModelo(c.db, c.dono, { tipo: 'rider_camarim', nome: 'Rider clube', conteudo: 'Água sem gás' });
    const show1 = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show Um', vendedorId: c.vendedor.usuarioId });
    await abrirFicha(c.db, c.dono, show1);
    expect(await valorDoCampo(show1, 'rider_camarim')).toBe('Água sem gás');
    expect(JSON.parse((await valorDoCampo(show1, 'quartos_lista'))!)).toEqual([{ tipo: 'duplo', vagas: 2, hospedes: [{ nome: 'Roadie Exemplo' }] }]);

    await arquivarModelo(c.db, c.dono, rider);
    await arquivarModelo(c.db, c.dono, quartos);
    expect(await modeloPadrao(c.db, 'rider_camarim')).toBeNull();
    expect(await modeloPadrao(c.db, 'room_list')).toBeNull();
    expect((await listarModelos(c.db, c.dono, 'rider_camarim'))).toEqual([]);
    const show2 = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show Dois', vendedorId: c.vendedor.usuarioId });
    await abrirFicha(c.db, c.dono, show2);
    expect(await valorDoCampo(show2, 'rider_camarim')).toBeNull();
    expect(await valorDoCampo(show2, 'quartos_lista')).toBeNull();
  });

  it('modelo arquivado não pode virar padrão; arquivado some da lista (a menos que peça)', async () => {
    const id = await criarModelo(c.db, c.dono, { tipo: 'flight_list', nome: 'Equipe', conteudo: [{ nome: 'Artista Exemplo', origem: 'GRU' }] });
    await arquivarModelo(c.db, c.dono, id);
    await expect(marcarPadrao(c.db, c.dono, id)).rejects.toThrow(/arquivado/i);
    expect(await listarModelos(c.db, c.dono, 'flight_list')).toEqual([]);
    expect(await listarModelos(c.db, c.dono, 'flight_list', { incluirArquivados: true })).toHaveLength(1);
  });

  it('"Usar modelo" preenche o campo do show com o modelo escolhido e não liga a ficha ao modelo', async () => {
    const festival = await criarModelo(c.db, c.dono, { tipo: 'rider_efeitos', nome: 'Rider festival', conteudo: 'CO2 e fumaça' });
    const voos = await criarModelo(c.db, c.dono, { tipo: 'flight_list', nome: 'Equipe de voo', conteudo: [{ nome: 'Artista Exemplo', origem: 'GRU' }] });
    const show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show Três', vendedorId: c.vendedor.usuarioId });
    await abrirFicha(c.db, c.dono, show);
    await usarModelo(c.db, c.dono, show, 'tecnica', 'rider_efeitos', festival);
    expect(await valorDoCampo(show, 'rider_efeitos')).toBe('CO2 e fumaça');
    await usarModelo(c.db, c.dono, show, 'transporte', 'voos', voos);
    expect(JSON.parse((await valorDoCampo(show, 'voos'))!)).toEqual([{ nome: 'Artista Exemplo', origem: 'GRU', voo: '', codigo: '', cartao: '' }]);
    await editarModelo(c.db, c.dono, festival, { conteudo: 'Só fumaça' });
    expect(await valorDoCampo(show, 'rider_efeitos')).toBe('CO2 e fumaça');
    // Modelo de outro tipo não serve para o campo.
    await expect(usarModelo(c.db, c.dono, show, 'tecnica', 'rider_camarim', festival)).rejects.toThrow(/modelo/i);
    await expect(usarModelo(c.db, c.vendedor, show, 'tecnica', 'rider_efeitos', festival)).rejects.toBeInstanceOf(AcessoNegado);
  });
});
