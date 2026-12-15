import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { delegacao, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import {
  AcessoNegado,
  MODULOS,
  NOMES_MODULO,
  ajustarPermissao,
  aplicarPerfil,
  carregarAcesso,
  criarPerfil,
  criarUsuario,
  definirPermissao,
  editarPerfil,
  itensDoMenu,
  listarPerfis,
  podeVerRelatorioFinanceiro,
  tem,
  type Acesso,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
});
afterAll(() => fechar());

async function novo(papel: 'financeiro' | 'vendedor' | 'producao', email: string): Promise<string> {
  return criarUsuario(db, dono, { nome: `Pessoa ${email}`, email, papel });
}

const soNenhum = () => Object.fromEntries(MODULOS.map((m) => [m, 'nenhum']));

describe('módulos', () => {
  it('Relatórios financeiros é um módulo próprio, com nomes novos', () => {
    expect(MODULOS).toContain('relatorios_financeiros');
    expect(NOMES_MODULO.relatorios).toBe('Relatórios comerciais');
    expect(NOMES_MODULO.relatorios_financeiros).toBe('Relatórios financeiros');
    expect(NOMES_MODULO.eventos).toBe('Agenda');
  });
});

describe('perfis de acesso', () => {
  it('a migração cria os perfis Financeiro, Vendedor e Produção', async () => {
    const perfis = await listarPerfis(db, dono);
    const porNome = Object.fromEntries(perfis.map((p) => [p.nome, p]));
    expect(porNome['Financeiro']).toMatchObject({ base: 'financeiro' });
    expect(porNome['Financeiro']!.niveis).toMatchObject({
      financeiro: 'editar',
      relatorios: 'ver',
      relatorios_financeiros: 'ver',
    });
    expect(porNome['Vendedor']!.niveis).toMatchObject({
      crm: 'editar',
      financeiro: 'nenhum',
      relatorios_financeiros: 'nenhum',
    });
    expect(porNome['Produção']!.niveis).toMatchObject({
      producao: 'editar',
      eventos: 'ver',
    });
  });

  it('pessoa nova fica ligada ao perfil do papel', async () => {
    const id = await novo('financeiro', 'fin-perfil@exemplo.test');
    const [u] = await db.select().from(usuario).where(eq(usuario.id, id));
    const fin = (await listarPerfis(db, dono)).find((p) => p.nome === 'Financeiro')!;
    expect(u!.perfilId).toBe(fin.id);
    expect(u!.permissoesAjustadas).toBe(false);
    expect((await carregarAcesso(db, id)).niveis.relatorios_financeiros).toBe('ver');
  });

  it('perfil "Filmmaker" (base produção, só Produção ver) aplicado: o acesso tem só Produção ver', async () => {
    const perfilId = await criarPerfil(db, dono, {
      nome: 'Filmmaker',
      base: 'producao',
      niveis: { producao: 'ver' },
    });
    const id = await novo('producao', 'filmmaker@exemplo.test');
    await aplicarPerfil(db, dono, id, perfilId);
    const a = await carregarAcesso(db, id);
    expect(a.niveis).toEqual({ ...soNenhum(), producao: 'ver' });
    const [u] = await db.select().from(usuario).where(eq(usuario.id, id));
    expect(u!.perfilId).toBe(perfilId);
    // O histórico registra o que o perfil tirou.
    const hist = await db
      .select()
      .from(delegacao)
      .where(and(eq(delegacao.usuarioId, id), eq(delegacao.modulo, 'eventos')));
    expect(hist.at(-1)).toMatchObject({
      nivelAnterior: 'ver',
      nivelNovo: 'nenhum',
      concedidoPor: dono.usuarioId,
    });
  });

  it('editar o perfil muda quem não foi ajustado e preserva quem foi', async () => {
    const perfilId = await criarPerfil(db, dono, {
      nome: 'Técnico de som',
      base: 'producao',
      niveis: { eventos: 'ver' },
    });
    const comum = await novo('producao', 'som1@exemplo.test');
    const ajustado = await novo('producao', 'som2@exemplo.test');
    await aplicarPerfil(db, dono, comum, perfilId);
    await aplicarPerfil(db, dono, ajustado, perfilId);
    await ajustarPermissao(db, dono, ajustado, 'assistente', 'ver');

    await editarPerfil(db, dono, perfilId, {
      niveis: { eventos: 'ver', producao: 'ver' },
    });

    expect((await carregarAcesso(db, comum)).niveis).toEqual({
      ...soNenhum(),
      eventos: 'ver',
      producao: 'ver',
    });
    expect((await carregarAcesso(db, ajustado)).niveis).toEqual({
      ...soNenhum(),
      eventos: 'ver',
      assistente: 'ver',
    });
    const [u] = await db.select().from(usuario).where(eq(usuario.id, ajustado));
    expect(u!.permissoesAjustadas).toBe(true);
    const hist = await db
      .select()
      .from(delegacao)
      .where(and(eq(delegacao.usuarioId, comum), eq(delegacao.modulo, 'producao')));
    expect(hist.at(-1)).toMatchObject({
      nivelAnterior: 'nenhum',
      nivelNovo: 'ver',
      concedidoPor: dono.usuarioId,
    });

    // Aplicar o perfil de novo desfaz o ajuste.
    await aplicarPerfil(db, dono, ajustado, perfilId);
    expect((await carregarAcesso(db, ajustado)).niveis).toEqual({
      ...soNenhum(),
      eventos: 'ver',
      producao: 'ver',
    });
    const [depois] = await db.select().from(usuario).where(eq(usuario.id, ajustado));
    expect(depois!.permissoesAjustadas).toBe(false);
  });

  it('aplicar perfil de outra base troca o papel da pessoa', async () => {
    const id = await novo('vendedor', 'vira-fin@exemplo.test');
    const fin = (await listarPerfis(db, dono)).find((p) => p.nome === 'Financeiro')!;
    await aplicarPerfil(db, dono, id, fin.id);
    const a = await carregarAcesso(db, id);
    expect(a.papel).toBe('financeiro');
    expect(tem(a, 'financeiro', 'editar')).toBe(true);

    const vend = (await listarPerfis(db, dono)).find((p) => p.nome === 'Vendedor')!;
    await aplicarPerfil(db, dono, id, vend.id);
    const b = await carregarAcesso(db, id);
    expect(b.papel).toBe('vendedor');
    expect(b.niveis.financeiro).toBe('nenhum');
    expect(b.niveis.relatorios_financeiros).toBe('nenhum');
  });

  it('nome repetido e nome vazio dão erro', async () => {
    await criarPerfil(db, dono, {
      nome: 'Roadie',
      base: 'producao',
      niveis: {},
    });
    await expect(criarPerfil(db, dono, { nome: ' roadie ', base: 'producao', niveis: {} })).rejects.toThrow('Esse perfil já existe');
    await expect(criarPerfil(db, dono, { nome: '  ', base: 'producao', niveis: {} })).rejects.toThrow('Informe o nome do perfil.');
  });

  it('só o administrador mexe em perfis', async () => {
    const fin = await carregarAcesso(db, await novo('financeiro', 'fin-sem-admin@exemplo.test'));
    await expect(listarPerfis(db, fin)).rejects.toThrow(AcessoNegado);
    await expect(criarPerfil(db, fin, { nome: 'X', base: 'producao', niveis: {} })).rejects.toThrow(AcessoNegado);
    await expect(ajustarPermissao(db, fin, fin.usuarioId, 'crm', 'editar')).rejects.toThrow(AcessoNegado);
  });
});

