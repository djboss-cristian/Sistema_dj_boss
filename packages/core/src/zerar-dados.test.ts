import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { cliente, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { carregarAcesso, criarUsuario, previaZerarDados, zerarDados, type Acesso } from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let vendedor: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  vendedor = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Vend Exemplo', email: 'vend@exemplo.test', papel: 'vendedor' }));
  await db.insert(cliente).values([
    { nome: 'Casa Exemplo A', cadastradoPor: dono.usuarioId, carteiraVendedorId: vendedor.usuarioId },
    { nome: 'Casa Exemplo B', cadastradoPor: dono.usuarioId, carteiraVendedorId: vendedor.usuarioId },
  ]);
});
afterAll(() => fechar());

describe('zerar dados', () => {
  it('só o administrador pode ver a prévia ou zerar', async () => {
    await expect(previaZerarDados(db, vendedor)).rejects.toThrow('Só o administrador pode zerar dados.');
    await expect(zerarDados(db, vendedor, { confirmacao: 'ZERAR' })).rejects.toThrow('Só o administrador pode zerar dados.');
  });

  it('exige a confirmação exata', async () => {
    await expect(zerarDados(db, dono, { confirmacao: 'zerar' })).rejects.toThrow('escreva exatamente ZERAR');
  });

  it('recusa tabela fora do conjunto permitido', async () => {
    await expect(previaZerarDados(db, dono, ['pessoa'])).rejects.toThrow('Tabela não pode ser zerada: pessoa.');
  });

  it('a prévia conta sem apagar', async () => {
    const previa = await previaZerarDados(db, dono, ['cliente']);
    expect(previa).toEqual([{ tabela: 'cliente', registros: 2 }]);
    expect((await previaZerarDados(db, dono, ['cliente']))[0]!.registros).toBe(2);
  });

  it('apaga só o pedido e devolve o total; usuário e pessoa ficam', async () => {
    const r = await zerarDados(db, dono, { confirmacao: 'ZERAR', tabelas: ['cliente'] });
    expect(r).toEqual({ apagados: [{ tabela: 'cliente', registros: 2 }], total: 2 });
    expect((await previaZerarDados(db, dono, ['cliente']))[0]!.registros).toBe(0);
    const usuarios = await db.select().from(usuario);
    expect(usuarios.length).toBe(2);
  });
});
