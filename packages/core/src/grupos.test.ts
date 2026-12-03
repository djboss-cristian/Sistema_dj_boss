import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import {
  AcessoNegado,
  arquivarFuncao,
  arquivarGrupo,
  carregarAcesso,
  criarFuncao,
  criarGrupo,
  criarPessoa,
  criarUsuario,
  editarFuncao,
  listarFuncoes,
  listarGrupos,
  moverGrupo,
  renomearGrupo,
  type Acesso,
} from './index';

describe('grupos e funções', () => {
  let db: Db;
  let fechar: () => Promise<void>;
  let admin: Acesso;
  let prodVer: Acesso;
  let vendedor: Acesso;

  beforeAll(async () => {
    ({ db, fechar } = await criarBancoDeTeste());
    const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
    admin = await carregarAcesso(db, u!.id);
    const ver = carregarAcesso(db, await criarUsuario(db, admin, { nome: 'P Ver', email: 've@exemplo.test', papel: 'producao' }));
    const v = await ver;
    prodVer = { ...v, niveis: { ...v.niveis, producao: 'ver' } };
    vendedor = await carregarAcesso(db, await criarUsuario(db, admin, { nome: 'Vende', email: 'vende@exemplo.test', papel: 'vendedor' }));
  });
  afterAll(() => fechar());

  it('cria, renomeia e reordena grupos', async () => {
    const a = await criarGrupo(db, admin, 'Banda');
    const b = await criarGrupo(db, admin, 'Técnica');
    const c = await criarGrupo(db, admin, 'Apoio');
    expect((await listarGrupos(db, admin)).map((g) => g.nome)).toEqual(['Banda', 'Técnica', 'Apoio']);
    await renomearGrupo(db, admin, b, 'Equipe técnica');
    await moverGrupo(db, admin, c, 'subir');
    expect((await listarGrupos(db, admin)).map((g) => g.nome)).toEqual(['Banda', 'Apoio', 'Equipe técnica']);
    await moverGrupo(db, admin, a, 'subir'); // borda: sem efeito
    await moverGrupo(db, admin, a, 'descer');
    expect((await listarGrupos(db, admin)).map((g) => g.nome)).toEqual(['Apoio', 'Banda', 'Equipe técnica']);
  });

  it('rejeita grupo repetido e id desconhecido', async () => {
    await expect(criarGrupo(db, admin, ' banda ')).rejects.toThrow('Esse grupo já existe');
    await expect(renomearGrupo(db, admin, '00000000-0000-0000-0000-000000000000', 'X')).rejects.toThrow('Grupo não encontrado.');
  });

  it('arquivar grupo com pessoa dá erro; vazio arquiva', async () => {
    const g = await criarGrupo(db, admin, 'Com gente');
    await criarPessoa(db, admin, { nomeCompleto: 'Fulano Grupo', grupoId: g });
    await expect(arquivarGrupo(db, admin, g)).rejects.toThrow('Mova as pessoas antes');
    const vazio = await criarGrupo(db, admin, 'Vazio');
    await arquivarGrupo(db, admin, vazio);
    expect((await listarGrupos(db, admin)).map((x) => x.nome)).not.toContain('Vazio');
  });

  it('funções: cria, edita, arquiva e rejeita nome repetido', async () => {
    const id = await criarFuncao(db, admin, 'Baterista', 15000);
    await expect(criarFuncao(db, admin, 'baterista')).rejects.toThrow('Essa função já existe');
    const outra = await criarFuncao(db, admin, 'Técnico de som');
    await expect(editarFuncao(db, admin, outra, { nome: 'BATERISTA' })).rejects.toThrow('Essa função já existe');
    await editarFuncao(db, admin, id, { valorPadraoCentavos: 20000 });
    await editarFuncao(db, admin, outra, { nome: 'Técnico de áudio' });
    const lista = await listarFuncoes(db, admin);
    expect(lista.map((f) => f.nome)).toEqual(['Baterista', 'Técnico de áudio']);
    expect(lista[0]!.valorPadraoCentavos).toBe(20000);
    await arquivarFuncao(db, admin, id);
    expect((await listarFuncoes(db, admin)).map((f) => f.nome)).toEqual(['Técnico de áudio']);
    await expect(arquivarFuncao(db, admin, '00000000-0000-0000-0000-000000000000')).rejects.toThrow('Função não encontrada.');
  });

  it('controle de acesso', async () => {
    await expect(criarGrupo(db, prodVer, 'Nao')).rejects.toBeInstanceOf(AcessoNegado);
    await expect(criarFuncao(db, prodVer, 'Nao')).rejects.toBeInstanceOf(AcessoNegado);
    await expect(listarGrupos(db, vendedor)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(listarFuncoes(db, vendedor)).rejects.toBeInstanceOf(AcessoNegado);
    expect(await listarGrupos(db, prodVer)).toBeDefined();
    expect(await listarFuncoes(db, prodVer)).toBeDefined();
  });
});