describe('vendedor nunca tem Financeiro nem Relatórios financeiros', () => {
  it('perfil com base vendedor e financeiro "ver" (PF): permitido; relatorios_financeiros: erro na regra', async () => {
    const ok = await criarPerfil(db, dono, {
      nome: 'Vendedor sênior',
      base: 'vendedor',
      niveis: { crm: 'editar', financeiro: 'ver' },
    });
    expect(ok).toBeTruthy();
    await expect(
      criarPerfil(db, dono, {
        nome: 'Vendedor sênior',
        base: 'vendedor',
        niveis: { relatorios_financeiros: 'ver' },
      }),
    ).rejects.toThrow(AcessoNegado);
    const p = await criarPerfil(db, dono, {
      nome: 'Vendedor júnior',
      base: 'vendedor',
      niveis: { crm: 'ver' },
    });
    await expect(
      editarPerfil(db, dono, p, {
        niveis: { crm: 'ver', relatorios_financeiros: 'ver' },
      }),
    ).rejects.toThrow(AcessoNegado);
    await expect(
      editarPerfil(db, dono, (await listarPerfis(db, dono)).find((x) => x.nome === 'Financeiro')!.id, { base: 'vendedor' }),
    ).rejects.toThrow(AcessoNegado);
  });

  it('ajuste e definição de permissão recusam Relatórios financeiros para o vendedor (financeiro PF permitido)', async () => {
    const id = await novo('vendedor', 'vend-relfin@exemplo.test');
    await expect(ajustarPermissao(db, dono, id, 'relatorios_financeiros', 'ver')).rejects.toThrow(AcessoNegado);
    await expect(definirPermissao(db, dono, id, 'relatorios_financeiros', 'ver')).rejects.toThrow(AcessoNegado);
    await ajustarPermissao(db, dono, id, 'financeiro', 'ver');
    const depois = await carregarAcesso(db, id);
    expect(depois.niveis.financeiro).toBe('ver');
    expect(depois.niveis.relatorios_financeiros).toBe('nenhum');
  });

  it('inserção direta em permissao_modulo: gatilho recusa só Relatórios financeiros', async () => {
    const id = await novo('vendedor', 'vend-gatilho@exemplo.test');
    const erro = await mensagemDeErro(
      db.execute(sql`insert into permissao_modulo (usuario_id, modulo, nivel) values (${id}, 'relatorios_financeiros', 'ver')`),
    );
    expect(erro).toContain('Relatórios financeiros');
    // Financeiro (PF) é permitido direto no banco (migration 0045).
    await db.execute(sql`insert into permissao_modulo (usuario_id, modulo, nivel) values (${id}, 'financeiro', 'ver')`);
    const depois = await carregarAcesso(db, id);
    expect(depois.niveis.financeiro).toBe('ver');
  });

  it('o banco recusa perfil de vendedor com Relatórios financeiros gravado direto', async () => {
    const erro = await mensagemDeErro(
      db.execute(
        sql`insert into perfil_acesso (nome, base, niveis) values ('Burla', 'vendedor', ${JSON.stringify({ relatorios_financeiros: 'ver' })}::jsonb)`,
      ),
    );
    expect(erro).toContain('perfil_acesso_vendedor_sem_financeiro_pj');
  });

  it('ao virar vendedor, o banco mantém Financeiro e revoga só Relatórios financeiros', async () => {
    const id = await novo('financeiro', 'fin-vira-vend@exemplo.test');
    // financeiro tem financeiro+relatorios_financeiros; virar vendedor deve só apagar relatorios_financeiros.
    await db.update(usuario).set({ papel: 'vendedor' }).where(eq(usuario.id, id));
    const depois = await carregarAcesso(db, id);
    expect(depois.niveis.financeiro).toBe('editar');
    expect(depois.niveis.relatorios_financeiros).toBe('nenhum');
  });
});

