/**
 * Repasse / divisão de lucros da agência para o artista.
 *
 * Cada artista tem `percentualAgenciaBp` (pontos-base, ex. 2000 = 20%). O repasse
 * é um lançamento de despesa na categoria "Repasse a Artista" (caixa PJ), auditável,
 * ligado ao artista via `pago_por_pessoa_id`. O cálculo incide sobre o
 * cachê do artista (ou sobre a base que o contrato definir) — o percentual fica no
 * contrato da pessoa (`percentualAgenciaBp`), não é 50% fixo global.
 *
 * Valores em centavos inteiros. Nunca float.
 */

import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { caixa, categoria, lancamento, pessoa } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { mesDe, hojeEmSaoPaulo } from './regras';
import { validar } from './validar';

export interface ArtistaParaRepasse {
  id: string;
  nomeCompleto: string;
  nomeArtistico: string | null;
  tipoPessoa: string | null;
  percentualAgenciaBp: number | null;
  pix: string | null;
}

export interface RepasseArtistaLinha {
  id: string;
  artistaId: string;
  artistaNome: string;
  descricao: string;
  valorCentavos: number;
  competencia: string;
  vencimento: string;
  status: 'previsto' | 'pago' | 'cancelado';
  dataPagamento: string | null;
  contaId: string | null;
  caixaId: string;
  criadoPor: string | null;
  criadoEm: string;
}

const CATEGORIA_REPASSE_NOME = 'Repasse a Artista';

/** Garante a categoria PJ dedicada a repasse de artista. Cria se não existir. */
async function garantirCategoriaRepasse(db: Db): Promise<string> {
  const [existe] = await db
    .select({ id: categoria.id })
    .from(categoria)
    .where(eq(categoria.nome, CATEGORIA_REPASSE_NOME));
  if (existe) return existe.id;

  const [c] = await db
    .insert(categoria)
    .values({
      nome: CATEGORIA_REPASSE_NOME,
      tipo: 'despesa',
      escopo: 'pj',
      ativo: true,
    })
    .returning({ id: categoria.id });
  return c!.id;
}

/** Lista artistas cadastrados (tipoPessoa 'artista' ou função 'Artista'), com percentual de comissão. */
export async function listarArtistasParaRepasse(db: Db, acesso: Acesso): Promise<ArtistaParaRepasse[]> {
  exigir(acesso, 'financeiro', 'ver');

  const artistas = await db
    .select({
      id: pessoa.id,
      nomeCompleto: pessoa.nomeCompleto,
      nomeArtistico: pessoa.nomeArtistico,
      tipoPessoa: pessoa.tipoPessoa,
      percentualAgenciaBp: pessoa.percentualAgenciaBp,
      pix: pessoa.pix,
    })
    .from(pessoa)
    .where(and(vivo(pessoa), eq(pessoa.tipoPessoa, 'artista')))
    .orderBy(asc(pessoa.nomeCompleto));

  return artistas;
}

