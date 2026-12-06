/**
 * Clientes do CRM (casas e contratantes): cadastro, contatos, etiquetas, carteira, duplicados,
 * histórico de shows e importação de planilha. Toda regra de acesso é aplicada aqui, no servidor.
 */
import { and, desc, eq, ilike, inArray, isNotNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { cliente, clienteContato, clienteEtiqueta, etiqueta, evento, transferenciaCarteira, usuario } from '@djboss/db/schema';
import {
  AcessoNegado,
  ehAdministrador,
  executarComo,
  exigir,
  normalizarTelefone,
  tem,
  transferirCliente,
  type Acesso,
} from '@djboss/core';
import { menosMeses } from './localizacao';
import { completude, DIAS_SEMANA, GRUPOS_ETIQUETA, limparCnpj, prepararImportacao, type PreviaImportacao } from './regras';

export type Cliente = typeof cliente.$inferSelect;

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

function validar<T>(esquema: z.ZodType<T>, dados: unknown): T {
  const r = esquema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  return r.data;
}

/** Texto opcional: vazio vira null. */
const textoOpcional = (max: number, rotulo: string) =>
  z
    .string()
    .trim()
    .max(max, `${rotulo}: no máximo ${max} caracteres.`)
    .nullish()
    .transform((v) => v || null);

const campos = {
  nome: z.string().trim().min(1, 'Informe o nome do cliente.').max(200, 'Nome: no máximo 200 caracteres.'),
  razaoSocial: textoOpcional(200, 'Razão social'),
  fantasia: textoOpcional(200, 'Nome fantasia'),
  tipoPessoa: z
    .union([z.enum(['pf', 'pj']), z.literal('')])
    .nullish()
    .transform((v) => v || null),
  cnpj: z
    .string()
    .nullish()
    .transform((v) => limparCnpj(v)),
  endereco: textoOpcional(300, 'Endereço'),
  cidade: textoOpcional(100, 'Cidade'),
  uf: z
    .string()
    .trim()
    .toUpperCase()
    .nullish()
    .transform((v) => v || null)
    .refine((v) => v == null || UFS.includes(v), 'UF inválida: use a sigla do estado, ex.: PR.'),
  capacidade: z
    .union([z.string(), z.number()])
    .nullish()
    .transform((v) => {
      const d = String(v ?? '').replace(/\D/g, '');
      return d ? Number(d) : null;
    })
    .refine((v) => v == null || (v > 0 && v <= 1_000_000), 'Capacidade inválida.'),
  diasFuncionamento: z
    .array(z.string())
    .nullish()
    .transform((v) => [...new Set(v ?? [])])
    .refine((v) => v.every((d) => DIAS_SEMANA.some((x) => x.valor === d)), 'Dia de funcionamento inválido.')
    .transform((v) => DIAS_SEMANA.map((d) => d.valor).filter((d) => v.includes(d))),
  observacoes: textoOpcional(2000, 'Observações'),
};

const esquemaContato = z
  .object({
    responsavel: textoOpcional(120, 'Responsável'),
    cargo: textoOpcional(80, 'Cargo'),
    whatsapp: z
      .string()
      .nullish()
      .transform((v) => normalizarTelefone(v)),
    email: z
      .union([z.string().trim().email('E-mail inválido.'), z.literal('')])
      .nullish()
      .transform((v) => v || null),
    instagram: textoOpcional(80, 'Instagram').transform((v) => (v ? v.replace(/^@+/, '') : null)),
    outros: textoOpcional(300, 'Outros contatos'),
  })
  .refine((c) => c.responsavel || c.whatsapp || c.email || c.instagram || c.outros, 'Informe pelo menos um dado do contato.');

const esquemaNovo = z.object({ ...campos, contato: esquemaContato.optional() });
const esquemaEdicao = z.object(campos).partial();

export type NovoCliente = z.input<typeof esquemaNovo>;
export type EdicaoCliente = z.input<typeof esquemaEdicao>;
export type NovoContato = z.input<typeof esquemaContato>;

// ---------------------------------------------------------------------------
// Carteira
// ---------------------------------------------------------------------------

export const daCarteira = (a: Acesso, c: { carteiraVendedorId: string }) => ehAdministrador(a) || c.carteiraVendedorId === a.usuarioId;

/** Cliente visível para quem pede (carteira própria ou administrador); senão, acesso negado. */
export async function clienteDaCarteira(db: Db, a: Acesso, id: string): Promise<Cliente> {
  const [c] = await db.select().from(cliente).where(eq(cliente.id, id));
  if (!c || !daCarteira(a, c)) throw new AcessoNegado('Este cliente não está na sua carteira.');
  if (c.apagadoEm) throw new Error('Este cliente está na lixeira.');
  return c;
}

/**
 * Casa ou contratante repetido pertence a quem cadastrou primeiro. Quem não é da carteira
 * vê só o nome (nunca o vendedor nem os dados).
 */
async function verificarDuplicado(db: Db, a: Acesso, d: { cnpj?: string | null; whatsapp?: string | null; ignorar?: string }) {
  const ignorar = d.ignorar ? ne(cliente.id, d.ignorar) : undefined;
  let achado: { c: Cliente; por: string } | null = null;
  if (d.cnpj) {
    const [c] = await db.select().from(cliente).where(and(eq(cliente.cnpj, d.cnpj), ignorar));
    if (c) achado = { c, por: 'CNPJ' };
  }
  if (!achado && d.whatsapp) {
    const [r] = await db
      .select({ c: cliente })
      .from(clienteContato)
      .innerJoin(cliente, eq(cliente.id, clienteContato.clienteId))
      .where(and(eq(clienteContato.whatsapp, d.whatsapp), eq(clienteContato.removido, false), vivo(cliente), ignorar));
    if (r) achado = { c: r.c, por: 'WhatsApp' };
  }
  if (!achado) return;
  // CNPJ é único no banco: o cliente na lixeira continua com ele até ser restaurado ou apagado para sempre.
  if (achado.c.apagadoEm) throw new Error(`Já existe um cliente com este ${achado.por} na lixeira: ${achado.c.nome}. Restaure-o na Lixeira.`);
  if (daCarteira(a, achado.c)) throw new Error(`Já existe um cliente com este ${achado.por}: ${achado.c.nome}.`);
  throw new Error(`Já cadastrado na carteira de outro vendedor: ${achado.c.nome}. Só o administrador pode transferir.`);
}

// ---------------------------------------------------------------------------
// Cadastro
// ---------------------------------------------------------------------------

export async function criarCliente(db: Db, a: Acesso, dados: NovoCliente): Promise<string> {
  exigir(a, 'crm', 'editar');
  const { contato, ...d } = validar(esquemaNovo, dados);
  await verificarDuplicado(db, a, { cnpj: d.cnpj, whatsapp: contato?.whatsapp });
  return executarComo(db, a.usuarioId, async (tx) => {
    const [c] = await tx
      .insert(cliente)
      .values({ ...d, carteiraVendedorId: a.usuarioId, cadastradoPor: a.usuarioId })
      .returning({ id: cliente.id });
    if (contato) await tx.insert(clienteContato).values({ ...contato, clienteId: c!.id, criadoPor: a.usuarioId });
    return c!.id;
  });
}

/** Altera só os campos informados. Editar tira a marca de "cadastro incompleto". */
export async function editarCliente(db: Db, a: Acesso, id: string, dados: EdicaoCliente): Promise<void> {
  exigir(a, 'crm', 'editar');
  await clienteDaCarteira(db, a, id);
  const d = validar(esquemaEdicao, dados);
  const mudancas = Object.fromEntries(Object.entries(d).filter(([k]) => k in dados)) as Partial<Cliente>;
  if (mudancas.cnpj) await verificarDuplicado(db, a, { cnpj: mudancas.cnpj, ignorar: id });
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .update(cliente)
      .set({ ...mudancas, cadastroIncompleto: false, atualizadoPor: a.usuarioId, atualizadoEm: new Date() })
      .where(eq(cliente.id, id)),
  );
}

