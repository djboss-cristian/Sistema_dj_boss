import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import type { Db } from '@djboss/db';
import { usuario } from '@djboss/db/schema';
import { AcessoNegado, carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import { validarFiltros } from './validar';
import { verificarEConsumir, lerStatusLimite, definirLimiteMaximo } from './limites';
import { executarBusca } from './executar';
import { registrarPergunta } from './auditoria';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let vendedor: Acesso;
let semCrm: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  vendedor = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Vendedor Exemplo', email: 'vend@exemplo.test', papel: 'vendedor' }));
  const idSemCrm = await criarUsuario(db, dono, { nome: 'Prod Exemplo', email: 'prod@exemplo.test', papel: 'producao' });
  await definirPermissao(db, dono, idSemCrm, 'crm', 'nenhum');
  semCrm = await carregarAcesso(db, idSemCrm);
});
afterAll(() => fechar());

describe('validarFiltros', () => {
  it('aceita filtros válidos de CRM', () => {
    const r = validarFiltros('crm', { uf: 'PR', semShowMeses: 6, dia: 'dom' });
    expect(r).toMatchObject({ uf: 'PR', semShowMeses: 6, dia: 'dom' });
  });

  it('rejeita filtros inválidos de CRM', () => {
    expect(() => validarFiltros('crm', { uf: 'XX' })).toThrow();
    expect(() => validarFiltros('crm', { dia: 'segunda' })).toThrow();
  });

  it('aceita filtros válidos de eventos', () => {
    const r = validarFiltros('eventos', { de: '2026-12-01', ate: '2026-12-31', status: 'verde' });
    expect(r).toMatchObject({ de: '2026-12-01', ate: '2026-12-31', status: 'verde' });
  });

  it('rejeita filtros inválidos de eventos', () => {
    expect(() => validarFiltros('eventos', { de: '12/01/2026' })).toThrow();
    expect(() => validarFiltros('eventos', { status: 'azul' })).toThrow();
  });

  it('aceita filtros válidos de financeiro', () => {
    const r = validarFiltros('financeiro', { escopo: 'pj', tipo: 'despesa', status: 'previsto' });
    expect(r).toMatchObject({ escopo: 'pj', tipo: 'despesa', status: 'previsto' });
  });

  it('rejeita filtros inválidos de financeiro', () => {
    expect(() => validarFiltros('financeiro', { escopo: 'empresa' })).toThrow();
  });
});

describe('limites mensais', () => {
  it('cria registro do mês e consome 1 na primeira consulta', async () => {
    const s = await verificarEConsumir(db, dono, '2026-12-03');
    expect(s.mes).toBe('2026-12-01');
    expect(s.consultasRealizadas).toBe(1);
    expect(s.limiteMaximo).toBe(300);
    expect(s.atingiuLimite).toBe(false);
  });

  it('lê status sem consumir', async () => {
    const antes = await lerStatusLimite(db, '2026-12-03');
    const depois = await lerStatusLimite(db, '2026-12-03');
    expect(depois?.consultasRealizadas).toBe(antes?.consultasRealizadas);
  });

  it('administrador pode alterar limite máximo', async () => {
    await definirLimiteMaximo(db, 500, '2026-12-03');
    const s = await lerStatusLimite(db, '2026-12-03');
    expect(s?.limiteMaximo).toBe(500);
    expect(s?.consultasRealizadas).toBe(1); // não reseta contagem
  });

  it('recusa quando limite atingido e não consome', async () => {
    await definirLimiteMaximo(db, 1, '2026-12-03');
    // já tem 1 realizada, limite 1 => atingiu
    const s = await verificarEConsumir(db, dono, '2026-12-03');
    expect(s.atingiuLimite).toBe(true);
    expect(s.consultasRealizadas).toBe(1);
    const s2 = await lerStatusLimite(db, '2026-12-03');
    expect(s2?.consultasRealizadas).toBe(1);
  });
});

describe('executarBusca - permissões', () => {
  it('recusa CRM para quem não tem acesso', async () => {
    await expect(executarBusca(db, semCrm, 'crm', {}, '2026-12-03')).rejects.toThrow(/acesso/i);
  });

  it('recusa Financeiro para vendedor', async () => {
    await expect(executarBusca(db, vendedor, 'financeiro', {}, '2026-12-03')).rejects.toThrow(/acesso|financeiro/i);
  });

  it('permite CRM para vendedor (carteira própria) e retorna origem', async () => {
    const r = await executarBusca(db, vendedor, 'crm', {}, '2026-12-03');
    expect(r.modulo).toBe('crm');
    expect(r.origem).toMatch(/carteira/i);
    expect(Array.isArray(r.dados)).toBe(true);
  });

  it('permite eventos para quem tem acesso a eventos', async () => {
    const r = await executarBusca(db, dono, 'eventos', { de: '2026-01-01', ate: '2026-12-31' }, '2026-12-03');
    expect(r.modulo).toBe('eventos');
    expect(r.linkTela).toMatch(/\/eventos/);
  });
});

describe('auditoria', () => {
  it('registra pergunta com campos obrigatórios', async () => {
    const id = await registrarPergunta(db, dono, {
      pergunta: 'Quais clientes do PR?',
      modulo: 'crm',
      filtrosEntendidos: 'UF = PR',
      oQueFicouDeFora: null,
      tokensUsados: 123,
    });
    expect(id).toMatch(/[0-9a-f-]{36}/i);
  });
});
