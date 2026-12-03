import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { delegacao, permissaoModulo, usuario } from '@djboss/db/schema';

export type Papel = 'dono' | 'financeiro' | 'vendedor' | 'producao';
export type Modulo = 'financeiro' | 'crm' | 'eventos' | 'producao' | 'relatorios' | 'assistente';
export type Nivel = 'nenhum' | 'ver' | 'editar';
export type ItemMenu =
  | 'painel'
  | 'financeiro'
  | 'eventos'
  | 'crm'
  | 'producao'
  | 'pessoas'
  | 'configuracao'
  | 'usuarios'
  | 'relatorios'
  | 'assistente';

export const MODULOS: readonly Modulo[] = ['financeiro', 'crm', 'eventos', 'producao', 'relatorios', 'assistente'];

export interface Acesso {
  usuarioId: string;
  nome: string;
  papel: Papel;
  ativo: boolean;
  niveis: Record<Modulo, Nivel>;
}

export class AcessoNegado extends Error {
  constructor(mensagem = 'Você não tem permissão para esta ação.') {
    super(mensagem);
    this.name = 'AcessoNegado';
  }
}

const ORDEM: Record<Nivel, number> = { nenhum: 0, ver: 1, editar: 2 };

const SEM_ACESSO: Record<Modulo, Nivel> = {
  financeiro: 'nenhum',
  crm: 'nenhum',
  eventos: 'nenhum',
  producao: 'nenhum',
  relatorios: 'nenhum',
  assistente: 'nenhum',
};

/** Permissões que cada papel recebe ao ser criado. O dono ajusta depois, pessoa a pessoa. */
export const PERMISSOES_PADRAO: Record<Exclude<Papel, 'dono'>, Partial<Record<Modulo, Nivel>>> = {
  financeiro: { financeiro: 'editar', relatorios: 'ver', assistente: 'ver' },
  vendedor: { crm: 'editar', eventos: 'ver', assistente: 'ver' },
  producao: { eventos: 'ver', producao: 'editar', assistente: 'ver' },
};

export function ehAdministrador(acesso: Acesso): boolean {
  return acesso.ativo && acesso.papel === 'dono';
}

/**
 * Vendedor nunca acessa o Financeiro do dono (caixas, saldos, despesas, DRE, fluxo, cartões,
 * dívidas, relatórios e exportações financeiras). Vale aqui, no carregamento do acesso, na
 * gravação da permissão e no banco (gatilho permissao_vendedor_sem_financeiro).
 */
export const bloqueadoNoFinanceiro = (papel: Papel) => papel === 'vendedor';

export function tem(acesso: Acesso, modulo: Modulo, nivel: Exclude<Nivel, 'nenhum'>): boolean {
  if (modulo === 'financeiro' && bloqueadoNoFinanceiro(acesso.papel)) return false;
  return ORDEM[acesso.niveis[modulo]] >= ORDEM[nivel];
}

export function exigir(acesso: Acesso, modulo: Modulo, nivel: Exclude<Nivel, 'nenhum'>): void {
  if (!tem(acesso, modulo, nivel)) throw new AcessoNegado();
}

export function exigirAdministrador(acesso: Acesso): void {
  if (!ehAdministrador(acesso)) throw new AcessoNegado('Somente o administrador pode fazer isso.');
}

/** Lê o usuário e as permissões do banco. Sempre chamado no servidor, a cada requisição. */
export async function carregarAcesso(db: Db, usuarioId: string): Promise<Acesso> {
  const [u] = await db.select().from(usuario).where(eq(usuario.id, usuarioId));
  if (!u) throw new AcessoNegado('Usuário não encontrado.');

  const base = { usuarioId: u.id, nome: u.nome, papel: u.papel, ativo: u.ativo };
  if (!u.ativo) return { ...base, niveis: { ...SEM_ACESSO } };
  if (u.papel === 'dono') {
    return { ...base, niveis: Object.fromEntries(MODULOS.map((m) => [m, 'editar'])) as Record<Modulo, Nivel> };
  }

  const linhas = await db.select().from(permissaoModulo).where(eq(permissaoModulo.usuarioId, u.id));
  const niveis = { ...SEM_ACESSO };
  for (const l of linhas) niveis[l.modulo] = l.nivel;
  if (bloqueadoNoFinanceiro(u.papel)) niveis.financeiro = 'nenhum';
  return { ...base, niveis };
}

