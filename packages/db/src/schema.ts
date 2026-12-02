import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const papelEnum = pgEnum('papel', ['dono', 'financeiro', 'vendedor', 'producao']);
export const moduloEnum = pgEnum('modulo', ['financeiro', 'crm', 'eventos', 'producao', 'relatorios']);
export const nivelEnum = pgEnum('nivel', ['nenhum', 'ver', 'editar']);
export const tipoCaixaEnum = pgEnum('tipo_caixa', ['operacional_pj', 'pessoal_pf', 'reserva']);
export const statusConfigEnum = pgEnum('status_config', ['a_preencher', 'preenchido']);

const criadoEm = (coluna = 'criado_em') => timestamp(coluna, { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Acesso
// ---------------------------------------------------------------------------

export const usuario = pgTable('usuario', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** id do usuário no Supabase Auth (auth.users). Nulo até o primeiro login. */
  authId: uuid('auth_id').unique(),
  nome: text('nome').notNull(),
  email: text('email').notNull().unique(),
  papel: papelEnum('papel').notNull(),
  ativo: boolean('ativo').notNull().default(true),
  desligadoEm: timestamp('desligado_em', { withTimezone: true }),
  criadoEm: criadoEm(),
});

export const permissaoModulo = pgTable(
  'permissao_modulo',
  {
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
    modulo: moduloEnum('modulo').notNull(),
    nivel: nivelEnum('nivel').notNull(),
    concedidoPor: uuid('concedido_por').references(() => usuario.id),
    concedidoEm: criadoEm('concedido_em'),
  },
  (t) => [primaryKey({ columns: [t.usuarioId, t.modulo] })],
);

/** Histórico de concessões e revogações de permissão (delegação revogável). */
export const delegacao = pgTable('delegacao', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
  modulo: moduloEnum('modulo').notNull(),
  nivelAnterior: nivelEnum('nivel_anterior').notNull(),
  nivelNovo: nivelEnum('nivel_novo').notNull(),
  concedidoPor: uuid('concedido_por').notNull().references(() => usuario.id),
  criadoEm: criadoEm(),
});

export const dispositivo = pgTable(
  'dispositivo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
    identificador: text('identificador').notNull(),
    descricao: text('descricao'),
    primeiroAcesso: criadoEm('primeiro_acesso'),
    ultimoAcesso: timestamp('ultimo_acesso', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.usuarioId, t.identificador)],
);

/** Registro imutável: só aceita inserção (gatilhos na migração 0001). */
export const auditoria = pgTable('auditoria', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  usuarioId: uuid('usuario_id'),
  ocorridoEm: timestamp('ocorrido_em', { withTimezone: true }).notNull().defaultNow(),
  tabela: text('tabela').notNull(),
  registroId: text('registro_id'),
  acao: text('acao').notNull(),
  antes: jsonb('antes'),
  depois: jsonb('depois'),
});

export const configuracao = pgTable('configuracao', {
  chave: text('chave').primaryKey(),
  valor: jsonb('valor'),
  status: statusConfigEnum('status').notNull().default('a_preencher'),
  atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Financeiro (cadastros da Fase 1)
// ---------------------------------------------------------------------------

export const caixa = pgTable('caixa', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  tipo: tipoCaixaEnum('tipo').notNull(),
  ativo: boolean('ativo').notNull().default(true),
  criadoPor: uuid('criado_por').references(() => usuario.id),
  criadoEm: criadoEm(),
});

export const conta = pgTable(
  'conta',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caixaId: uuid('caixa_id').notNull().references(() => caixa.id),
    banco: text('banco').notNull(),
    apelido: text('apelido').notNull(),
    /** Só os 4 últimos dígitos. Número completo nunca é guardado. */
    ultimosDigitos: varchar('ultimos_digitos', { length: 4 }).notNull(),
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [check('conta_ultimos_digitos', sql`${t.ultimosDigitos} ~ '^[0-9]{4}$'`)],
);

export const cartao = pgTable(
  'cartao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caixaId: uuid('caixa_id').notNull().references(() => caixa.id),
    apelido: text('apelido').notNull(),
    bandeira: text('bandeira').notNull(),
    /** Só os 4 últimos dígitos. Número completo nunca é guardado. */
    ultimosDigitos: varchar('ultimos_digitos', { length: 4 }).notNull(),
    diaFechamento: integer('dia_fechamento').notNull(),
    diaVencimento: integer('dia_vencimento').notNull(),
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('cartao_ultimos_digitos', sql`${t.ultimosDigitos} ~ '^[0-9]{4}$'`),
    check('cartao_dia_fechamento', sql`${t.diaFechamento} between 1 and 31`),
    check('cartao_dia_vencimento', sql`${t.diaVencimento} between 1 and 31`),
  ],
);

// ---------------------------------------------------------------------------
// Carteiras (ficha mínima de cliente; o CRM completo vem na Fase 5)
// ---------------------------------------------------------------------------

export const cliente = pgTable('cliente', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  carteiraVendedorId: uuid('carteira_vendedor_id').notNull().references(() => usuario.id),
  cadastradoPor: uuid('cadastrado_por').notNull().references(() => usuario.id),
  criadoEm: criadoEm(),
});

export const transferenciaCarteira = pgTable('transferencia_carteira', {
  id: uuid('id').primaryKey().defaultRandom(),
  clienteId: uuid('cliente_id').notNull().references(() => cliente.id),
  deVendedorId: uuid('de_vendedor_id').notNull().references(() => usuario.id),
  paraVendedorId: uuid('para_vendedor_id').notNull().references(() => usuario.id),
  transferidoPor: uuid('transferido_por').notNull().references(() => usuario.id),
  motivo: text('motivo').notNull(),
  criadoEm: criadoEm(),
});
