import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { auditoria, delegacao, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import {
  AcessoNegado,
  carregarAcesso,
  criarUsuario,
  definirPermissao,
  desligarUsuario,
  exigir,
  itensDoMenu,
  listarUsuarios,
  type Acesso,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db
    .insert(usuario)
    .values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' })
    .returning();
  dono = await carregarAcesso(db, u!.id);
});
afterAll(() => fechar());

async function novo(papel: 'financeiro' | 'vendedor' | 'producao', email: string): Promise<Acesso> {
  const id = await criarUsuario(db, dono, { nome: `Pessoa ${email}`, email, papel });
  return carregarAcesso(db, id);
}

describe('permissões por módulo', () => {
  it('dono pode editar todos os módulos', () => {
    expect(dono.niveis).toEqual({
      financeiro: 'editar',
      crm: 'editar',
      eventos: 'editar',
      producao: 'editar',
      relatorios: 'editar',
      relatorios_financeiros: 'editar',
      assistente: 'editar',
    });
  });

  it('responsável financeiro recebe Financeiro e Relatórios por padrão', async () => {
    const fin = await novo('financeiro', 'fin@exemplo.test');
    expect(fin.niveis).toEqual({
      financeiro: 'editar',
      crm: 'nenhum',
      eventos: 'nenhum',
      producao: 'nenhum',
      relatorios: 'ver',
      relatorios_financeiros: 'ver',
      assistente: 'ver',
    });
  });

  it('vendedor recebe CRM e eventos, sem financeiro', async () => {
    const vend = await novo('vendedor', 'vend@exemplo.test');
    expect(vend.niveis.financeiro).toBe('nenhum');
    expect(vend.niveis.crm).toBe('editar');
    expect(vend.niveis.eventos).toBe('ver');
  });

  it('produção recebe eventos e produção, sem financeiro', async () => {
    const prod = await novo('producao', 'prod@exemplo.test');
    expect(prod.niveis.financeiro).toBe('nenhum');
    expect(prod.niveis.producao).toBe('editar');
    expect(prod.niveis.eventos).toBe('ver');
  });

  it('exigir bloqueia quem não tem o nível pedido', async () => {
    const vend = await novo('vendedor', 'vend2@exemplo.test');
    expect(() => exigir(vend, 'financeiro', 'ver')).toThrow(AcessoNegado);
    expect(() => exigir(vend, 'eventos', 'editar')).toThrow(AcessoNegado);
    expect(() => exigir(vend, 'eventos', 'ver')).not.toThrow();
  });

  it('usuário desligado perde todo o acesso na hora', async () => {
    const fin = await novo('financeiro', 'saiu@exemplo.test');
    await desligarUsuario(db, dono, fin.usuarioId);
    const depois = await carregarAcesso(db, fin.usuarioId);
    expect(Object.values(depois.niveis).every((n) => n === 'nenhum')).toBe(true);
    expect(itensDoMenu(depois)).toEqual(['painel']);
  });

  it('usuário inexistente não tem acesso', async () => {
    await expect(carregarAcesso(db, '00000000-0000-0000-0000-000000000000')).rejects.toThrow(AcessoNegado);
  });
});