/** Abas que a pessoa enxerga. Módulo sem permissão não aparece (não é só bloqueado). */
export function itensDoMenu(acesso: Acesso): ItemMenu[] {
  const itens: ItemMenu[] = ['painel'];
  if (tem(acesso, 'financeiro', 'ver')) itens.push('financeiro');
  // Quem tem Financeiro vê todos os shows (para conferir repasses).
  if (tem(acesso, 'eventos', 'ver') || tem(acesso, 'financeiro', 'ver')) itens.push('eventos');
  if (tem(acesso, 'crm', 'ver')) itens.push('crm');
  if (tem(acesso, 'producao', 'ver')) itens.push('producao');
  // Cadastro de pessoas (equipe e músicos): mesma regra da Produção; o dono sempre tem.
  if (ehAdministrador(acesso) || tem(acesso, 'producao', 'ver')) itens.push('pessoas');
  if (tem(acesso, 'financeiro', 'editar')) itens.push('configuracao');
  if (ehAdministrador(acesso)) itens.push('usuarios');
  if (tem(acesso, 'relatorios', 'ver')) itens.push('relatorios');
  if (tem(acesso, 'assistente', 'ver')) itens.push('assistente');
  return itens;
}

/**
 * Executa as gravações em uma transação marcada com o usuário,
 * para que a auditoria registre quem fez.
 */
export async function executarComo<T>(db: Db, usuarioId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.usuario_id', ${usuarioId}, true)`);
    return fn(tx as unknown as Db);
  });
}

export interface NovoUsuario {
  nome: string;
  email: string;
  papel: Exclude<Papel, 'dono'>;
}

export async function criarUsuario(db: Db, ator: Acesso, dados: NovoUsuario): Promise<string> {
  exigirAdministrador(ator);
  return executarComo(db, ator.usuarioId, async (tx) => {
    const [u] = await tx
      .insert(usuario)
      .values({ nome: dados.nome, email: dados.email.trim().toLowerCase(), papel: dados.papel })
      .returning({ id: usuario.id });
    const padrao = PERMISSOES_PADRAO[dados.papel];
    for (const modulo of MODULOS) {
      const nivel = padrao[modulo];
      if (nivel) await gravarPermissao(tx, ator.usuarioId, u!.id, modulo, nivel);
    }
    return u!.id;
  });
}

export async function definirPermissao(
  db: Db,
  ator: Acesso,
  usuarioId: string,
  modulo: Modulo,
  nivel: Nivel,
): Promise<void> {
  exigirAdministrador(ator);
  if (modulo === 'financeiro' && nivel !== 'nenhum') {
    const [alvo] = await db.select({ papel: usuario.papel }).from(usuario).where(eq(usuario.id, usuarioId));
    if (alvo && bloqueadoNoFinanceiro(alvo.papel)) throw new AcessoNegado('Vendedor não pode ter acesso ao Financeiro.');
  }
  await executarComo(db, ator.usuarioId, (tx) => gravarPermissao(tx, ator.usuarioId, usuarioId, modulo, nivel));
}

async function gravarPermissao(
  tx: Db,
  concedidoPor: string,
  usuarioId: string,
  modulo: Modulo,
  nivel: Nivel,
): Promise<void> {
  const [atual] = await tx
    .select()
    .from(permissaoModulo)
    .where(and(eq(permissaoModulo.usuarioId, usuarioId), eq(permissaoModulo.modulo, modulo)));
  const anterior: Nivel = atual?.nivel ?? 'nenhum';
  if (anterior === nivel) return;

  await tx
    .insert(permissaoModulo)
    .values({ usuarioId, modulo, nivel, concedidoPor })
    .onConflictDoUpdate({
      target: [permissaoModulo.usuarioId, permissaoModulo.modulo],
      set: { nivel, concedidoPor, concedidoEm: sql`now()` },
    });
  await tx.insert(delegacao).values({ usuarioId, modulo, nivelAnterior: anterior, nivelNovo: nivel, concedidoPor });
}

export interface PessoaComPermissoes {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
  niveis: Record<Modulo, Nivel>;
}

/** Lista de pessoas para a tela Usuários e permissões (só administrador). */
export async function listarUsuarios(db: Db, ator: Acesso): Promise<PessoaComPermissoes[]> {
  exigirAdministrador(ator);
  const pessoas = await db.select().from(usuario).orderBy(usuario.nome);
  return Promise.all(
    pessoas.map(async (p) => {
      const a = await carregarAcesso(db, p.id);
      return { id: p.id, nome: p.nome, email: p.email, papel: p.papel, ativo: p.ativo, niveis: a.niveis };
    }),
  );
}

/** Desligamento imediato: a pessoa perde todo o acesso na próxima requisição. */
export async function desligarUsuario(db: Db, ator: Acesso, usuarioId: string): Promise<void> {
  exigirAdministrador(ator);
  if (usuarioId === ator.usuarioId) throw new AcessoNegado('O administrador não pode desligar a si mesmo.');
  await executarComo(db, ator.usuarioId, async (tx) => {
    await tx.update(usuario).set({ ativo: false, desligadoEm: sql`now()` }).where(eq(usuario.id, usuarioId));
  });
}
