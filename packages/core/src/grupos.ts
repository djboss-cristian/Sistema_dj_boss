import { and, asc, count, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { funcao, grupoPessoa, pessoa } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigirAdministrador, tem, type Acesso } from './acesso';

function exigirVer(a: Acesso): void {
  if (!(ehAdministrador(a) || tem(a, 'producao', 'ver'))) throw new AcessoNegado();
}

const nomeGrupo = z.string().trim().min(1, 'Informe o nome do grupo.');
const nomeFuncao = z.string().trim().min(1, 'Informe o nome da função.');
const valorPadrao = z.number().int('Informe o valor em centavos.').nonnegative('O valor não pode ser negativo.').nullable().optional();

// ---------- Grupos ----------

async function garantirGrupoLivre(tx: Db, nome: string, ignorarId?: string): Promise<void> {
  const linhas = await tx
    .select({ id: grupoPessoa.id })
    .from(grupoPessoa)
    .where(and(eq(grupoPessoa.arquivado, false), sql`lower(${grupoPessoa.nome}) = lower(${nome})`));
  if (linhas.some((l) => l.id !== ignorarId)) throw new Error('Esse grupo já existe');
}

export async function criarGrupo(db: Db, a: Acesso, nome: string): Promise<string> {
  exigirAdministrador(a);
  const n = nomeGrupo.parse(nome);
  return executarComo(db, a.usuarioId, async (tx) => {
    await garantirGrupoLivre(tx, n);
    const [max] = await tx.select({ m: sql<number>`coalesce(max(${grupoPessoa.ordem}), 0)` }).from(grupoPessoa);
    const [g] = await tx
      .insert(grupoPessoa)
      .values({ nome: n, ordem: Number(max!.m) + 1 })
      .returning({ id: grupoPessoa.id });
    return g!.id;
  });
}

export async function renomearGrupo(db: Db, a: Acesso, id: string, nome: string): Promise<void> {
  exigirAdministrador(a);
  const n = nomeGrupo.parse(nome);
  await executarComo(db, a.usuarioId, async (tx) => {
    const [g] = await tx.select({ id: grupoPessoa.id }).from(grupoPessoa).where(eq(grupoPessoa.id, id));
    if (!g) throw new Error('Grupo não encontrado.');
    await garantirGrupoLivre(tx, n, id);
    await tx.update(grupoPessoa).set({ nome: n }).where(eq(grupoPessoa.id, id));
  });
}

export async function moverGrupo(db: Db, a: Acesso, id: string, direcao: 'subir' | 'descer'): Promise<void> {
  exigirAdministrador(a);
  await executarComo(db, a.usuarioId, async (tx) => {
    const lista = await tx
      .select({ id: grupoPessoa.id, ordem: grupoPessoa.ordem })
      .from(grupoPessoa)
      .where(eq(grupoPessoa.arquivado, false))
      .orderBy(asc(grupoPessoa.ordem), asc(grupoPessoa.criadoEm), asc(grupoPessoa.id));
    const i = lista.findIndex((g) => g.id === id);
    if (i < 0) throw new Error('Grupo não encontrado.');
    const j = direcao === 'subir' ? i - 1 : i + 1;
    if (j < 0 || j >= lista.length) return;
    // Renumera a lista inteira para evitar ordens empatadas.
    const nova = [...lista];
    [nova[i], nova[j]] = [nova[j]!, nova[i]!];
    for (let k = 0; k < nova.length; k++) {
      if (nova[k]!.ordem !== k + 1) await tx.update(grupoPessoa).set({ ordem: k + 1 }).where(eq(grupoPessoa.id, nova[k]!.id));
    }
  });
}

export async function arquivarGrupo(db: Db, a: Acesso, id: string): Promise<void> {
  exigirAdministrador(a);
  await executarComo(db, a.usuarioId, async (tx) => {
    const [g] = await tx.select({ id: grupoPessoa.id }).from(grupoPessoa).where(eq(grupoPessoa.id, id));
    if (!g) throw new Error('Grupo não encontrado.');
    const [c] = await tx
      .select({ n: count() })
      .from(pessoa)
      .where(and(eq(pessoa.grupoId, id), isNull(pessoa.apagadoEm)));
    if (Number(c!.n) > 0) throw new Error('Mova as pessoas antes');
    await tx.update(grupoPessoa).set({ arquivado: true }).where(eq(grupoPessoa.id, id));
  });
}

export async function listarGrupos(db: Db, a: Acesso) {
  exigirVer(a);
  return db
    .select({ id: grupoPessoa.id, nome: grupoPessoa.nome, ordem: grupoPessoa.ordem })
    .from(grupoPessoa)
    .where(eq(grupoPessoa.arquivado, false))
    .orderBy(asc(grupoPessoa.ordem), asc(grupoPessoa.criadoEm), asc(grupoPessoa.id));
}

// ---------- Funções ----------

async function garantirFuncaoLivre(tx: Db, nome: string, ignorarId?: string): Promise<void> {
  // A restrição única do banco vale também para funções arquivadas; por isso conferimos todas.
  const linhas = await tx.select({ id: funcao.id }).from(funcao).where(sql`lower(${funcao.nome}) = lower(${nome})`);
  if (linhas.some((l) => l.id !== ignorarId)) throw new Error('Essa função já existe');
}

export async function criarFuncao(db: Db, a: Acesso, nome: string, valorPadraoCentavos?: number | null): Promise<string> {
  exigirAdministrador(a);
  const n = nomeFuncao.parse(nome);
  const valor = valorPadrao.parse(valorPadraoCentavos) ?? null;
  return executarComo(db, a.usuarioId, async (tx) => {
    await garantirFuncaoLivre(tx, n);
    const [f] = await tx.insert(funcao).values({ nome: n, valorPadraoCentavos: valor }).returning({ id: funcao.id });
    return f!.id;
  });
}

export async function editarFuncao(
  db: Db,
  a: Acesso,
  id: string,
  dados: { nome?: string; valorPadraoCentavos?: number | null },
): Promise<void> {
  exigirAdministrador(a);
  const campos: { nome?: string; valorPadraoCentavos?: number | null } = {};
  if (dados.nome !== undefined) campos.nome = nomeFuncao.parse(dados.nome);
  if (dados.valorPadraoCentavos !== undefined) campos.valorPadraoCentavos = valorPadrao.parse(dados.valorPadraoCentavos) ?? null;
  await executarComo(db, a.usuarioId, async (tx) => {
    const [f] = await tx.select({ id: funcao.id }).from(funcao).where(eq(funcao.id, id));
    if (!f) throw new Error('Função não encontrada.');
    if (campos.nome !== undefined) await garantirFuncaoLivre(tx, campos.nome, id);
    if (Object.keys(campos).length === 0) return;
    await tx.update(funcao).set(campos).where(eq(funcao.id, id));
  });
}

export async function arquivarFuncao(db: Db, a: Acesso, id: string): Promise<void> {
  exigirAdministrador(a);
  await executarComo(db, a.usuarioId, async (tx) => {
    const [f] = await tx.select({ id: funcao.id }).from(funcao).where(eq(funcao.id, id));
    if (!f) throw new Error('Função não encontrada.');
    await tx.update(funcao).set({ arquivado: true }).where(eq(funcao.id, id));
  });
}

export async function listarFuncoes(db: Db, a: Acesso) {
  exigirVer(a);
  return db
    .select({ id: funcao.id, nome: funcao.nome, valorPadraoCentavos: funcao.valorPadraoCentavos })
    .from(funcao)
    .where(eq(funcao.arquivado, false))
    .orderBy(asc(funcao.nome));
}
