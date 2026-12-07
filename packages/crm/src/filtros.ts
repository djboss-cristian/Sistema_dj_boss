/**
 * Filtros combinados salvos com nome ("Paraná, sem show há 6 meses"). São de quem salvou.
 * Aplicar um filtro passa pela lista de clientes, que sempre respeita a carteira.
 */
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { filtroSalvo } from '@djboss/db/schema';
import { AcessoNegado, executarComo, exigir, type Acesso } from '@djboss/core';
import { DIAS_SEMANA } from './regras';

/** Os filtros do CRM são os da tela 'crm'; os de outras telas (Explorar gastos) não aparecem aqui. */
const TELA = 'crm';
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const opcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);
const id = z
  .union([z.uuid(), z.literal('')])
  .optional()
  .transform((v) => v || undefined);

export const esquemaCriterios = z
  .object({
    termo: opcional(80),
    cidade: opcional(100),
    uf: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => v || undefined)
      .refine((v) => v == null || UFS.includes(v), 'UF inválida.'),
    dia: z
      .string()
      .optional()
      .transform((v) => v || undefined)
      .refine((v) => v == null || DIAS_SEMANA.some((d) => d.valor === v), 'Dia de funcionamento inválido.'),
    semShowMeses: z.number().int().min(1, 'Tempo sem show: de 1 a 120 meses.').max(120, 'Tempo sem show: de 1 a 120 meses.').optional(),
    etiquetaId: id,
    estagioId: id,
    incompletos: z.boolean().optional(),
  })
  .strip();

export type CriteriosFiltro = z.output<typeof esquemaCriterios>;

function validarCriterios(dados: unknown): CriteriosFiltro {
  const r = esquemaCriterios.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  if (!Object.values(r.data).some((v) => v !== undefined && v !== false)) throw new Error('Escolha pelo menos um filtro antes de salvar.');
  return r.data;
}

export async function salvarFiltro(db: Db, a: Acesso, nome: string, criterios: unknown): Promise<string> {
  exigir(a, 'crm', 'ver');
  const n = nome?.trim();
  if (!n) throw new Error('Dê um nome ao filtro.');
  if (n.length > 80) throw new Error('Nome do filtro: no máximo 80 caracteres.');
  const c = validarCriterios(criterios);
  const [existe] = await db.select({ id: filtroSalvo.id }).from(filtroSalvo).where(and(eq(filtroSalvo.usuarioId, a.usuarioId), eq(filtroSalvo.tela, TELA), eq(filtroSalvo.nome, n)));
  if (existe) throw new Error('Já existe um filtro seu com esse nome.');
  return executarComo(db, a.usuarioId, async (tx) => {
    const [f] = await tx.insert(filtroSalvo).values({ usuarioId: a.usuarioId, tela: TELA, nome: n, criterios: c }).returning({ id: filtroSalvo.id });
    return f!.id;
  });
}

export async function listarFiltros(db: Db, a: Acesso): Promise<{ id: string; nome: string; criterios: CriteriosFiltro }[]> {
  exigir(a, 'crm', 'ver');
  const linhas = await db.select().from(filtroSalvo).where(and(eq(filtroSalvo.usuarioId, a.usuarioId), eq(filtroSalvo.tela, TELA))).orderBy(asc(filtroSalvo.nome));
  return linhas.map((f) => ({ id: f.id, nome: f.nome, criterios: esquemaCriterios.parse(f.criterios) }));
}

export async function apagarFiltro(db: Db, a: Acesso, id: string): Promise<void> {
  exigir(a, 'crm', 'ver');
  const [f] = await db.select().from(filtroSalvo).where(eq(filtroSalvo.id, id));
  if (!f || f.usuarioId !== a.usuarioId || f.tela !== TELA) throw new AcessoNegado('Este filtro não é seu.');
  await executarComo(db, a.usuarioId, (tx) => tx.delete(filtroSalvo).where(eq(filtroSalvo.id, id)));
}