export async function adicionarContato(db: Db, a: Acesso, clienteId: string, dados: NovoContato): Promise<string> {
  exigir(a, 'crm', 'editar');
  await clienteDaCarteira(db, a, clienteId);
  const d = validar(esquemaContato, dados);
  await verificarDuplicado(db, a, { whatsapp: d.whatsapp, ignorar: clienteId });
  return executarComo(db, a.usuarioId, async (tx) => {
    const [c] = await tx.insert(clienteContato).values({ ...d, clienteId, criadoPor: a.usuarioId }).returning({ id: clienteContato.id });
    return c!.id;
  });
}

/** Contato removido fica guardado e marcado; o número volta a ficar livre. */
export async function removerContato(db: Db, a: Acesso, contatoId: string): Promise<void> {
  exigir(a, 'crm', 'editar');
  const [ct] = await db.select().from(clienteContato).where(eq(clienteContato.id, contatoId));
  if (!ct) throw new Error('Contato não encontrado.');
  await clienteDaCarteira(db, a, ct.clienteId);
  await executarComo(db, a.usuarioId, (tx) => tx.update(clienteContato).set({ removido: true }).where(eq(clienteContato.id, contatoId)));
}

/** Transferência entre carteiras: só o administrador, com motivo (fica registrada). */
export async function transferirCarteira(db: Db, a: Acesso, clienteId: string, paraVendedorId: string, motivo: string): Promise<void> {
  exigir(a, 'crm', 'ver');
  await transferirCliente(db, a, clienteId, paraVendedorId, motivo);
}

