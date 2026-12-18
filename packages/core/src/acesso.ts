import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { membroOrganizacao, perfilAcesso, permissaoModulo, usuario } from '@djboss/db/schema';
import { aplicarNiveisDoPerfil, gravarPermissao } from './gravacao-acesso';

export type Papel = 'dono' | 'financeiro' | 'vendedor' | 'producao';
export type Modulo = 'financeiro' | 'crm' | 'eventos' | 'producao' | 'relatorios' | 'relatorios_financeiros' | 'assistente';
export type Nivel = 'nenhum' | 'ver' | 'editar';
export type ItemMenu =
  | 'painel'
  | 'financeiro'
  | 'eventos'
  | 'crm'
  | 'producao'
  | 'pessoas'
  | 'configuracao'
  | 'lixeira'
  | 'usuarios'
  | 'relatorios'
  | 'assistente';

export const MODULOS: readonly Modulo[] = [
  'financeiro',
  'crm',
  'eventos',
  'producao',
  'relatorios',
  'relatorios_financeiros',
  'assistente',
];

/** Nome de cada área na tela. */
export const NOMES_MODULO: Record<Modulo, string> = {
  financeiro: 'Financeiro',
  crm: 'CRM',
  eventos: 'Agenda',
  producao: 'Produção',
  relatorios: 'Relatórios comerciais',
  relatorios_financeiros: 'Relatórios financeiros',
  assistente: 'Assistente',
};

/**
 * Áreas financeiras que o vendedor nunca acessa. Desde o pivot multi-artista (item 45,
 * migration 0045), o vendedor pode ter Financeiro **pessoal (PF)** — o que continua
 * bloqueado é Relatórios financeiros (DRE da agência); o PJ é barrado por escopo no
 * serviço (Bloco 1), não por este módulo.
 */
export const MODULOS_FINANCEIROS: readonly Modulo[] = ['relatorios_financeiros'];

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
  relatorios_financeiros: 'nenhum',
  assistente: 'nenhum',
};

/** Permissões que cada papel recebe ao ser criado. O dono ajusta depois, pessoa a pessoa. */
export const PERMISSOES_PADRAO: Record<Exclude<Papel, 'dono'>, Partial<Record<Modulo, Nivel>>> = {
  financeiro: { financeiro: 'editar', relatorios: 'ver', relatorios_financeiros: 'ver', assistente: 'ver' },
  vendedor: { crm: 'editar', eventos: 'ver', assistente: 'ver' },
  producao: { eventos: 'ver', producao: 'editar', assistente: 'ver' },
};

export function ehAdministrador(acesso: Acesso): boolean {
  return acesso.ativo && acesso.papel === 'dono';
}

/**
 * Vendedor nunca acessa Relatórios financeiros da agência (DRE, contador, dívidas...).
 * O Financeiro **pessoal (PF)** é permitido quando concedido; o PJ da agência é
 * bloqueado por escopo no serviço financeiro. Vale aqui, no carregamento do acesso,
 * na gravação da permissão e no banco (gatilhos da migration 0045).
 */
export const bloqueadoNoFinanceiro = (papel: Papel) => papel === 'vendedor';

/**
 * Módulos que um papel nunca pode ter, em nenhum nível acima de "nenhum".
 * Fonte única da regra: os gatilhos e o CHECK do banco (migrations 0045 e 0046) repetem a mesma
 * lista em SQL porque precisam valer mesmo numa gravação direta; um teste confere que os três
 * continuam iguais (packages/core/src/perfis.test.ts).
 */
export function modulosProibidosPara(papel: Papel): readonly Modulo[] {
  return bloqueadoNoFinanceiro(papel) ? MODULOS_FINANCEIROS : [];
}

export function tem(acesso: Acesso, modulo: Modulo, nivel: Exclude<Nivel, 'nenhum'>): boolean {
  if (MODULOS_FINANCEIROS.includes(modulo) && bloqueadoNoFinanceiro(acesso.papel)) return false;
  return ORDEM[acesso.niveis[modulo]] >= ORDEM[nivel];
}

