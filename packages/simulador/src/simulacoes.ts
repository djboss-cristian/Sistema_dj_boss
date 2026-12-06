/**
 * Simulações salvas, rotas reutilizáveis e modelos da aba Outros.
 * Quem usa: CRM (vendedor) ou Financeiro. A análise interna (custos, rateio, margem, marcador) só sai
 * para quem tem Financeiro; o vendedor vê as entradas e a proposta externa.
 */
import { and, desc, eq, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { cliente, modeloOutros, rotaSalva, simulacao, usuario } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, tem, type Acesso } from '@djboss/core';
import { contextoDeMargem } from '@djboss/eventos';
import { lerConfiguracao } from '@djboss/financeiro';
import { calcularSimulacao, propostaExterna, validarEntrada, type AnaliseSimulacao, type EntradaSimulacao, type PropostaExterna } from './regras';

export const podeUsarSimulador = (a: Acesso) => tem(a, 'crm', 'ver') || tem(a, 'financeiro', 'ver');
export const podeEditarSimulador = (a: Acesso) => tem(a, 'crm', 'editar') || tem(a, 'financeiro', 'editar');
/** Análise interna: só quem tem Financeiro. */
export const veAnaliseInterna = (a: Acesso) => tem(a, 'financeiro', 'ver');

function exigirUso(a: Acesso, editar = false) {
  if (!(editar ? podeEditarSimulador(a) : podeUsarSimulador(a))) throw new AcessoNegado();
}

function validar<T>(esquema: z.ZodType<T>, dados: unknown): T {
  const r = esquema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  return r.data;
}

/** Cliente da simulação precisa estar na carteira de quem simula (o administrador vê todas). */
async function conferirCliente(db: Db, a: Acesso, clienteId: string | null) {
  if (!clienteId) return null;
  const [c] = await db.select({ nome: cliente.nome, carteira: cliente.carteiraVendedorId }).from(cliente).where(and(eq(cliente.id, clienteId), vivo(cliente)));
  if (!c) throw new Error('Cliente não encontrado.');
  if (!ehAdministrador(a) && !veAnaliseInterna(a) && c.carteira !== a.usuarioId) throw new AcessoNegado('Este cliente não está na sua carteira.');
  return c.nome;
}

/** Quem vê uma simulação: administrador e Financeiro, todas; os outros, as que criaram ou de clientes da carteira. */
function filtroVisivel(a: Acesso): SQL | undefined {
  if (ehAdministrador(a) || veAnaliseInterna(a)) return undefined;
  return or(eq(simulacao.criadoPor, a.usuarioId), eq(cliente.carteiraVendedorId, a.usuarioId));
}

// ---------------------------------------------------------------------------
// Simulações
// ---------------------------------------------------------------------------

const esquemaCabecalho = z.object({
  titulo: z.string().trim().min(1, 'Dê um nome à simulação.').max(150, 'Nome: no máximo 150 caracteres.'),
  clienteId: z
    .union([z.uuid(), z.literal('')])
    .nullish()
    .transform((v) => v || null),
});

export async function salvarSimulacao(
  db: Db,
  a: Acesso,
  dados: { id?: string; titulo: string; clienteId?: string | null; entrada: unknown },
): Promise<string> {
  exigirUso(a, true);
  const cab = validar(esquemaCabecalho, dados);
  const entrada = validarEntrada(dados.entrada);
  await conferirCliente(db, a, cab.clienteId);
  const valores = { titulo: cab.titulo, clienteId: cab.clienteId, data: entrada.data, cacheCentavos: entrada.cacheCentavos, entrada };
  if (dados.id) {
    await obterRegistro(db, a, dados.id);
    await executarComo(db, a.usuarioId, (tx) =>
      tx.update(simulacao).set({ ...valores, atualizadoPor: a.usuarioId, atualizadoEm: new Date() }).where(eq(simulacao.id, dados.id!)),
    );
    return dados.id;
  }
  return executarComo(db, a.usuarioId, async (tx) => {
    const [s] = await tx.insert(simulacao).values({ ...valores, criadoPor: a.usuarioId }).returning({ id: simulacao.id });
    return s!.id;
  });
}

async function obterRegistro(db: Db, a: Acesso, id: string) {
  exigirUso(a);
  const [r] = await db
    .select({ s: simulacao, clienteNome: cliente.nome })
    .from(simulacao)
    .leftJoin(cliente, eq(cliente.id, simulacao.clienteId))
    .where(and(eq(simulacao.id, id), filtroVisivel(a)));
  if (!r) throw new AcessoNegado('Simulação não encontrada.');
  return r;
}

export interface DetalheSimulacao {
  id: string;
  titulo: string;
  clienteId: string | null;
  clienteNome: string | null;
  entrada: EntradaSimulacao;
  /** Só para quem tem Financeiro; para os outros, null. */
  analise: AnaliseSimulacao | null;
  podeEditar: boolean;
  atualizadoEm: Date;
}

export async function obterSimulacao(db: Db, a: Acesso, id: string): Promise<DetalheSimulacao> {
  const { s, clienteNome } = await obterRegistro(db, a, id);
  const entrada = validarEntrada(s.entrada);
  return {
    id: s.id,
    titulo: s.titulo,
    clienteId: s.clienteId,
    clienteNome,
    entrada,
    analise: veAnaliseInterna(a) ? await analisar(db, a, entrada) : null,
    podeEditar: podeEditarSimulador(a),
    atualizadoEm: s.atualizadoEm ?? s.criadoEm,
  };
}