describe('podeVerRelatorioFinanceiro', () => {
  const base: Acesso = {
    usuarioId: '00000000-0000-0000-0000-000000000001',
    nome: 'Teste',
    papel: 'financeiro',
    ativo: true,
    niveis: {
      financeiro: 'nenhum',
      crm: 'nenhum',
      eventos: 'nenhum',
      producao: 'nenhum',
      relatorios: 'nenhum',
      relatorios_financeiros: 'nenhum',
      assistente: 'nenhum',
    },
  };

  it('false para quem tem Relatórios financeiros sem Financeiro', () => {
    expect(
      podeVerRelatorioFinanceiro({
        ...base,
        niveis: { ...base.niveis, relatorios_financeiros: 'ver' },
      }),
    ).toBe(false);
  });

  it('false para quem tem Financeiro sem Relatórios financeiros (Relatórios comerciais não bastam)', () => {
    expect(
      podeVerRelatorioFinanceiro({
        ...base,
        niveis: { ...base.niveis, financeiro: 'editar', relatorios: 'editar' },
      }),
    ).toBe(false);
  });

  it('true com os dois; false para vendedor mesmo com os dois', () => {
    const ambos = {
      ...base.niveis,
      financeiro: 'ver' as const,
      relatorios_financeiros: 'ver' as const,
    };
    expect(podeVerRelatorioFinanceiro({ ...base, niveis: ambos })).toBe(true);
    expect(podeVerRelatorioFinanceiro({ ...base, papel: 'vendedor', niveis: ambos })).toBe(false);
  });

  it('o menu mostra Relatórios para quem só tem Relatórios financeiros', () => {
    const so = {
      ...base,
      niveis: {
        ...base.niveis,
        financeiro: 'ver' as const,
        relatorios_financeiros: 'ver' as const,
      },
    };
    expect(itensDoMenu(so)).toContain('relatorios');
  });
});
