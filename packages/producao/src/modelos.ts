import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { modeloDocumento, TIPOS_MODELO_DOCUMENTO } from '@djboss/db/schema';
import { executarComo, exigir, exigirAdministrador, type Acesso } from '@djboss/core';
import { validar } from '@djboss/financeiro';
import { lerQuartos, validarQuartos } from './regras';

export type TipoModelo = (typeof TIPOS_MODELO_DOCUMENTO)[number];
export const TIPOS_MODELO: readonly TipoModelo[] = TIPOS_MODELO_DOCUMENTO;

/** Nome de cada tipo, como aparece na tela. */
export const ROTULOS_MODELO: Record<TipoModelo, string> = {
  rider_camarim: 'Rider de camarim',
  rider_tecnico: 'Rider técnico',
  rider_efeitos: 'Rider de efeitos',
  room_list: 'Room list',
  flight_list: 'Flight list',
  checklist: 'Checklist',
};

export interface ModeloDocumento {
  id: string;
  tipo: TipoModelo;
  nome: string;
  conteudo: unknown;
  padrao: boolean;
  arquivado: boolean;
  criadoEm: Date;
}

const tipoSchema = z.enum(TIPOS_MODELO_DOCUMENTO, { message: 'Tipo de modelo inválido.' });
const nomeSchema = z.string().trim().min(1, 'Informe o nome do modelo.').max(80, 'Nome com até 80 letras.');

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Valida o conteúdo no mesmo formato que a ficha grava para o campo. Devolve o valor normalizado. */
export function validarConteudo(tipo: TipoModelo, bruto: unknown): unknown {
  if (tipo === 'rider_camarim' || tipo === 'rider_tecnico' || tipo === 'rider_efeitos') {
    const t = typeof bruto === 'string' ? bruto.trim() : '';
    if (!t) throw new Error('Escreva o texto do rider.');
    return t.slice(0, 20000);
  }
  if (tipo === 'room_list') {
    const json = validarQuartos(bruto);
    if (!json) throw new Error('Informe ao menos uma linha de quarto.');
    // O modelo guarda o formato simples da tela (quarto e quem fica, em texto); a ficha converte ao aplicar.
    return lerQuartos(json).map((q) => ({ tipo: q.tipo, hospedes: q.hospedes.map((h) => h.nome).join(', ') }));
  }
  if (tipo === 'flight_list') {
    const linhas = (Array.isArray(bruto) ? bruto : [])
      .map((l) => ({ nome: texto((l as Record<string, unknown>)?.nome, 200), origem: texto((l as Record<string, unknown>)?.origem, 200) }))
      .filter((l) => l.nome || l.origem);
    if (!linhas.length) throw new Error('Informe ao menos uma linha na flight list.');
    return linhas;
  }
  if (!Array.isArray(bruto)) throw new Error('O checklist é uma lista de itens.');
  const itens = bruto.map((i) => texto(i, 300)).filter(Boolean);
  if (!itens.length) throw new Error('Informe ao menos um item no checklist.');
  return itens;
}

const NOME_REPETIDO = 'Já existe um modelo com este nome neste tipo.';

async function porId(db: Db, id: string) {
  const [m] = await db.select().from(modeloDocumento).where(eq(modeloDocumento.id, id));
  if (!m) throw new Error('Modelo não encontrado.');
  return m;
}

export async function listarModelos(
  db: Db,
  a: Acesso,
  tipo: TipoModelo,
  opcoes: { incluirArquivados?: boolean } = {},
): Promise<ModeloDocumento[]> {
  exigir(a, 'producao', 'ver');
  validar(tipoSchema, tipo);
  const linhas = await db
    .select()
    .from(modeloDocumento)
    .where(opcoes.incluirArquivados ? eq(modeloDocumento.tipo, tipo) : and(eq(modeloDocumento.tipo, tipo), eq(modeloDocumento.arquivado, false)))
    .orderBy(asc(modeloDocumento.criadoEm), asc(modeloDocumento.nome));
  return linhas as ModeloDocumento[];
}

/** Todos os modelos ativos, por tipo (para a tela de Configuração e o seletor da ficha). */
export async function listarTodosOsModelos(db: Db, a: Acesso): Promise<Record<TipoModelo, ModeloDocumento[]>> {
  exigir(a, 'producao', 'ver');
  const linhas = (await db.select().from(modeloDocumento).where(eq(modeloDocumento.arquivado, false)).orderBy(asc(modeloDocumento.criadoEm))) as ModeloDocumento[];
  return Object.fromEntries(TIPOS_MODELO_DOCUMENTO.map((t) => [t, linhas.filter((l) => l.tipo === t)])) as Record<TipoModelo, ModeloDocumento[]>;
}