/** Pessoas que podem ter carteira (para a transferência). Só o administrador. */
export async function pessoasComCarteira(db: Db, a: Acesso): Promise<{ id: string; nome: string }[]> {
  if (!ehAdministrador(a)) throw new AcessoNegado();
  return db
    .select({ id: usuario.id, nome: usuario.nome })
    .from(usuario)
    .where(and(eq(usuario.ativo, true), inArray(usuario.papel, ['dono', 'vendedor'])))
    .orderBy(usuario.nome);
}

// ---------------------------------------------------------------------------
// Etiquetas
// ---------------------------------------------------------------------------

export interface EtiquetaCrm {
  id: string;
  nome: string;
  cor: string;
  grupo: string;
}

export async function listarEtiquetas(db: Db, a: Acesso): Promise<{ grupo: string; titulo: string; etiquetas: EtiquetaCrm[] }[]> {
  exigir(a, 'crm', 'ver');
  const todas = await db
    .select({ id: etiqueta.id, nome: etiqueta.nome, cor: etiqueta.cor, grupo: etiqueta.grupo })
    .from(etiqueta)
    .where(and(isNotNull(etiqueta.grupo), eq(etiqueta.arquivada, false)));
  return GRUPOS_ETIQUETA.map((g) => ({
    grupo: g.valor,
    titulo: g.texto,
    etiquetas: todas
      .filter((e) => e.grupo === g.valor)
      .map((e) => ({ ...e, grupo: e.grupo! }))
      .sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')),
  }));
}

const esquemaEtiqueta = z.object({
  nome: z.string().trim().min(1, 'Informe o nome da etiqueta.').max(60, 'Etiqueta: no máximo 60 caracteres.'),
  grupo: z.enum(GRUPOS_ETIQUETA.map((g) => g.valor) as [string, ...string[]], { message: 'Escolha o grupo da etiqueta.' }),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida: use o formato #RRGGBB.'),
});

export async function criarEtiqueta(db: Db, a: Acesso, dados: z.input<typeof esquemaEtiqueta>): Promise<string> {
  exigir(a, 'crm', 'editar');
  const d = validar(esquemaEtiqueta, dados);
  const [existe] = await db.select({ id: etiqueta.id }).from(etiqueta).where(sql`lower(${etiqueta.nome}) = lower(${d.nome})`);
  if (existe) throw new Error('Já existe uma etiqueta com este nome.');
  return executarComo(db, a.usuarioId, async (tx) => {
    const [e] = await tx.insert(etiqueta).values(d).returning({ id: etiqueta.id });
    return e!.id;
  });
}

