/**
 * Perfis de acesso: o dono define conjuntos de permissões (ex.: "Filmmaker") e liga cada pessoa a um.
 * - A base (financeiro | vendedor | producao) define as travas e vira o papel de quem recebe o perfil.
 * - Perfil de vendedor nunca tem Financeiro nem Relatórios financeiros (regra aqui, CHECK e gatilho no banco).
 * - Editar um perfil reaplica nas pessoas que não tiveram permissões ajustadas só para elas.
 * Só o administrador lê ou grava perfis.
 */
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { perfilAcesso, usuario } from '@djboss/db/schema';
import {
  AcessoNegado,
  MODULOS,
  MODULOS_FINANCEIROS,
  executarComo,
  exigirAdministrador,
  recusarFinanceiroParaVendedor,
  type Acesso,
  type Modulo,
  type Nivel,
  type Papel,
} from './acesso';
import { aplicarNiveisDoPerfil, gravarPermissao } from './gravacao-acesso';

export type BasePerfil = Exclude<Papel, 'dono'>;

export interface PerfilAcesso {
  id: string;
  nome: string;
  base: BasePerfil;
  niveis: Record<Modulo, Nivel>;
  arquivado: boolean;
}

export interface DadosPerfil {
  nome: string;
  base: BasePerfil;
  /** Área ausente = sem acesso. */
  niveis: Partial<Record<Modulo, Nivel>>;
}

const BASES: readonly BasePerfil[] = ['financeiro', 'vendedor', 'producao'];
const NIVEIS: readonly Nivel[] = ['nenhum', 'ver', 'editar'];

const nomePerfil = {
  parse(v: string): string {
    const n = String(v ?? '').trim();
    if (!n) throw new Error('Informe o nome do perfil.');
    return n;
  },
};
const basePerfil = {
  parse(v: string): BasePerfil {
    if (!BASES.includes(v as BasePerfil)) throw new Error('Escolha a base do perfil.');
    return v as BasePerfil;
  },
};
const nivel = {
  parse(v: string): Nivel {
    if (!NIVEIS.includes(v as Nivel)) throw new Error('Nível inválido.');
    return v as Nivel;
  },
};

/** Completa as áreas que faltam com "nenhum" e confere a trava do vendedor. */
function normalizar(base: BasePerfil, niveis: Partial<Record<Modulo, Nivel>>): Record<Modulo, Nivel> {
  const completo = Object.fromEntries(MODULOS.map((m) => [m, nivel.parse(niveis[m] ?? 'nenhum')])) as Record<Modulo, Nivel>;
  if (base === 'vendedor' && MODULOS_FINANCEIROS.some((m) => completo[m] !== 'nenhum')) {
    throw new AcessoNegado('Perfil de vendedor não pode ter Financeiro nem Relatórios financeiros.');
  }
  return completo;
}

async function garantirNomeLivre(tx: Db, nome: string, ignorarId?: string): Promise<void> {
  const linhas = await tx
    .select({ id: perfilAcesso.id })
    .from(perfilAcesso)
    .where(sql`lower(${perfilAcesso.nome}) = lower(${nome})`);
  if (linhas.some((l) => l.id !== ignorarId)) throw new Error('Esse perfil já existe');
}

function paraPerfil(p: typeof perfilAcesso.$inferSelect): PerfilAcesso {
  const base = p.base as BasePerfil;
  const niveis = Object.fromEntries(MODULOS.map((m) => [m, (p.niveis as Partial<Record<Modulo, Nivel>>)[m] ?? 'nenhum'])) as Record<
    Modulo,
    Nivel
  >;
  return { id: p.id, nome: p.nome, base, niveis, arquivado: p.arquivado };
}

export async function listarPerfis(db: Db, a: Acesso): Promise<PerfilAcesso[]> {
  exigirAdministrador(a);
  const linhas = await db.select().from(perfilAcesso).where(eq(perfilAcesso.arquivado, false)).orderBy(asc(perfilAcesso.nome));
  return linhas.map(paraPerfil);
}

