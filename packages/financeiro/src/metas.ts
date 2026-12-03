/**
 * Centro de Metas: metas próprias do PJ ou do PF, com valor-alvo, ícone e progresso.
 * O progresso vem de um valor informado (manual) ou do saldo realizado dos caixas do escopo.
 * Remover arquiva (nada é apagado). Concluída vai para o quadro de metas concluídas.
 */
import { and, asc, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { meta } from '@djboss/db/schema';
import { executarComo, exigir, tem, type Acesso } from '@djboss/core';
import type { Escopo } from './escopo';
import { validar } from './validar';
import { saldosPorCaixa } from './visoes';

import { ICONES_META, type IconeMeta } from './metas-icones';

export * from './metas-icones';

const icones = ICONES_META.map((i) => i.valor) as [IconeMeta, ...IconeMeta[]];

const esquemaMeta = z.object({
  escopo: z.enum(['pj', 'pf'], 'Escolha se a meta é do PJ ou do PF.'),
  nome: z.string().trim().min(1, 'Dê um nome para a meta.').max(80, 'Nome: no máximo 80 caracteres.'),
  valorAlvoCentavos: z.number().int().positive('Informe um valor-alvo maior que zero.'),
  icone: z.enum(icones).default('alvo'),
  fonte: z.enum(['manual', 'saldo_escopo']).default('manual'),
  valorAtualCentavos: z.number().int().min(0, 'O valor atual não pode ser negativo.').default(0),
});

export interface MetaComProgresso {
  id: string;
  escopo: Escopo;
  nome: string;
  icone: string;
  fonte: 'manual' | 'saldo_escopo';
  valorAlvoCentavos: number;
  valorAtualCentavos: number;
  /** 0 a 100. */
  percentual: number;
  concluidaEm: Date | null;
  /** Concluída agora e a comemoração ainda não apareceu. */
  comemorar: boolean;
}

export const percentualDaMeta = (atual: number, alvo: number) => Math.max(0, Math.min(100, Math.floor((atual * 100) / alvo)));

export async function criarMeta(db: Db, acesso: Acesso, dados: z.input<typeof esquemaMeta>): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaMeta, dados);
  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx
      .insert(meta)
      .values({ ...d, criadoPor: acesso.usuarioId })
      .returning({ id: meta.id });
    return m!.id;
  });
}

const esquemaEdicao = esquemaMeta.omit({ escopo: true }).partial();

export async function editarMeta(db: Db, acesso: Acesso, id: string, dados: z.input<typeof esquemaEdicao>): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const d = validar(esquemaEdicao, dados);
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const [m] = await tx.select().from(meta).where(eq(meta.id, id));
    if (!m) throw new Error('Meta não encontrada.');
    await tx.update(meta).set(d).where(eq(meta.id, id));
  });
}

export async function removerMeta(db: Db, acesso: Acesso, id: string): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  await executarComo(db, acesso.usuarioId, (tx) => tx.update(meta).set({ ativo: false }).where(eq(meta.id, id)));
}

export async function marcarComemorada(db: Db, acesso: Acesso, id: string): Promise<void> {
  exigir(acesso, 'financeiro', 'ver');
  await executarComo(db, acesso.usuarioId, (tx) =>
    tx.update(meta).set({ comemoradaEm: new Date() }).where(and(eq(meta.id, id), isNull(meta.comemoradaEm))),
  );
}

/**
 * Metas ativas com o progresso atualizado. A que chega ao alvo é marcada como concluída
 * (uma vez só; se o saldo cair depois, ela continua concluída).
 */
export async function listarMetas(
  db: Db,
  acesso: Acesso,
  o: { escopo?: Escopo; concluidas?: boolean } = {},
): Promise<MetaComProgresso[]> {
  exigir(acesso, 'financeiro', 'ver');
  const linhas = await db
    .select()
    .from(meta)
    .where(
      and(
        eq(meta.ativo, true),
        o.escopo ? eq(meta.escopo, o.escopo) : undefined,
        o.concluidas === true ? isNotNull(meta.concluidaEm) : o.concluidas === false ? isNull(meta.concluidaEm) : undefined,
      ),
    )
    .orderBy(o.concluidas ? desc(meta.concluidaEm) : asc(meta.criadoEm));

  const saldoDo: Partial<Record<Escopo, number>> = {};
  const saldo = async (e: Escopo) => {
    if (saldoDo[e] === undefined) saldoDo[e] = (await saldosPorCaixa(db, acesso, e)).reduce((s, c) => s + c.saldoCentavos, 0);
    return saldoDo[e]!;
  };

  const r: MetaComProgresso[] = [];
  for (const m of linhas) {
    const atual = m.fonte === 'saldo_escopo' ? Math.max(0, await saldo(m.escopo)) : m.valorAtualCentavos;
    let concluidaEm = m.concluidaEm;
    if (!concluidaEm && atual >= m.valorAlvoCentavos) {
      concluidaEm = new Date();
      if (tem(acesso, 'financeiro', 'editar')) {
        await executarComo(db, acesso.usuarioId, (tx) => tx.update(meta).set({ concluidaEm }).where(eq(meta.id, m.id)));
      }
    }
    if (o.concluidas === false && concluidaEm) {
      // Acabou de ser concluída: ainda aparece aqui uma vez, para a comemoração.
      if (m.comemoradaEm) continue;
    }
    r.push({
      id: m.id,
      escopo: m.escopo,
      nome: m.nome,
      icone: m.icone,
      fonte: m.fonte,
      valorAlvoCentavos: m.valorAlvoCentavos,
      valorAtualCentavos: atual,
      percentual: concluidaEm ? 100 : percentualDaMeta(atual, m.valorAlvoCentavos),
      concluidaEm,
      comemorar: !!concluidaEm && !m.comemoradaEm,
    });
  }
  return r;
}