/** Registra um repasse da agência para o artista. Cria lançamento de despesa categoria "Repasse a Artista". */
export async function registrarRepasseArtista(
  db: Db,
  acesso: Acesso,
  dados: {
    artistaId: string;
    valorCentavos: number;
    descricao?: string;
    competencia?: string;
    vencimento?: string;
    caixaId?: string | null;
    contaId?: string | null;
  },
): Promise<string> {
  exigir(acesso, 'financeiro', 'editar');
  const v = validar(
    z.object({
      artistaId: z.uuid('Escolha o artista.'),
      valorCentavos: z.number().int().positive('Informe um valor maior que zero.'),
      descricao: z.string().trim().optional(),
      competencia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Competência no formato AAAA-MM-DD.').optional(),
      vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Vencimento no formato AAAA-MM-DD.').optional(),
      caixaId: z.string().uuid().nullish().optional(),
      contaId: z.string().uuid().nullish().optional(),
    }),
    dados,
  );

  return executarComo(db, acesso.usuarioId, async (tx) => {
    const [p] = await tx
      .select({ id: pessoa.id, nomeCompleto: pessoa.nomeCompleto, tipoPessoa: pessoa.tipoPessoa })
      .from(pessoa)
      .where(and(eq(pessoa.id, v.artistaId), vivo(pessoa)));
    if (!p || p.tipoPessoa !== 'artista') throw new Error('Pessoa não é um artista cadastrado.');

    const categoriaId = await garantirCategoriaRepasse(tx);

    let caixaId = v.caixaId;
    if (!caixaId) {
      const [cx] = await tx.select().from(caixa).where(eq(caixa.tipo, 'operacional_pj')).limit(1);
      if (!cx) throw new Error('Caixa operacional PJ não encontrado.');
      caixaId = cx.id;
    }

    const competencia = v.competencia ?? mesDe(hojeEmSaoPaulo());
    const vencimento = v.vencimento ?? `${competencia.slice(0, 7)}-10`;

    const [l] = await tx
      .insert(lancamento)
      .values({
        tipo: 'despesa' as const,
        status: 'previsto' as const,
        tipoDespesa: 'eventual' as const,
        categoriaId,
        descricao: `${p.nomeCompleto} — ${v.descricao ?? 'Repasse da agência'}`,
        valorCentavos: v.valorCentavos,
        competencia,
        vencimento,
        caixaId: caixaId!,
        contaId: v.contaId ?? null,
        formaPagamento: 'pix' as const,
        pagoPorPessoaId: v.artistaId,
        criadoPor: acesso.usuarioId,
      })
      .returning({ id: lancamento.id });

    return l!.id;
  });
}

/** Histórico de repasses de um artista (ou todos se artistaId omitido). */
export async function listarRepassesArtista(
  db: Db,
  acesso: Acesso,
  artistaId?: string | null,
): Promise<RepasseArtistaLinha[]> {
  exigir(acesso, 'financeiro', 'ver');
  const categoriaId = await db
    .select({ id: categoria.id })
    .from(categoria)
    .where(eq(categoria.nome, CATEGORIA_REPASSE_NOME));
  if (!categoriaId.length) return [];

  const catId = categoriaId[0]!.id;
  const r = await db
    .select({
      id: lancamento.id,
      artistaId: lancamento.pagoPorPessoaId,
      artistaNome: pessoa.nomeCompleto,
      descricao: lancamento.descricao,
      valorCentavos: lancamento.valorCentavos,
      competencia: lancamento.competencia,
      vencimento: lancamento.vencimento,
      status: lancamento.status,
      dataPagamento: lancamento.dataPagamento,
      contaId: lancamento.contaId,
      caixaId: lancamento.caixaId,
      criadoPor: lancamento.criadoPor,
      criadoEm: lancamento.criadoEm,
    })
    .from(lancamento)
    .leftJoin(pessoa, eq(pessoa.id, lancamento.pagoPorPessoaId))
    .where(
      and(
        eq(lancamento.categoriaId, catId),
        vivo(lancamento),
        artistaId ? eq(lancamento.pagoPorPessoaId, artistaId) : sql`true`,
      ),
    )
    .orderBy(desc(lancamento.vencimento), desc(lancamento.criadoEm));

  return r.map((x) => ({
    id: x.id,
    artistaId: x.artistaId!,
    artistaNome: x.artistaNome ?? '',
    descricao: x.descricao,
    valorCentavos: Number(x.valorCentavos ?? 0),
    competencia: x.competencia,
    vencimento: x.vencimento,
    status: x.status,
    dataPagamento: x.dataPagamento ?? null,
    contaId: x.contaId ?? null,
    caixaId: x.caixaId,
    criadoPor: x.criadoPor ?? null,
    criadoEm: x.criadoEm.toISOString(),
  }));
}