/** Análise interna com o custo fixo, os shows do mês, a alíquota e o marcador da Configuração. */
export async function analisar(db: Db, a: Acesso, entrada: EntradaSimulacao): Promise<AnaliseSimulacao> {
  if (!veAnaliseInterna(a)) throw new AcessoNegado('A análise interna é só para quem tem acesso ao Financeiro.');
  return calcularSimulacao(entrada, await contextoDeMargem(db, a, entrada.data));
}

export async function listarSimulacoes(db: Db, a: Acesso) {
  exigirUso(a);
  return db
    .select({
      id: simulacao.id,
      titulo: simulacao.titulo,
      data: simulacao.data,
      cacheCentavos: simulacao.cacheCentavos,
      clienteNome: cliente.nome,
      autor: usuario.nome,
      atualizadoEm: simulacao.atualizadoEm,
      criadoEm: simulacao.criadoEm,
    })
    .from(simulacao)
    .leftJoin(cliente, eq(cliente.id, simulacao.clienteId))
    .innerJoin(usuario, eq(usuario.id, simulacao.criadoPor))
    .where(filtroVisivel(a))
    .orderBy(desc(simulacao.criadoEm))
    .limit(200);
}

/** Proposta para o contratante: montada só com cachê, data, cidade e o que está incluído. */
export async function propostaDaSimulacao(db: Db, a: Acesso, id: string): Promise<PropostaExterna> {
  const { s, clienteNome } = await obterRegistro(db, a, id);
  const nome = await lerConfiguracao(db, 'nome_exibicao');
  return propostaExterna(validarEntrada(s.entrada), {
    titulo: s.titulo,
    contratante: clienteNome,
    nomeExibicao: typeof nome === 'string' && nome.trim() ? nome : 'DJ Boss',
  });
}

// ---------------------------------------------------------------------------
// Rotas salvas e modelos da aba Outros
// ---------------------------------------------------------------------------

const esquemaRota = z.object({
  nome: z.string().trim().min(1, 'Dê um nome à rota.').max(120),
  origem: z.string().trim().min(1, 'Informe a origem.').max(120),
  destino: z.string().trim().min(1, 'Informe o destino.').max(120),
  segundaCidade: z.string().trim().max(120).nullish().transform((v) => v || null),
  distanciaKm: z.number().int().min(0).max(20_000),
  pedagios: z.array(z.object({ nome: z.string().trim().min(1).max(80), valorCentavos: z.number().int().positive() })).max(30),
});

export async function salvarRota(db: Db, a: Acesso, dados: z.input<typeof esquemaRota>): Promise<string> {
  exigirUso(a, true);
  const d = validar(esquemaRota, dados);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [r] = await tx.insert(rotaSalva).values({ ...d, criadoPor: a.usuarioId }).returning({ id: rotaSalva.id });
    return r!.id;
  });
}

export async function listarRotas(db: Db, a: Acesso) {
  exigirUso(a);
  return db.select().from(rotaSalva).where(eq(rotaSalva.ativo, true)).orderBy(rotaSalva.nome);
}

export async function obterRota(db: Db, a: Acesso, id: string) {
  exigirUso(a);
  const [r] = await db.select().from(rotaSalva).where(and(eq(rotaSalva.id, id), eq(rotaSalva.ativo, true)));
  return r ? { ...r, pedagios: r.pedagios as { nome: string; valorCentavos: number }[] } : null;
}

export async function desativarRota(db: Db, a: Acesso, id: string): Promise<void> {
  exigirUso(a, true);
  await executarComo(db, a.usuarioId, (tx) => tx.update(rotaSalva).set({ ativo: false }).where(eq(rotaSalva.id, id)));
}

const esquemaModelo = z.object({
  nome: z.string().trim().min(1, 'Dê um nome ao modelo.').max(120),
  itens: z
    .array(
      z.object({
        nome: z.string().trim().min(1).max(80),
        valorCentavos: z.number().int().positive(),
        pessoas: z.number().int().min(1).max(60).nullish().transform((v) => v ?? null),
        observacao: z.string().trim().max(200).nullish().transform((v) => v || null),
      }),
    )
    .min(1, 'O modelo precisa de pelo menos um custo.')
    .max(30),
});

export async function salvarModelo(db: Db, a: Acesso, dados: z.input<typeof esquemaModelo>): Promise<string> {
  exigirUso(a, true);
  const d = validar(esquemaModelo, dados);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [m] = await tx.insert(modeloOutros).values({ ...d, criadoPor: a.usuarioId }).returning({ id: modeloOutros.id });
    return m!.id;
  });
}

export async function listarModelos(db: Db, a: Acesso) {
  exigirUso(a);
  return db.select().from(modeloOutros).where(eq(modeloOutros.ativo, true)).orderBy(modeloOutros.nome);
}

export async function obterModelo(db: Db, a: Acesso, id: string) {
  exigirUso(a);
  const [m] = await db.select().from(modeloOutros).where(and(eq(modeloOutros.id, id), eq(modeloOutros.ativo, true)));
  return m ? { ...m, itens: m.itens as { nome: string; valorCentavos: number; pessoas: number | null; observacao: string | null }[] } : null;
}

export async function desativarModelo(db: Db, a: Acesso, id: string): Promise<void> {
  exigirUso(a, true);
  await executarComo(db, a.usuarioId, (tx) => tx.update(modeloOutros).set({ ativo: false }).where(eq(modeloOutros.id, id)));
}