/** Troca as etiquetas do cliente pelo conjunto informado. */
export async function definirEtiquetas(db: Db, a: Acesso, clienteId: string, etiquetaIds: string[]): Promise<void> {
  exigir(a, 'crm', 'editar');
  await clienteDaCarteira(db, a, clienteId);
  const ids = [...new Set(etiquetaIds)];
  if (ids.length) {
    const validas = await db.select({ id: etiqueta.id }).from(etiqueta).where(and(inArray(etiqueta.id, ids), isNotNull(etiqueta.grupo)));
    if (validas.length !== ids.length) throw new Error('Etiqueta inválida.');
  }
  await executarComo(db, a.usuarioId, async (tx) => {
    const atuais = await tx.select({ id: clienteEtiqueta.etiquetaId }).from(clienteEtiqueta).where(eq(clienteEtiqueta.clienteId, clienteId));
    const sair = atuais.map((x) => x.id).filter((x) => !ids.includes(x));
    const entrar = ids.filter((x) => !atuais.some((y) => y.id === x));
    if (sair.length) await tx.delete(clienteEtiqueta).where(and(eq(clienteEtiqueta.clienteId, clienteId), inArray(clienteEtiqueta.etiquetaId, sair)));
    if (entrar.length) await tx.insert(clienteEtiqueta).values(entrar.map((etiquetaId) => ({ clienteId, etiquetaId, criadoPor: a.usuarioId })));
  });
}

// ---------------------------------------------------------------------------
// Consulta
// ---------------------------------------------------------------------------

export interface FiltroClientes {
  termo?: string;
  cidade?: string;
  uf?: string;
  etiquetaId?: string;
  /** Etiqueta do grupo "Estágio" (lead, win, perdido). */
  estagioId?: string;
  incompletos?: boolean;
  /** Dia em que a casa abre (seg … dom). */
  dia?: string;
  /** Sem show confirmado de (hoje − N meses) em diante, inclusive marcado para o futuro. Nunca teve show: entra. */
  semShowMeses?: number;
  /** Referência para "sem show" (padrão: hoje em São Paulo). */
  hoje?: string;
}

const temEtiqueta = (etiquetaId: string) =>
  sql`exists (select 1 from ${clienteEtiqueta} where ${clienteEtiqueta.clienteId} = ${cliente.id} and ${clienteEtiqueta.etiquetaId} = ${etiquetaId})`;

export interface ClienteNaLista {
  id: string;
  nome: string;
  fantasia: string | null;
  cidade: string | null;
  uf: string | null;
  cadastroIncompleto: boolean;
  carteiraVendedorId: string;
  carteiraNome: string;
  percentual: number;
  etiquetas: { nome: string; cor: string }[];
}

async function detalhesDe(db: Db, ids: string[]) {
  if (!ids.length) return { contatos: [], etiquetas: [] };
  const contatos = await db
    .select()
    .from(clienteContato)
    .where(and(inArray(clienteContato.clienteId, ids), eq(clienteContato.removido, false)))
    .orderBy(clienteContato.criadoEm);
  const etiquetas = await db
    .select({ clienteId: clienteEtiqueta.clienteId, id: etiqueta.id, nome: etiqueta.nome, cor: etiqueta.cor, grupo: etiqueta.grupo })
    .from(clienteEtiqueta)
    .innerJoin(etiqueta, eq(etiqueta.id, clienteEtiqueta.etiquetaId))
    .where(inArray(clienteEtiqueta.clienteId, ids));
  return { contatos, etiquetas };
}