export async function criarPerfil(db: Db, a: Acesso, dados: DadosPerfil): Promise<string> {
  exigirAdministrador(a);
  const nome = nomePerfil.parse(dados.nome);
  const base = basePerfil.parse(dados.base);
  const niveis = normalizar(base, dados.niveis);
  return executarComo(db, a.usuarioId, async (tx) => {
    await garantirNomeLivre(tx, nome);
    const [p] = await tx.insert(perfilAcesso).values({ nome, base, niveis }).returning({ id: perfilAcesso.id });
    return p!.id;
  });
}

/**
 * Edita nome, base ou níveis. Na mesma transação, reaplica o perfil em quem está ligado a ele e não teve
 * permissões ajustadas (cada mudança fica no histórico de delegação).
 */
export async function editarPerfil(db: Db, a: Acesso, id: string, dados: Partial<DadosPerfil>): Promise<void> {
  exigirAdministrador(a);
  await executarComo(db, a.usuarioId, async (tx) => {
    const [atual] = await tx.select().from(perfilAcesso).where(eq(perfilAcesso.id, id));
    if (!atual) throw new Error('Perfil não encontrado.');
    const anterior = paraPerfil(atual);
    const nome = dados.nome === undefined ? anterior.nome : nomePerfil.parse(dados.nome);
    const base = dados.base === undefined ? anterior.base : basePerfil.parse(dados.base);
    const niveis = normalizar(base, dados.niveis ?? anterior.niveis);
    if (nome !== anterior.nome) await garantirNomeLivre(tx, nome, id);
    await tx.update(perfilAcesso).set({ nome, base, niveis }).where(eq(perfilAcesso.id, id));

    const ligados = await tx
      .select({ id: usuario.id })
      .from(usuario)
      .where(
        and(eq(usuario.perfilId, id), eq(usuario.permissoesAjustadas, false), eq(usuario.ativo, true), sql`${usuario.papel} <> 'dono'`),
      );
    for (const u of ligados) await aplicarNiveisDoPerfil(tx, a.usuarioId, u.id, { id, base, niveis });
  });
}

/** Liga a pessoa ao perfil: grava todas as áreas com o nível do perfil e zera "permissões ajustadas". */
export async function aplicarPerfil(db: Db, a: Acesso, usuarioId: string, perfilId: string): Promise<void> {
  exigirAdministrador(a);
  await executarComo(db, a.usuarioId, async (tx) => {
    const [u] = await tx.select({ papel: usuario.papel }).from(usuario).where(eq(usuario.id, usuarioId));
    if (!u) throw new Error('Pessoa não encontrada.');
    if (u.papel === 'dono') throw new AcessoNegado('O administrador já tem acesso total.');
    const [p] = await tx
      .select()
      .from(perfilAcesso)
      .where(and(eq(perfilAcesso.id, perfilId), eq(perfilAcesso.arquivado, false)));
    if (!p) throw new Error('Perfil não encontrado.');
    const perfil = paraPerfil(p);
    await aplicarNiveisDoPerfil(tx, a.usuarioId, usuarioId, {
      id: perfil.id,
      base: perfil.base,
      niveis: normalizar(perfil.base, perfil.niveis),
    });
  });
}

/** Ajuste só para esta pessoa: grava o nível e marca "permissões ajustadas" (editar o perfil não a altera mais). */
export async function ajustarPermissao(db: Db, a: Acesso, usuarioId: string, modulo: Modulo, nivelNovo: Nivel): Promise<void> {
  exigirAdministrador(a);
  if (!MODULOS.includes(modulo)) throw new Error('Área inválida.');
  const n = nivel.parse(nivelNovo);
  await recusarFinanceiroParaVendedor(db, usuarioId, modulo, n);
  await executarComo(db, a.usuarioId, async (tx) => {
    const [u] = await tx.select({ papel: usuario.papel }).from(usuario).where(eq(usuario.id, usuarioId));
    if (!u) throw new Error('Pessoa não encontrada.');
    if (u.papel === 'dono') throw new AcessoNegado('O administrador já tem acesso total.');
    const mudou = await gravarPermissao(tx, a.usuarioId, usuarioId, modulo, n);
    if (mudou) await tx.update(usuario).set({ permissoesAjustadas: true }).where(eq(usuario.id, usuarioId));
  });
}
