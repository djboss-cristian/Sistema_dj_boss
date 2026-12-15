import { and, asc, eq, ilike, isNull, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { funcao, perfilAcesso, pessoa, usuario } from '@djboss/db/schema';
import {
  AcessoNegado,
  ehAdministrador,
  executarComo,
  exigirAdministrador,
  tem,
  type Acesso,
  type Modulo,
  type Nivel,
  type Papel,
} from './acesso';
import { normalizarTelefone } from './contato';
import { cpfValido, mascararCpf } from './formatos';
import { aplicarNiveisDoPerfil } from './gravacao-acesso';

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
  regimeTributario: vazioVira(z.enum(['mei', 'simples_nacional', 'lucro_presumido', 'lucro_real']).nullable().optional()),
  documento: vazioVira(z.string().regex(/^[0-9]{11,14}$/, 'Documento com 11 (CPF) ou 14 (CNPJ) dígitos.').nullable().optional()),
  percentualAgenciaBp: vazioVira(z.coerce.number().int().min(0).max(10000, 'Percentual entre 0 e 10000 (pontos-base).').nullable().optional()),
  tipoPessoa: vazioVira(z.enum(['artista', 'vendedor', 'equipe', 'socio']).nullable().optional()),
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

export async function listarArtistas(db: Db, a: Acesso): Promise<{ id: string; nome: string }[]> {
  exigirVer(a);
  const [funcaoArtista] = await db.select({ id: funcao.id }).from(funcao).where(eq(funcao.nome, 'Artista')).limit(1);
  const condicoes = [isNull(pessoa.apagadoEm)];
  const ehArtista = funcaoArtista
    ? or(eq(pessoa.tipoPessoa, 'artista'), eq(pessoa.funcaoId, funcaoArtista.id))
    : eq(pessoa.tipoPessoa, 'artista');
  condicoes.push(ehArtista!);
  const linhas = await db
    .select({ id: pessoa.id, nomeCompleto: pessoa.nomeCompleto, nomeArtistico: pessoa.nomeArtistico })
    .from(pessoa)
    .where(and(...condicoes))
    .orderBy(asc(pessoa.nomeCompleto));
  return linhas.map((p) => ({ id: p.id, nome: p.nomeArtistico || p.nomeCompleto }));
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

/** "CPF", "endereço": siglas e marcas ficam como estão; o resto vai para minúscula. */
const emFrase = (r: string) => (/^([A-Z]{2}|WhatsApp)/.test(r) ? r : r.charAt(0).toLowerCase() + r.slice(1));

/**
 * Dá acesso ao sistema a uma pessoa cadastrada: só com a ficha completa. Na mesma transação cria o usuário
 * (nome e e-mail da ficha), liga a pessoa a ele e aplica o perfil. Só o administrador.
 */
export async function darAcesso(db: Db, a: Acesso, pessoaId: string, perfilId: string): Promise<{ usuarioId: string; email: string }> {
  exigirAdministrador(a);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [p] = await tx
      .select()
      .from(pessoa)
      .where(and(eq(pessoa.id, pessoaId), isNull(pessoa.apagadoEm)));
    if (!p) throw new Error('Pessoa não encontrada.');
    if (p.usuarioId) throw new Error('Essa pessoa já tem acesso.');
    const faltando = camposFaltando(p);
    if (faltando.length > 0) throw new Error(`Complete a ficha antes: ${faltando.map(emFrase).join(', ')}`);

    const [perfil] = await tx
      .select()
      .from(perfilAcesso)
      .where(and(eq(perfilAcesso.id, perfilId), eq(perfilAcesso.arquivado, false)));
    if (!perfil) throw new Error('Perfil não encontrado.');

    const email = p.email!.trim().toLowerCase();
    const [existente] = await tx.select({ id: usuario.id }).from(usuario).where(eq(usuario.email, email));
    if (existente) throw new Error('Esse e-mail já é de outro usuário.');

    const base = perfil.base as Exclude<Papel, 'dono'>;
    const [u] = await tx.insert(usuario).values({ nome: p.nomeCompleto, email, papel: base }).returning({ id: usuario.id });
    await tx.update(pessoa).set({ usuarioId: u!.id }).where(eq(pessoa.id, pessoaId));
    await aplicarNiveisDoPerfil(tx, a.usuarioId, u!.id, {
      id: perfil.id,
      base,
      niveis: perfil.niveis as Partial<Record<Modulo, Nivel>>,
    });
    return { usuarioId: u!.id, email };
  });
}