/** Conteúdo do modelo padrão do tipo, ou null se não houver. Leitura interna (criação da ficha). */
export async function modeloPadrao(db: Db, tipo: TipoModelo): Promise<unknown | null> {
  const [m] = await db
    .select({ conteudo: modeloDocumento.conteudo })
    .from(modeloDocumento)
    .where(and(eq(modeloDocumento.tipo, tipo), eq(modeloDocumento.padrao, true), eq(modeloDocumento.arquivado, false)));
  return m ? m.conteudo : null;
}

/** Já existiu algum modelo deste tipo? Se sim, a Configuração antiga não volta a valer. */
export async function tipoTemModelos(db: Db, tipo: TipoModelo): Promise<boolean> {
  const [m] = await db.select({ id: modeloDocumento.id }).from(modeloDocumento).where(eq(modeloDocumento.tipo, tipo)).limit(1);
  return !!m;
}

export async function criarModelo(
  db: Db,
  a: Acesso,
  dados: { tipo: TipoModelo; nome: string; conteudo: unknown; padrao?: boolean },
): Promise<string> {
  exigirAdministrador(a);
  const tipo = validar(tipoSchema, dados.tipo);
  const nome = validar(nomeSchema, dados.nome);
  const conteudo = validarConteudo(tipo, dados.conteudo);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [repetido] = await tx.select({ id: modeloDocumento.id }).from(modeloDocumento).where(and(eq(modeloDocumento.tipo, tipo), eq(modeloDocumento.nome, nome)));
    if (repetido) throw new Error(NOME_REPETIDO);
    const [padrao] = await tx
      .select({ id: modeloDocumento.id })
      .from(modeloDocumento)
      .where(and(eq(modeloDocumento.tipo, tipo), eq(modeloDocumento.padrao, true), eq(modeloDocumento.arquivado, false)));
    // O primeiro modelo do tipo já nasce padrão. Pedir padrão troca o anterior na mesma transação.
    const viraPadrao = !padrao || !!dados.padrao;
    if (padrao && viraPadrao) await tx.update(modeloDocumento).set({ padrao: false }).where(eq(modeloDocumento.id, padrao.id));
    const [m] = await tx.insert(modeloDocumento).values({ tipo, nome, conteudo, padrao: viraPadrao }).returning({ id: modeloDocumento.id });
    return m!.id;
  });
}

export async function editarModelo(db: Db, a: Acesso, id: string, dados: { nome?: string; conteudo?: unknown }): Promise<void> {
  exigirAdministrador(a);
  const atual = await porId(db, id);
  const nome = dados.nome === undefined ? undefined : validar(nomeSchema, dados.nome);
  const conteudo = dados.conteudo === undefined ? undefined : validarConteudo(atual.tipo as TipoModelo, dados.conteudo);
  await executarComo(db, a.usuarioId, async (tx) => {
    if (nome !== undefined && nome !== atual.nome) {
      const [repetido] = await tx.select({ id: modeloDocumento.id }).from(modeloDocumento).where(and(eq(modeloDocumento.tipo, atual.tipo), eq(modeloDocumento.nome, nome)));
      if (repetido) throw new Error(NOME_REPETIDO);
    }
    await tx
      .update(modeloDocumento)
      .set({ ...(nome !== undefined && { nome }), ...(conteudo !== undefined && { conteudo }) })
      .where(eq(modeloDocumento.id, id));
  });
}

/** Marca como padrão do tipo. Tira o padrão anterior na mesma transação. */
export async function marcarPadrao(db: Db, a: Acesso, id: string): Promise<void> {
  exigirAdministrador(a);
  const m = await porId(db, id);
  if (m.arquivado) throw new Error('Modelo arquivado não pode ser o padrão.');
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(modeloDocumento).set({ padrao: false }).where(and(eq(modeloDocumento.tipo, m.tipo), eq(modeloDocumento.padrao, true)));
    await tx.update(modeloDocumento).set({ padrao: true }).where(eq(modeloDocumento.id, id));
  });
}

/** Arquiva o modelo. Se era o padrão, o tipo fica sem padrão. */
export async function arquivarModelo(db: Db, a: Acesso, id: string): Promise<void> {
  exigirAdministrador(a);
  await porId(db, id);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(modeloDocumento).set({ arquivado: true, padrao: false }).where(eq(modeloDocumento.id, id));
  });
}
