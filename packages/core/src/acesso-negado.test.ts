import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { auditoria, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { montarRegistroNegacao, registrarNegacao, registrarNegacaoSegura } from './acesso-negado';

let db: Db;
let fechar: () => Promise<void>;
let donoId: string;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db
    .insert(usuario)
    .values({ nome: 'Dono Exemplo', email: 'dono-negacao@exemplo.test', papel: 'dono' })
    .returning();
  donoId = u!.id;
});
afterAll(() => fechar());

describe('registro de negação de acesso', () => {
  it('monta payload sem valores/segredos: só motivo, recurso e nível', () => {
    const r = montarRegistroNegacao({ usuarioId: donoId, motivo: 'sem_modulo', recurso: 'financeiro', nivel: 'ver' });
    expect(r.tabela).toBe('acesso_negado');
    expect(r.acao).toBe('NEGADO');
    expect(r.depois).toEqual({ motivo: 'sem_modulo', recurso: 'financeiro', nivel: 'ver' });
    expect(JSON.stringify(r)).not.toMatch(/valorCentavos|senha|token|secret/i);
  });

  it('grava na auditoria com o ator correto', async () => {
    await registrarNegacao(db, { usuarioId: donoId, motivo: 'sem_relatorio_financeiro', recurso: 'dre', nivel: 'ver' });
    const linhas = await db.select().from(auditoria).where(eq(auditoria.tabela, 'acesso_negado'));
    const achada = linhas.find((l) => l.registroId === 'dre');
    expect(achada?.usuarioId).toBe(donoId);
    expect(achada?.acao).toBe('NEGADO');
    expect((achada?.depois as { motivo: string })?.motivo).toBe('sem_relatorio_financeiro');
  });

  it('registrarNegacaoSegura não lança mesmo com banco indisponível', async () => {
    await expect(
      registrarNegacaoSegura({} as Db, { usuarioId: null, motivo: 'sem_admin', recurso: 'usuarios' }),
    ).resolves.toBeUndefined();
  });
});