/**
 * Relatórios e exportações com dinheiro da empresa (DRE, contador, mês a mês, previsão, dívidas, consórcio).
 * Exige as duas áreas: Relatórios financeiros e Financeiro. O vendedor nunca vê.
 */
export function podeVerRelatorioFinanceiro(a: Acesso): boolean {
  return tem(a, 'relatorios_financeiros', 'ver') && tem(a, 'financeiro', 'ver');
}

export function exigir(acesso: Acesso, modulo: Modulo, nivel: Exclude<Nivel, 'nenhum'>): void {
  if (!tem(acesso, modulo, nivel)) throw new AcessoNegado();
}

export function exigirAdministrador(acesso: Acesso): void {
  if (!ehAdministrador(acesso)) throw new AcessoNegado('Somente o administrador pode fazer isso.');
}

/**
 * Lê o usuário e as permissões do banco. Sempre chamado no servidor, a cada requisição.
 * Com `organizacaoId`, o papel vem da participação naquela organização (membro_organizacao);
 * sem ele (ou sem participação), cai no papel do próprio usuário, como antes.
 */
export async function carregarAcesso(db: Db, usuarioId: string, organizacaoId?: string): Promise<Acesso> {
  const [u] = await db.select().from(usuario).where(eq(usuario.id, usuarioId));
  if (!u) throw new AcessoNegado('Usuário não encontrado.');

  const papel = organizacaoId ? ((await papelNaOrganizacao(db, usuarioId, organizacaoId)) ?? u.papel) : u.papel;
  const base = { usuarioId: u.id, nome: u.nome, papel, ativo: u.ativo };
  if (!u.ativo) return { ...base, niveis: { ...SEM_ACESSO } };
  if (papel === 'dono') {
    return { ...base, niveis: Object.fromEntries(MODULOS.map((m) => [m, 'editar'])) as Record<Modulo, Nivel> };
  }

  const linhas = await db.select().from(permissaoModulo).where(eq(permissaoModulo.usuarioId, u.id));
  const niveis = { ...SEM_ACESSO };
  for (const l of linhas) niveis[l.modulo] = l.nivel;
  for (const m of modulosProibidosPara(papel)) niveis[m] = 'nenhum';
  return { ...base, niveis };
}

/** Papel da pessoa numa organização (só participação ativa), ou null se ela não participa. */
async function papelNaOrganizacao(db: Db, usuarioId: string, organizacaoId: string): Promise<Papel | null> {
  const [m] = await db
    .select({ papel: membroOrganizacao.papel })
    .from(membroOrganizacao)
    .where(
      and(
        eq(membroOrganizacao.usuarioId, usuarioId),
        eq(membroOrganizacao.organizacaoId, organizacaoId),
        eq(membroOrganizacao.ativo, true),
      ),
    );
  return m?.papel ?? null;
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
  // Configuração da empresa: só o administrador.
  if (ehAdministrador(acesso)) itens.push('configuracao');
  // Lixeira: quem edita ao menos um dos tipos apagáveis (mesma regra de podeEditarNaLixeira em lixeira.ts).
  if (ehAdministrador(acesso) || tem(acesso, 'financeiro', 'editar') || tem(acesso, 'eventos', 'editar') || tem(acesso, 'crm', 'editar')) itens.push('lixeira');
  if (ehAdministrador(acesso)) itens.push('usuarios');
  if (tem(acesso, 'relatorios', 'ver') || podeVerRelatorioFinanceiro(acesso)) itens.push('relatorios');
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
  /** Papel inicial; a pessoa fica ligada ao perfil padrão desse papel. Ignorado quando há perfilId. */
  papel?: Exclude<Papel, 'dono'>;
  /** Perfil de acesso escolhido; o papel passa a ser a base do perfil. */
  perfilId?: string;
}