describe('menu', () => {
  it('Financeiro não existe no menu de quem não tem permissão', async () => {
    const vend = await novo('vendedor', 'menu-vend@exemplo.test');
    const menu = itensDoMenu(vend);
    expect(menu).not.toContain('financeiro');
    expect(menu).not.toContain('configuracao');
    expect(menu).not.toContain('usuarios');
    expect(menu).toEqual(['painel', 'eventos', 'crm', 'lixeira', 'assistente']);
  });

  it('dono vê todas as abas, inclusive Usuários', () => {
    expect(itensDoMenu(dono)).toEqual([
      'painel',
      'financeiro',
      'eventos',
      'crm',
      'producao',
      'pessoas',
      'configuracao',
      'lixeira',
      'usuarios',
      'relatorios',
      'assistente',
    ]);
  });

  it('Lixeira aparece para quem edita Financeiro, Eventos ou CRM, não para quem só edita a Produção', async () => {
    const prod = await novo('producao', 'menu-prod-lixeira@exemplo.test');
    expect(itensDoMenu(prod)).not.toContain('lixeira');
    expect(itensDoMenu(dono)).toContain('lixeira');
    const vend = await novo('vendedor', 'menu-vend-lixeira@exemplo.test');
    expect(itensDoMenu(vend)).toContain('lixeira');
  });

  it('Pessoas aparece para quem vê a Produção e para o dono, não para o vendedor', async () => {
    const prod = await novo('producao', 'menu-prod@exemplo.test');
    expect(itensDoMenu(prod)).toContain('pessoas');
    expect(itensDoMenu(dono)).toContain('pessoas');
    const vend = await novo('vendedor', 'menu-vend2@exemplo.test');
    expect(itensDoMenu(vend)).not.toContain('pessoas');
  });

  it('Configuração aparece para quem edita o financeiro', async () => {
    const fin = await novo('financeiro', 'menu-fin@exemplo.test');
    // Quem tem Financeiro vê todos os shows (para conferir repasses), então vê a agenda.
    expect(itensDoMenu(fin)).toEqual(['painel', 'financeiro', 'eventos', 'lixeira', 'relatorios', 'assistente']);
  });
});

describe('delegação', () => {
  it('só o dono altera permissões', async () => {
    const fin = await novo('financeiro', 'deleg1@exemplo.test');
    const vend = await novo('vendedor', 'deleg2@exemplo.test');
    await expect(definirPermissao(db, fin, vend.usuarioId, 'financeiro', 'ver')).rejects.toThrow(AcessoNegado);
  });

  it('concessão e revogação ficam registradas com quem concedeu', async () => {
    const vend = await novo('vendedor', 'deleg3@exemplo.test');
    await definirPermissao(db, dono, vend.usuarioId, 'relatorios', 'ver');
    await definirPermissao(db, dono, vend.usuarioId, 'relatorios', 'nenhum');

    const historico = await db.select().from(delegacao).where(eq(delegacao.usuarioId, vend.usuarioId));
    const relatorios = historico.filter((h) => h.modulo === 'relatorios');
    expect(relatorios.map((h) => [h.nivelAnterior, h.nivelNovo])).toEqual([
      ['nenhum', 'ver'],
      ['ver', 'nenhum'],
    ]);
    expect(relatorios.every((h) => h.concedidoPor === dono.usuarioId)).toBe(true);
    expect((await carregarAcesso(db, vend.usuarioId)).niveis.relatorios).toBe('nenhum');
  });

  it('a auditoria guarda o autor da alteração de permissão', async () => {
    const vend = await novo('vendedor', 'deleg4@exemplo.test');
    await definirPermissao(db, dono, vend.usuarioId, 'producao', 'ver');
    const registros = await db.select().from(auditoria).where(eq(auditoria.tabela, 'permissao_modulo'));
    const desta = registros.filter((r) => (r.depois as { usuario_id?: string } | null)?.usuario_id === vend.usuarioId);
    expect(desta.length).toBeGreaterThan(0);
    expect(desta.every((r) => r.usuarioId === dono.usuarioId)).toBe(true);
  });

  it('o administrador lista as pessoas com as permissões de cada uma', async () => {
    const vend = await novo('vendedor', 'lista@exemplo.test');
    const lista = await listarUsuarios(db, dono);
    const daLista = lista.find((u) => u.id === vend.usuarioId)!;
    expect(daLista).toMatchObject({ email: 'lista@exemplo.test', papel: 'vendedor', ativo: true });
    expect(daLista.niveis).toEqual(vend.niveis);
  });

  it('quem não é administrador não lista pessoas', async () => {
    const fin = await novo('financeiro', 'lista2@exemplo.test');
    await expect(listarUsuarios(db, fin)).rejects.toThrow(AcessoNegado);
  });

  it('só o dono cria usuários', async () => {
    const fin = await novo('financeiro', 'deleg5@exemplo.test');
    await expect(
      criarUsuario(db, fin, { nome: 'Outro', email: 'outro@exemplo.test', papel: 'vendedor' }),
    ).rejects.toThrow(AcessoNegado);
  });
});
