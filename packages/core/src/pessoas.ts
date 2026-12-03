import { and, asc, eq, ilike, isNull, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { funcao, pessoa } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, tem, type Acesso } from './acesso';
import { normalizarTelefone } from './contato';
import { cpfValido, mascararCpf } from './formatos';

/** Campos que contam para a ficha estar completa. */
export const CAMPOS_FICHA_COMPLETA = ['nomeCompleto', 'cpf', 'nascimento', 'email', 'whatsapp', 'endereco'] as const;

const ROTULOS: Record<(typeof CAMPOS_FICHA_COMPLETA)[number], string> = {
  nomeCompleto: 'Nome completo',
  cpf: 'CPF',
  nascimento: 'Data de nascimento',
  email: 'E-mail',
  whatsapp: 'WhatsApp',
  endereco: 'Endereço',
};

/** Rótulos (pt-BR) dos campos da ficha que ainda estão vazios. */
export function camposFaltando(p: Partial<Record<(typeof CAMPOS_FICHA_COMPLETA)[number], string | null>>): string[] {
  return CAMPOS_FICHA_COMPLETA.filter((c) => !p[c]?.toString().trim()).map((c) => ROTULOS[c]);
}

const vazioVira = <T extends z.ZodTypeAny>(s: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), s);

const texto = vazioVira(z.string().trim().nullable().optional());

export const esquemaPessoa = z.object({
  nomeCompleto: z.string().trim().min(1, 'Informe o nome completo.'),
  nomeArtistico: texto,
  funcaoId: vazioVira(z.string().uuid().nullable().optional()),
  grupoId: vazioVira(z.string().uuid().nullable().optional()),
  cpf: vazioVira(
    z
      .string()
      .nullable()
      .optional()
      .transform((v, ctx) => {
        if (v == null) return v;
        const d = v.replace(/\D/g, '');
        if (!cpfValido(d)) {
          ctx.addIssue({ code: 'custom', message: 'CPF inválido.' });
          return z.NEVER;
        }
        return d;
      }),
  ),
  rg: texto,
  nascimento: vazioVira(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a data no formato AAAA-MM-DD.').nullable().optional()),
  email: vazioVira(z.string().trim().toLowerCase().email('E-mail inválido.').nullable().optional()),
  whatsapp: vazioVira(
    z
      .string()
      .nullable()
      .optional()
      .transform((v, ctx) => {
        if (v == null) return v;
        try {
          return normalizarTelefone(v);
        } catch (e) {
          ctx.addIssue({ code: 'custom', message: (e as Error).message });
          return z.NEVER;
        }
      }),
  ),
  endereco: texto,
  emergenciaNome: texto,
  emergenciaTelefone: texto,
  pix: texto,
  observacoes: texto,
  fotoCaminho: texto,
});

export type DadosPessoa = z.input<typeof esquemaPessoa>;

const podeEditar = (a: Acesso) => ehAdministrador(a) || tem(a, 'producao', 'editar');
const podeVer = (a: Acesso) => ehAdministrador(a) || tem(a, 'producao', 'ver');

function exigirEditar(a: Acesso): void {
  if (!podeEditar(a)) throw new AcessoNegado();
}
function exigirVer(a: Acesso): void {
  if (!podeVer(a)) throw new AcessoNegado();
}

export interface PessoaNaLista {
  id: string;
  nomeCompleto: string;
  nomeArtistico: string | null;
  funcao: string | null;
  grupoId: string | null;
  temAcesso: boolean;
  completa: boolean;
  /** Rótulos dos campos da ficha que faltam preencher. */
  faltando: string[];
  cpf: string | null;
  email: string | null;
  whatsapp: string | null;
}

export async function criarPessoa(db: Db, a: Acesso, dados: DadosPessoa): Promise<string> {
  exigirEditar(a);
  const v = esquemaPessoa.parse(dados);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [p] = await tx
      .insert(pessoa)
      .values({ ...v, criadoPor: a.usuarioId })
      .returning({ id: pessoa.id });
    return p!.id;
  });
}

export async function editarPessoa(db: Db, a: Acesso, id: string, dados: Partial<DadosPessoa>): Promise<void> {
  exigirEditar(a);
  const v = esquemaPessoa.partial().parse(dados);
  const campos = Object.fromEntries(Object.entries(v).filter(([, valor]) => valor !== undefined));
  if (Object.keys(campos).length === 0) return;
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(pessoa).set(campos).where(and(eq(pessoa.id, id), isNull(pessoa.apagadoEm)));
  });
}

export async function moverPessoa(db: Db, a: Acesso, id: string, grupoId: string | null): Promise<void> {
  exigirEditar(a);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(pessoa).set({ grupoId }).where(and(eq(pessoa.id, id), isNull(pessoa.apagadoEm)));
  });
}

export async function listarPessoas(
  db: Db,
  a: Acesso,
  f: { grupoId?: string; busca?: string } = {},
): Promise<PessoaNaLista[]> {
  exigirVer(a);
  const completo = podeEditar(a);
  const filtros: (SQL | undefined)[] = [isNull(pessoa.apagadoEm)];
  if (f.grupoId) filtros.push(eq(pessoa.grupoId, f.grupoId));
  const busca = f.busca?.trim();
  if (busca) {
    const padrao = `%${busca.replace(/[\\%_]/g, '\\$&')}%`;
    filtros.push(or(ilike(pessoa.nomeCompleto, padrao), ilike(pessoa.nomeArtistico, padrao)));
  }
  const linhas = await db
    .select({ p: pessoa, funcaoNome: funcao.nome })
    .from(pessoa)
    .leftJoin(funcao, eq(pessoa.funcaoId, funcao.id))
    .where(and(...filtros))
    .orderBy(asc(pessoa.nomeCompleto));
  return linhas.map(({ p, funcaoNome }) => ({
    id: p.id,
    nomeCompleto: p.nomeCompleto,
    nomeArtistico: p.nomeArtistico,
    funcao: funcaoNome,
    grupoId: p.grupoId,
    temAcesso: p.usuarioId !== null,
    completa: camposFaltando(p).length === 0,
    faltando: camposFaltando(p),
    cpf: p.cpf && (completo ? p.cpf : mascararCpf(p.cpf)),
    email: p.email,
    whatsapp: p.whatsapp,
  }));
}

export async function obterPessoa(db: Db, a: Acesso, id: string) {
  exigirVer(a);
  const [linha] = await db
    .select({ p: pessoa, funcaoNome: funcao.nome })
    .from(pessoa)
    .leftJoin(funcao, eq(pessoa.funcaoId, funcao.id))
    .where(and(eq(pessoa.id, id), isNull(pessoa.apagadoEm)));
  if (!linha) throw new Error('Pessoa não encontrada.');
  const { p, funcaoNome } = linha;
  const completo = podeEditar(a);
  return {
    ...p,
    funcao: funcaoNome,
    temAcesso: p.usuarioId !== null,
    faltando: camposFaltando(p),
    cpf: p.cpf && (completo ? p.cpf : mascararCpf(p.cpf)),
    rg: completo ? p.rg : null,
  };
}