/** Nome do perfil criado pela migração para cada papel. */
export const PERFIL_PADRAO_DO_PAPEL: Record<Exclude<Papel, 'dono'>, string> = {
  financeiro: 'Financeiro',
  vendedor: 'Vendedor',
  producao: 'Produção',
};

export async function criarUsuario(db: Db, ator: Acesso, dados: NovoUsuario): Promise<string> {
  exigirAdministrador(ator);
  return executarComo(db, ator.usuarioId, async (tx) => {
    const [perfil] = dados.perfilId
      ? await tx.select().from(perfilAcesso).where(and(eq(perfilAcesso.id, dados.perfilId), eq(perfilAcesso.arquivado, false)))
      : dados.papel
        ? await tx
            .select()
            .from(perfilAcesso)
            .where(
              and(
                eq(perfilAcesso.nome, PERFIL_PADRAO_DO_PAPEL[dados.papel]),
                eq(perfilAcesso.base, dados.papel),
                eq(perfilAcesso.arquivado, false),
              ),
            )
        : [];
    if (dados.perfilId && !perfil) throw new Error('Perfil não encontrado.');
    const papel = (perfil?.base ?? dados.papel) as Exclude<Papel, 'dono'> | undefined;
    if (!papel || (papel as Papel) === 'dono') throw new Error('Escolha um perfil.');

    const [u] = await tx
      .insert(usuario)
      .values({ nome: dados.nome, email: dados.email.trim().toLowerCase(), papel })
      .returning({ id: usuario.id });
    if (perfil) {
      await aplicarNiveisDoPerfil(tx, ator.usuarioId, u!.id, {
        id: perfil.id,
        base: papel,
        niveis: perfil.niveis as Partial<Record<Modulo, Nivel>>,
      });
    } else {
      const padrao = PERMISSOES_PADRAO[papel];
      for (const modulo of MODULOS) {
        const nivel = padrao[modulo];
        if (nivel) await gravarPermissao(tx, ator.usuarioId, u!.id, modulo, nivel);
      }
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
  await recusarFinanceiroParaVendedor(db, usuarioId, modulo, nivel);
  await executarComo(db, ator.usuarioId, (tx) => gravarPermissao(tx, ator.usuarioId, usuarioId, modulo, nivel));
}

/** Regra (antes do gatilho do banco): vendedor nunca recebe Relatórios financeiros. Financeiro (PF) é permitido. */
export async function recusarFinanceiroParaVendedor(db: Db, usuarioId: string, modulo: Modulo, nivel: Nivel): Promise<void> {
  if (nivel === 'nenhum') return;
  const [alvo] = await db.select({ papel: usuario.papel }).from(usuario).where(eq(usuario.id, usuarioId));
  if (alvo && modulosProibidosPara(alvo.papel).includes(modulo)) {
    throw new AcessoNegado('Vendedor não pode ter acesso aos Relatórios financeiros.');
  }
}

export interface PessoaComPermissoes {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
  niveis: Record<Modulo, Nivel>;
  perfilId: string | null;
  /** O dono mudou permissões só desta pessoa: editar o perfil não a altera. */
  permissoesAjustadas: boolean;
}

/** Lista de pessoas para a tela Usuários e permissões (só administrador). */
export async function listarUsuarios(db: Db, ator: Acesso): Promise<PessoaComPermissoes[]> {
  exigirAdministrador(ator);
  const pessoas = await db.select().from(usuario).orderBy(usuario.nome);
  return Promise.all(
    pessoas.map(async (p) => {
      const a = await carregarAcesso(db, p.id);
      return {
        id: p.id,
        nome: p.nome,
        email: p.email,
        papel: p.papel,
        ativo: p.ativo,
        niveis: a.niveis,
        perfilId: p.perfilId,
        permissoesAjustadas: p.permissoesAjustadas,
      };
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
