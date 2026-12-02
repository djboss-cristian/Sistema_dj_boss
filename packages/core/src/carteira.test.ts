import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { transferenciaCarteira, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import {
  AcessoNegado,
  buscarClientes,
  carregarAcesso,
  criarCliente,
  criarUsuario,
  listarClientes,
  obterCliente,
  transferirCliente,
  type Acesso,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let bruno: Acesso;
let producao: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db
    .insert(usuario)
    .values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' })
    .returning();
  dono = await carregarAcesso(db, u!.id);
  ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
  bruno = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Bruno Vendas', email: 'bruno@exemplo.test', papel: 'vendedor' }));
  producao = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Carla Produção', email: 'carla@exemplo.test', papel: 'producao' }));

  await criarCliente(db, ana, { nome: 'Casa Exemplo Curitiba' });
  await criarCliente(db, ana, { nome: 'Rodeio Exemplo Londrina' });
  await criarCliente(db, bruno, { nome: 'Clube Exemplo Joinville' });
});
afterAll(() => fechar());

const nomes = (lista: { nome: string }[]) => lista.map((c) => c.nome).sort();

describe('carteira isolada entre vendedores', () => {
  it('vendedor lista só a própria carteira', async () => {
    expect(nomes(await listarClientes(db, ana))).toEqual(['Casa Exemplo Curitiba', 'Rodeio Exemplo Londrina']);
    expect(nomes(await listarClientes(db, bruno))).toEqual(['Clube Exemplo Joinville']);
  });

  it('a busca também respeita a carteira', async () => {
    expect(await buscarClientes(db, bruno, 'Curitiba')).toEqual([]);
    expect(nomes(await buscarClientes(db, ana, 'curitiba'))).toEqual(['Casa Exemplo Curitiba']);
  });

  it('vendedor não abre cliente de outra carteira pelo id', async () => {
    const [deBruno] = await listarClientes(db, bruno);
    expect(await obterCliente(db, ana, deBruno!.id)).toBeNull();
    expect(await obterCliente(db, bruno, deBruno!.id)).not.toBeNull();
  });

  it('administrador vê todas as carteiras', async () => {
    expect(await listarClientes(db, dono)).toHaveLength(3);
  });

  it('quem não tem CRM não vê clientes', async () => {
    await expect(listarClientes(db, producao)).rejects.toThrow(AcessoNegado);
  });

  it('cliente novo entra na carteira de quem cadastrou', async () => {
    const id = await criarCliente(db, bruno, { nome: 'Expo Exemplo Blumenau' });
    const c = await obterCliente(db, dono, id);
    expect(c).toMatchObject({ carteiraVendedorId: bruno.usuarioId, cadastradoPor: bruno.usuarioId });
  });
});

describe('transferência de carteira', () => {
  it('vendedor não transfere cliente', async () => {
    const [c] = await listarClientes(db, ana);
    await expect(transferirCliente(db, ana, c!.id, bruno.usuarioId, 'teste')).rejects.toThrow(AcessoNegado);
  });

  it('administrador transfere, com registro, e o cliente muda de carteira', async () => {
    const alvo = (await listarClientes(db, ana)).find((c) => c.nome === 'Rodeio Exemplo Londrina')!;
    await transferirCliente(db, dono, alvo.id, bruno.usuarioId, 'Ana mudou de região');

    expect(nomes(await listarClientes(db, ana))).not.toContain('Rodeio Exemplo Londrina');
    expect(nomes(await listarClientes(db, bruno))).toContain('Rodeio Exemplo Londrina');

    const [registro] = await db.select().from(transferenciaCarteira).where(eq(transferenciaCarteira.clienteId, alvo.id));
    expect(registro).toMatchObject({
      deVendedorId: ana.usuarioId,
      paraVendedorId: bruno.usuarioId,
      transferidoPor: dono.usuarioId,
      motivo: 'Ana mudou de região',
    });
  });

  it('transferência exige motivo', async () => {
    const [c] = await listarClientes(db, bruno);
    await expect(transferirCliente(db, dono, c!.id, ana.usuarioId, '  ')).rejects.toThrow(/motivo/i);
  });
});