/** Lista da carteira (o administrador vê todas), com busca e filtros. */
export async function listarClientes(db: Db, a: Acesso, f: FiltroClientes = {}): Promise<ClienteNaLista[]> {
  exigir(a, 'crm', 'ver');
  const condicoes: (SQL | undefined)[] = [vivo(cliente), ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId)];
  if (f.termo?.trim()) {
    const p = `%${f.termo.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    condicoes.push(or(ilike(cliente.nome, p), ilike(cliente.fantasia, p), ilike(cliente.razaoSocial, p)));
  }
  if (f.cidade?.trim()) condicoes.push(sql`lower(${cliente.cidade}) = lower(${f.cidade.trim()})`);
  if (f.uf?.trim()) condicoes.push(eq(cliente.uf, f.uf.trim().toUpperCase()));
  if (f.etiquetaId) condicoes.push(temEtiqueta(f.etiquetaId));
  if (f.estagioId) condicoes.push(temEtiqueta(f.estagioId));
  if (f.incompletos) condicoes.push(eq(cliente.cadastroIncompleto, true));
  if (f.dia) {
    if (!DIAS_SEMANA.some((d) => d.valor === f.dia)) throw new Error('Dia de funcionamento inválido.');
    condicoes.push(sql`${f.dia} = any(${cliente.diasFuncionamento})`);
  }
  if (f.semShowMeses != null) {
    if (!Number.isInteger(f.semShowMeses) || f.semShowMeses < 1 || f.semShowMeses > 120) throw new Error('Tempo sem show: de 1 a 120 meses.');
    const desde = menosMeses(f.hoje ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()), f.semShowMeses);
    condicoes.push(
      sql`not exists (select 1 from ${evento} where ${evento.clienteId} = ${cliente.id} and ${evento.status} = 'verde' and ${evento.apagadoEm} is null and ${evento.data} >= ${desde})`,
    );
  }

  const linhas = await db
    .select({ c: cliente, carteiraNome: usuario.nome })
    .from(cliente)
    .innerJoin(usuario, eq(usuario.id, cliente.carteiraVendedorId))
    .where(and(...condicoes))
    .orderBy(cliente.nome)
    .limit(500);
  const { contatos, etiquetas } = await detalhesDe(
    db,
    linhas.map((l) => l.c.id),
  );
  return linhas.map(({ c, carteiraNome }) => {
    const ets = etiquetas.filter((e) => e.clienteId === c.id);
    return {
      id: c.id,
      nome: c.nome,
      fantasia: c.fantasia,
      cidade: c.cidade,
      uf: c.uf,
      cadastroIncompleto: c.cadastroIncompleto,
      carteiraVendedorId: c.carteiraVendedorId,
      carteiraNome,
      percentual: completude(
        c,
        contatos.filter((x) => x.clienteId === c.id),
        ets.map((e) => e.grupo ?? ''),
      ).percentual,
      etiquetas: ets.map((e) => ({ nome: e.nome, cor: e.cor })),
    };
  });
}

export interface FichaCliente {
  cliente: Cliente;
  carteiraNome: string;
  podeEditar: boolean;
  completude: { percentual: number; faltam: string[] };
  contatos: (typeof clienteContato.$inferSelect)[];
  etiquetas: EtiquetaCrm[];
  /** Cachê só para quem tem Financeiro; os demais recebem null. */
  shows: { id: string; nome: string; data: string; cidade: string; status: 'verde' | 'amarelo' | 'cinza'; cacheCentavos: number | null }[];
  /** Data do último show confirmado (verde). */
  ultimoShow: string | null;
  /** Só o administrador vê as transferências. */
  transferencias: { de: string; para: string; por: string; motivo: string; em: Date }[];
}

export async function obterFicha(db: Db, a: Acesso, id: string): Promise<FichaCliente> {
  exigir(a, 'crm', 'ver');
  const c = await clienteDaCarteira(db, a, id);
  const [dono] = await db.select({ nome: usuario.nome }).from(usuario).where(eq(usuario.id, c.carteiraVendedorId));
  const { contatos, etiquetas } = await detalhesDe(db, [id]);
  const veCache = tem(a, 'financeiro', 'ver');
  const shows = await db
    .select({ id: evento.id, nome: evento.nome, data: evento.data, cidade: evento.cidade, status: evento.status, cache: evento.cacheCentavos })
    .from(evento)
    .where(and(eq(evento.clienteId, id), vivo(evento)))
    .orderBy(desc(evento.data));

  let transferencias: FichaCliente['transferencias'] = [];
  if (ehAdministrador(a)) {
    const ts = await db.select().from(transferenciaCarteira).where(eq(transferenciaCarteira.clienteId, id)).orderBy(desc(transferenciaCarteira.criadoEm));
    const pessoas = ts.length
      ? await db
          .select({ id: usuario.id, nome: usuario.nome })
          .from(usuario)
          .where(inArray(usuario.id, [...new Set(ts.flatMap((t) => [t.deVendedorId, t.paraVendedorId, t.transferidoPor]))]))
      : [];
    const nome = (x: string) => pessoas.find((p) => p.id === x)?.nome ?? '';
    transferencias = ts.map((t) => ({ de: nome(t.deVendedorId), para: nome(t.paraVendedorId), por: nome(t.transferidoPor), motivo: t.motivo, em: t.criadoEm }));
  }

  return {
    cliente: c,
    carteiraNome: dono?.nome ?? '',
    podeEditar: tem(a, 'crm', 'editar'),
    completude: completude(
      c,
      contatos,
      etiquetas.map((e) => e.grupo ?? ''),
    ),
    contatos,
    etiquetas: etiquetas.map((e) => ({ id: e.id, nome: e.nome, cor: e.cor, grupo: e.grupo ?? '' })),
    shows: shows.map((s) => ({ id: s.id, nome: s.nome, data: s.data, cidade: s.cidade, status: s.status, cacheCentavos: veCache ? s.cache : null })),
    ultimoShow: shows.find((s) => s.status === 'verde')?.data ?? null,
    transferencias,
  };
}

/** Clientes da carteira para escolher no show (id e nome). */
export async function opcoesDeCliente(db: Db, a: Acesso): Promise<{ id: string; nome: string; cidade: string | null }[]> {
  if (!tem(a, 'crm', 'ver')) return [];
  return db
    .select({ id: cliente.id, nome: cliente.nome, cidade: cliente.cidade })
    .from(cliente)
    .where(and(vivo(cliente), ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId)))
    .orderBy(cliente.nome)
    .limit(2000);
}

/**
 * Nome do contratante para a página do show. Quem vê o show vê o nome do cliente;
 * o link para a ficha só aparece para quem tem o cliente na carteira (ou o administrador).
 */
export async function contratanteDoShow(db: Db, a: Acesso, clienteId: string | null): Promise<{ nome: string; podeAbrir: boolean } | null> {
  if (!clienteId) return null;
  const [c] = await db
    .select({ nome: cliente.nome, carteira: cliente.carteiraVendedorId, apagadoEm: cliente.apagadoEm })
    .from(cliente)
    .where(eq(cliente.id, clienteId));
  if (!c) return null;
  // Cliente na lixeira: o show continua mostrando o nome, sem link para a ficha.
  const podeAbrir = !c.apagadoEm && tem(a, 'crm', 'ver') && (ehAdministrador(a) || c.carteira === a.usuarioId);
  return { nome: c.nome, podeAbrir };
}

// ---------------------------------------------------------------------------
// Importação de planilha
// ---------------------------------------------------------------------------

const LIMITE_IMPORTACAO = 2000;

/** Duplicados valem para o sistema inteiro (o cliente fica com quem cadastrou primeiro). */
async function chavesExistentes(db: Db) {
  const tel = await db
    .select({ w: clienteContato.whatsapp })
    .from(clienteContato)
    .where(and(eq(clienteContato.removido, false), isNotNull(clienteContato.whatsapp)));
  const cnpjs = await db.select({ c: cliente.cnpj }).from(cliente).where(isNotNull(cliente.cnpj));
  return { telefones: new Set(tel.map((x) => x.w!)), cnpjs: new Set(cnpjs.map((x) => x.c!)) };
}

export async function previaImportacao(db: Db, a: Acesso, tabela: string[][]): Promise<PreviaImportacao> {
  exigir(a, 'crm', 'editar');
  if (tabela.length - 1 > LIMITE_IMPORTACAO) throw new Error(`A planilha tem mais de ${LIMITE_IMPORTACAO} linhas. Divida em partes.`);
  return prepararImportacao(tabela, await chavesExistentes(db));
}

/** Grava só as linhas novas, como "cadastro incompleto", na carteira de quem importou. */
export async function importarClientes(db: Db, a: Acesso, tabela: string[][]): Promise<{ importados: number; duplicados: number; erros: number }> {
  const p = await previaImportacao(db, a, tabela);
  const novos = p.linhas.filter((l) => l.situacao === 'novo');
  await executarComo(db, a.usuarioId, async (tx) => {
    for (const l of novos) {
      const [c] = await tx
        .insert(cliente)
        .values({ nome: l.nome, cnpj: l.cnpj, cadastroIncompleto: true, carteiraVendedorId: a.usuarioId, cadastradoPor: a.usuarioId })
        .returning({ id: cliente.id });
      if (l.telefone) await tx.insert(clienteContato).values({ clienteId: c!.id, whatsapp: l.telefone, criadoPor: a.usuarioId });
    }
  });
  return {
    importados: novos.length,
    duplicados: p.linhas.filter((l) => l.situacao === 'duplicado').length,
    erros: p.linhas.filter((l) => l.situacao === 'erro').length,
  };
}
