import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from './teste';
import { configuracao, modeloDocumento, usuario } from './schema';
import type { Db } from './cliente';

let db: Db;
let fechar: () => Promise<void>;

const arquivo = fileURLToPath(new URL('../migrations/0031_modelo_documento.sql', import.meta.url));
/** Roda de novo a parte de dados da migração (a última, sem o bloco de RLS), como se fosse aplicada outra vez. */
async function rodarDados() {
  const comandos = readFileSync(arquivo, 'utf-8').split('--> statement-breakpoint');
  await db.execute(sql.raw(comandos.find((c) => c.includes('INSERT INTO "modelo_documento"'))!));
}

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  await db.insert(configuracao).values([
    { chave: 'rider_camarim', valor: 'Água sem gás\nToalhas', status: 'preenchido', atualizadoPor: u!.id },
    { chave: 'room_list', valor: [{ tipo: 'single', hospedes: 'Artista Exemplo' }], status: 'preenchido', atualizadoPor: u!.id },
    { chave: 'rider_tecnico', valor: '   ', status: 'preenchido', atualizadoPor: u!.id },
    { chave: 'flight_list', valor: [], status: 'preenchido', atualizadoPor: u!.id },
  ]);
});
afterAll(() => fechar());

describe('migração 0031: modelos de documento', () => {
  it('o valor atual da Configuração vira um modelo "Padrão"; vazio não gera; a linha antiga fica', async () => {
    await rodarDados();
    const modelos = await db.select().from(modeloDocumento);
    expect(modelos.map((m) => [m.tipo, m.nome, m.padrao]).sort()).toEqual([
      ['rider_camarim', 'Padrão', true],
      ['room_list', 'Padrão', true],
    ]);
    expect(modelos.find((m) => m.tipo === 'rider_camarim')!.conteudo).toBe('Água sem gás\nToalhas');
    expect(modelos.find((m) => m.tipo === 'room_list')!.conteudo).toEqual([{ tipo: 'single', hospedes: 'Artista Exemplo' }]);
    expect(await db.select().from(configuracao).where(eq(configuracao.chave, 'rider_camarim'))).toHaveLength(1);
  });

  it('não duplica ao rodar de novo', async () => {
    await rodarDados();
    await rodarDados();
    expect(await db.select().from(modeloDocumento)).toHaveLength(2);
  });

  it('o banco recusa tipo desconhecido, nome repetido e dois padrões do mesmo tipo', async () => {
    expect(await mensagemDeErro(db.insert(modeloDocumento).values({ tipo: 'outro', nome: 'X', conteudo: 'x' }))).toMatch(/modelo_documento_tipo/);
    expect(await mensagemDeErro(db.insert(modeloDocumento).values({ tipo: 'room_list', nome: 'Padrão', conteudo: [] }))).toMatch(/modelo_documento_nome/);
    expect(await mensagemDeErro(db.insert(modeloDocumento).values({ tipo: 'room_list', nome: 'Outro', conteudo: [], padrao: true }))).toMatch(/modelo_documento_padrao/);
  });
});
