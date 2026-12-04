import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { criarBancoDeTeste } from './teste';
import { caixa, categoria, configuracao, despesaModelo, subcategoria, usuario } from './schema';
import type { Db } from './cliente';

let db: Db;
let fechar: () => Promise<void>;

const arquivo = fileURLToPath(new URL('../migrations/0030_configuracao_secoes.sql', import.meta.url));
/** Roda de novo o SQL da migração (sem o bloco final de RLS), como se ela fosse aplicada outra vez. */
async function rodarMigracao() {
  const comandos = readFileSync(arquivo, 'utf-8').split('--> statement-breakpoint');
  await db.execute(sql.raw(comandos[0]!));
}

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  await db.insert(caixa).values({ nome: 'Operacional PJ', tipo: 'operacional_pj' });
  const [cat] = await db.insert(categoria).values({ nome: 'Administrativo', tipo: 'despesa' }).returning();
  await db.insert(subcategoria).values([
    { categoriaId: cat!.id, nome: 'Internet' },
    { categoriaId: cat!.id, nome: 'Starlink' },
  ]);
  await db.insert(configuracao).values([
    { chave: 'internet', valor: { valorCentavos: 12990, dia: 8 }, status: 'preenchido', atualizadoPor: u!.id },
    { chave: 'starlink', valor: { valorCentavos: null, dia: 10 }, status: 'a_preencher', atualizadoPor: u!.id },
  ]);
});
afterAll(() => fechar());

describe('migração 0030: itens da configuração viram despesas fixas', () => {
  it('internet preenchida gera um modelo mensal com o valor; sem valor não gera; manter a linha antiga', async () => {
    await rodarMigracao();
    const modelos = await db.select().from(despesaModelo);
    expect(modelos).toHaveLength(1);
    expect(modelos[0]).toMatchObject({
      tipo: 'fixa_mensal',
      descricao: 'Internet',
      valorCentavos: 12990,
      diaVencimento: 8,
      chaveConfiguracao: 'internet',
      formaPagamento: 'boleto',
      ativo: true,
    });
    expect(modelos[0]!.inicio).toMatch(/^\d{4}-\d{2}-01$/);
    expect(modelos[0]!.subcategoriaId).not.toBeNull();
    expect(await db.select().from(configuracao).where(eq(configuracao.chave, 'internet'))).toHaveLength(1);
  });

  it('não duplica ao rodar de novo', async () => {
    await rodarMigracao();
    await rodarMigracao();
    expect(await db.select().from(despesaModelo)).toHaveLength(1);
  });

  it('sem a categoria equivalente, o item é pulado (nada é inventado)', async () => {
    const outro = await criarBancoDeTeste();
    try {
      const [u] = await outro.db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono2@exemplo.test', papel: 'dono' }).returning();
      await outro.db.insert(caixa).values({ nome: 'Operacional PJ', tipo: 'operacional_pj' });
      await outro.db.insert(configuracao).values({ chave: 'contador', valor: { valorCentavos: 50000, dia: 5 }, status: 'preenchido', atualizadoPor: u!.id });
      await outro.db.execute(sql.raw(readFileSync(arquivo, 'utf-8').split('--> statement-breakpoint')[0]!));
      expect(await outro.db.select().from(despesaModelo)).toHaveLength(0);
    } finally {
      await outro.fechar();
    }
  });
});
