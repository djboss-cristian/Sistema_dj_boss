import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from './teste';
import { adiantamento, caixa, categoria, conta, cupom, lancamento, pessoa, usuario, grupoPessoa, funcao } from './schema';
import type { Db } from './cliente';

let db: Db;
let fechar: () => Promise<void>;
let donoId: string;
let caixaId: string;
let contaId: string;
let categoriaId: string;
let pessoaId: string;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  donoId = u!.id;
  const [c] = await db.insert(caixa).values({ nome: 'Operacional PJ', tipo: 'operacional_pj' }).returning();
  caixaId = c!.id;
  const [cat] = await db.insert(categoria).values({ nome: 'Alimentação', tipo: 'despesa' }).returning();
  categoriaId = cat!.id;
  const [co] = await db
    .insert(conta)
    .values({ caixaId, banco: 'Banco Exemplo', apelido: 'Conta exemplo', ultimosDigitos: '1234' })
    .returning();
  contaId = co!.id;
  const [g] = await db.insert(grupoPessoa).values({ nome: 'Grupo Exemplo', ordem: 1 }).returning();
  const [f] = await db.insert(funcao).values({ nome: 'Função Exemplo' }).returning();
  const [p] = await db.insert(pessoa).values({ nomeCompleto: 'Pessoa Exemplo', grupoId: g!.id, funcaoId: f!.id }).returning();
  pessoaId = p!.id;
});
afterAll(() => fechar());

const lanc = (extra: Partial<typeof lancamento.$inferInsert> = {}) => ({
  tipo: 'despesa' as const,
  categoriaId,
  descricao: 'Almoço (exemplo)',
  valorCentavos: 5000,
  competencia: '2026-12-01',
  vencimento: '2026-12-01',
  caixaId,
  formaPagamento: 'dinheiro' as const,
  criadoPor: donoId,
  ...extra,
});

describe('Bloco B: cupom', () => {
  it('dois cupons com o mesmo hash falham', async () => {
    await db.insert(cupom).values({ caminho: 'a.jpg', hashOriginal: 'h1', enviadoPor: donoId });
    const msg = await mensagemDeErro(db.insert(cupom).values({ caminho: 'b.jpg', hashOriginal: 'h1', enviadoPor: donoId }));
    expect(msg).toMatch(/unique|duplicate/i);
  });
  it('dois cupons sem hash passam', async () => {
    await db.insert(cupom).values({ caminho: 'c.jpg', hashOriginal: null, enviadoPor: donoId });
    await db.insert(cupom).values({ caminho: 'd.jpg', hashOriginal: null, enviadoPor: donoId });
  });
});

describe('Bloco B: lançamento', () => {
  it('adiantamento exige despesa em dinheiro sem conta', async () => {
    const [a] = await db
      .insert(adiantamento)
      .values({ pessoaId, caixaId, contaId, valorCentavos: 10000, data: '2026-12-01', descricao: 'Adiantamento exemplo', criadoPor: donoId })
      .returning();
    const [ok] = await db.insert(lancamento).values(lanc({ adiantamentoId: a!.id })).returning();
    expect(ok!.adiantamentoId).toBe(a!.id);
    const msg = await mensagemDeErro(db.insert(lancamento).values(lanc({ adiantamentoId: a!.id, contaId })));
    expect(msg).toMatch(/lancamento_adiantamento/);
  });
  it('"pago por" só vale em despesa', async () => {
    const msg = await mensagemDeErro(
      db.insert(lancamento).values(lanc({ tipo: 'receita', pagoPorPessoaId: pessoaId })),
    );
    expect(msg).toMatch(/lancamento_pago_por/);
  });
  it('adiantamento não aceita valor zero', async () => {
    const msg = await mensagemDeErro(
      db.insert(adiantamento).values({ pessoaId, caixaId, contaId, valorCentavos: 0, data: '2026-12-01', descricao: 'x', criadoPor: donoId }),
    );
    expect(msg).toMatch(/adiantamento_valor/);
  });
});

describe('Bloco B: RLS', () => {
  it('RLS ligada em cupom, juncao e adiantamento', async () => {
    for (const t of ['cupom', 'juncao', 'adiantamento']) {
      const r = await db.execute(sql`select relrowsecurity from pg_class where relname = ${t}`);
      expect((r as unknown as { rows: { relrowsecurity: boolean }[] }).rows[0]?.relrowsecurity).toBe(true);
    }
  });
});
