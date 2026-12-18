import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  uniqueIndex,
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
export const moduloEnum = pgEnum('modulo', ['financeiro', 'crm', 'eventos', 'producao', 'relatorios', 'assistente', 'relatorios_financeiros']);
export const nivelEnum = pgEnum('nivel', ['nenhum', 'ver', 'editar']);
export const tipoCaixaEnum = pgEnum('tipo_caixa', ['operacional_pj', 'pessoal_pf', 'reserva']);
export const statusConfigEnum = pgEnum('status_config', ['a_preencher', 'preenchido']);
export const tipoLancamentoEnum = pgEnum('tipo_lancamento', ['receita', 'despesa', 'transferencia', 'pagamento_fatura']);
/** Atrasado e pendente de valor não são gravados: são calculados (vencimento passado; valor vazio). */
export const statusLancamentoEnum = pgEnum('status_lancamento', ['previsto', 'pago', 'cancelado']);
export const formaPagamentoEnum = pgEnum('forma_pagamento', [
  'pix',
  'boleto',
  'transferencia_bancaria',
  'dinheiro',
  'cartao_debito',
  'cartao_credito',
  'debito_automatico',
]);
export const tipoCategoriaEnum = pgEnum('tipo_categoria', ['receita', 'despesa']);
/** PJ e PF são caixas independentes: cada um com suas categorias, lançamentos e telas. */
export const escopoFinanceiroEnum = pgEnum('escopo_financeiro', ['pj', 'pf']);
export const fonteMetaEnum = pgEnum('fonte_meta', ['manual', 'saldo_escopo']);
export const provedorBancoEnum = pgEnum('provedor_banco', ['pluggy', 'sicredi_pj', 'inter_pj', 'ofx', 'csv']);
export const classeTransacaoEnum = pgEnum('classe_transacao', ['pendente', 'compra_cartao', 'pagamento_fatura', 'conciliada', 'ignorada']);
export const tipoDespesaEnum = pgEnum('tipo_despesa', [
  'fixa_mensal',
  'fixa_prazo',
  'parcelada',
  'balao_anual',
  'por_evento',
  'eventual',
]);
/** Ajuste de uma parcela: entra no total pago dela sem mudar o valor base. Desconto é negativo. */
export const tipoAjusteEnum = pgEnum('tipo_ajuste', ['juros', 'multa', 'desconto', 'correcao']);
/** Correção anual do balão: percentual (em centésimos de %) ou valor somado ao total do ano (centavos). */
export const formaCorrecaoEnum = pgEnum('forma_correcao', ['percentual', 'valor']);

/** Regime tributário do artista/entidade. */
export const regimeTributarioEnum = pgEnum('regime_tributario', ['mei', 'simples_nacional', 'lucro_presumido', 'lucro_real']);

/** Tipo de pessoa no CRM da agência. */
export const tipoPessoaEnum = pgEnum('tipo_pessoa_crm', ['artista', 'vendedor', 'equipe', 'socio']);

/** Verde: confirmado. Amarelo: reserva com prazo. Cinza: cancelado. Só o verde conta como confirmado. */
export const statusEventoEnum = pgEnum('status_evento', ['verde', 'amarelo', 'cinza']);
/**
 * Lançamentos que o evento gera sozinho: o cachê artístico (receita), a comissão do escritório (despesa)
 * e a ajuda de custo (receita, na última parcela).
 */
export const origemEventoEnum = pgEnum('origem_evento', ['cache', 'comissao', 'ajuda']);

/** Ficha de produção: seções na ordem da producao.md (o cabeçalho vem do show). */
export const tipoSecaoEnum = pgEnum('tipo_secao', [
  'contatos',
  'apresentacao',
  'transporte',
  'hospedagem',
  'tecnica',
  'emergencia',
  'observacoes',
]);
export const statusCampoEnum = pgEnum('status_campo', ['confirmado', 'pendente', 'nao_se_aplica']);
export const statusFichaEnum = pgEnum('status_ficha', ['em_edicao', 'pronta']);

/** Dinheiro sempre em centavos inteiros (bigint). Nunca float. */
const centavos = (coluna: string) => bigint(coluna, { mode: 'number' });

const criadoEm = (coluna = 'criado_em') => timestamp(coluna, { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Acesso
// ---------------------------------------------------------------------------

/**
 * Perfil de acesso definido pelo dono (ex.: "Filmmaker"). A base define as travas:
 * perfil de vendedor nunca tem Financeiro nem Relatórios financeiros (CHECK e gatilho no banco).
 */
export const perfilAcesso = pgTable(
  'perfil_acesso',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull().unique(),
    base: papelEnum('base').notNull(),
    /** Record<Modulo, Nivel>. */
    niveis: jsonb('niveis').$type<Record<string, 'nenhum' | 'ver' | 'editar'>>().notNull(),
    arquivado: boolean('arquivado').notNull().default(false),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('perfil_acesso_base', sql`${t.base} <> 'dono'`),
    check(
      'perfil_acesso_vendedor_sem_financeiro_pj',
      sql`${t.base} <> 'vendedor' OR coalesce(${t.niveis} ->> 'relatorios_financeiros', 'nenhum') = 'nenhum'`,
    ),
  ],
);

export const TIPOS_MODELO_DOCUMENTO = ['rider_camarim', 'rider_tecnico', 'rider_efeitos', 'room_list', 'flight_list', 'checklist'] as const;

/**
 * Vários modelos nomeados por tipo de documento (riders, room list, flight list, checklist), um deles padrão.
 * `conteudo` tem o formato do campo da ficha: texto (riders), linhas (room list, flight list) ou lista de textos (checklist).
 */
export const modeloDocumento = pgTable(
  'modelo_documento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tipo: text('tipo').notNull(),
    nome: text('nome').notNull(),
    conteudo: jsonb('conteudo').notNull(),
    padrao: boolean('padrao').notNull().default(false),
    arquivado: boolean('arquivado').notNull().default(false),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('modelo_documento_tipo', sql`${t.tipo} in ('rider_camarim', 'rider_tecnico', 'rider_efeitos', 'room_list', 'flight_list', 'checklist')`),
    unique('modelo_documento_nome').on(t.tipo, t.nome),
    uniqueIndex('modelo_documento_padrao').on(t.tipo).where(sql`${t.padrao} and not ${t.arquivado}`),
  ],
);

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
  perfilId: uuid('perfil_id').references(() => perfilAcesso.id),
  /** true quando o dono mudou alguma permissão só desta pessoa: editar o perfil não a altera. */
  permissoesAjustadas: boolean('permissoes_ajustadas').notNull().default(false),
});

/**
 * Organização (agência ou empresa do artista). Uma pessoa pode participar de várias,
 * com papel e perfil diferentes em cada uma (membro_organizacao). Nada é apagado: sair desativa.
 */
export const organizacao = pgTable('organizacao', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  ativo: boolean('ativo').notNull().default(true),
  criadoEm: criadoEm(),
});

/** Participação de uma pessoa numa organização: papel e perfil valem por organização, não por pessoa. */
export const membroOrganizacao = pgTable(
  'membro_organizacao',
  {
    organizacaoId: uuid('organizacao_id').notNull().references(() => organizacao.id),
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
    papel: papelEnum('papel').notNull(),
    perfilId: uuid('perfil_id').references(() => perfilAcesso.id),
    ativo: boolean('ativo').notNull().default(true),
    entrouEm: criadoEm('entrou_em'),
    saiuEm: timestamp('saiu_em', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.organizacaoId, t.usuarioId] })],
);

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
    /** Preenchido quando o administrador desconecta o aparelho. Um identificador revogado nunca volta. */
    revogadoEm: timestamp('revogado_em', { withTimezone: true }),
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
// Pessoas
// ---------------------------------------------------------------------------

export const grupoPessoa = pgTable('grupo_pessoa', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  ordem: integer('ordem').notNull().default(0),
  arquivado: boolean('arquivado').notNull().default(false),
  criadoEm: criadoEm(),
});

export const funcao = pgTable('funcao', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull().unique(),
  valorPadraoCentavos: bigint('valor_padrao_centavos', { mode: 'number' }),
  arquivado: boolean('arquivado').notNull().default(false),
  criadoEm: criadoEm(),
});

export const pessoa = pgTable(
  'pessoa',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nomeCompleto: text('nome_completo').notNull(),
    nomeArtistico: text('nome_artistico'),
    funcaoId: uuid('funcao_id').references(() => funcao.id),
    grupoId: uuid('grupo_id').references(() => grupoPessoa.id),
    cpf: varchar('cpf', { length: 11 }),
    rg: text('rg'),
    nascimento: date('nascimento'),
    email: text('email'),
    whatsapp: varchar('whatsapp', { length: 13 }),
    endereco: text('endereco'),
    emergenciaNome: text('emergencia_nome'),
    emergenciaTelefone: text('emergencia_telefone'),
    pix: text('pix'),
    observacoes: text('observacoes'),
    fotoCaminho: text('foto_caminho'),
    usuarioId: uuid('usuario_id').unique().references(() => usuario.id),
    /** Regime tributário (para artistas/entidades). */
    regimeTributario: regimeTributarioEnum('regime_tributario'),
    /** CNPJ ou CPF do artista/entidade (só dígitos). */
    documento: varchar('documento', { length: 14 }),
    /** Comissão da agência sobre o cachê do artista, em pontos-base (2000 = 20%). */
    percentualAgenciaBp: integer('percentual_agencia_bp'),
    /** Tipo no CRM da agência. */
    tipoPessoa: tipoPessoaEnum('tipo_pessoa'),
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
    apagadoPor: uuid('apagado_por').references(() => usuario.id),
    loteLixeira: uuid('lote_lixeira'),
    criadoPor: uuid('criado_por').references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('pessoa_cpf', sql`${t.cpf} is null or ${t.cpf} ~ '^[0-9]{11}$'`),
    check('pessoa_whatsapp', sql`${t.whatsapp} is null or ${t.whatsapp} ~ '^55[1-9][0-9]{9,10}$'`),
    check('pessoa_documento', sql`${t.documento} is null or ${t.documento} ~ '^[0-9]{11,14}$'`),
    check('pessoa_percentual_agencia', sql`${t.percentualAgenciaBp} is null or (${t.percentualAgenciaBp} between 0 and 10000)`),
    index('pessoa_grupo').on(t.grupoId),
    index('pessoa_funcao').on(t.funcaoId),
    index('pessoa_lote_lixeira').on(t.loteLixeira).where(sql`${t.loteLixeira} is not null`),
  ],
);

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

/**
 * Saldo de cada conta na data de início do controle (pode ser negativo).
 * Entra no saldo do caixa da conta a partir dessa data.
 */
export const saldoAbertura = pgTable('saldo_abertura', {
  id: uuid('id').primaryKey().defaultRandom(),
  contaId: uuid('conta_id').notNull().unique().references(() => conta.id),
  data: date('data', { mode: 'string' }).notNull(),
  valorCentavos: centavos('valor_centavos').notNull(),
  criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
  criadoEm: criadoEm(),
});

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
    /** Limite do cartão em centavos. Vazio = sem limite informado (sem barra nem alerta). */
    limiteCentavos: centavos('limite_centavos'),
    /** Avisa quando o usado chega a este percentual do limite. */
    alertaLimitePct: integer('alerta_limite_pct').notNull().default(80),
    /** Conta de onde saem as compras no débito deste cartão. */
    contaDebitoId: uuid('conta_debito_id').references(() => conta.id),
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('cartao_limite_positivo', sql`${t.limiteCentavos} is null or ${t.limiteCentavos} > 0`),
    check('cartao_alerta_limite', sql`${t.alertaLimitePct} between 1 and 100`),
    check('cartao_ultimos_digitos', sql`${t.ultimosDigitos} ~ '^[0-9]{4}$'`),
    check('cartao_dia_fechamento', sql`${t.diaFechamento} between 1 and 31`),
    check('cartao_dia_vencimento', sql`${t.diaVencimento} between 1 and 31`),
  ],
);

// ---------------------------------------------------------------------------
// Carteiras (ficha mínima de cliente; o CRM completo vem na Fase 5)
// ---------------------------------------------------------------------------

/** Casa ou contratante. Só o nome é obrigatório (Fase 5: ficha completa). */
export const cliente = pgTable(
  'cliente',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    carteiraVendedorId: uuid('carteira_vendedor_id').notNull().references(() => usuario.id),
    cadastradoPor: uuid('cadastrado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    // Identificação
    razaoSocial: text('razao_social'),
    fantasia: text('fantasia'),
    tipoPessoa: varchar('tipo_pessoa', { length: 2 }),
    /** Só os 14 dígitos. */
    cnpj: varchar('cnpj', { length: 14 }),
    // Dados públicos da Receita (consulta de CNPJ)
    situacaoCadastral: text('situacao_cadastral'),
    atividadePrincipal: text('atividade_principal'),
    dataAbertura: date('data_abertura', { mode: 'string' }),
    consultaCnpjEm: timestamp('consulta_cnpj_em', { withTimezone: true }),
    // Local
    endereco: text('endereco'),
    cidade: text('cidade'),
    uf: varchar('uf', { length: 2 }),
    capacidade: integer('capacidade'),
    /** Dias que a casa abre: seg, ter, qua, qui, sex, sab, dom. */
    diasFuncionamento: text('dias_funcionamento').array().notNull().default(sql`'{}'::text[]`),
    observacoes: text('observacoes'),
    /** Veio da importação de planilha só com nome e telefone. */
    cadastroIncompleto: boolean('cadastro_incompleto').notNull().default(false),
    /** Casa parceira: meta de três datas por ano, com 2 a 3 meses entre elas (bloco D). */
    parceria: boolean('parceria').notNull().default(false),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }),
    /** Lixeira: marca de apagado e o lote que volta junto ao restaurar. */
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
    apagadoPor: uuid('apagado_por').references(() => usuario.id),
    loteLixeira: uuid('lote_lixeira'),
  },
  (t) => [
    index('cliente_lote_lixeira').on(t.loteLixeira).where(sql`${t.loteLixeira} is not null`),
    uniqueIndex('cliente_cnpj').on(t.cnpj).where(sql`${t.cnpj} is not null`),
    check('cliente_cnpj_digitos', sql`${t.cnpj} is null or ${t.cnpj} ~ '^[0-9]{14}$'`),
    check('cliente_tipo_pessoa', sql`${t.tipoPessoa} is null or ${t.tipoPessoa} in ('pf', 'pj')`),
    check('cliente_capacidade', sql`${t.capacidade} is null or ${t.capacidade} > 0`),
    check('cliente_nome', sql`length(trim(${t.nome})) > 0`),
  ],
);

/** Contatos do cliente. WhatsApp gravado como 55 + DDD + número. Removido fica marcado. */
export const clienteContato = pgTable(
  'cliente_contato',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clienteId: uuid('cliente_id').notNull().references(() => cliente.id),
    responsavel: text('responsavel'),
    cargo: text('cargo'),
    whatsapp: varchar('whatsapp', { length: 13 }),
    email: text('email'),
    instagram: text('instagram'),
    outros: text('outros'),
    removido: boolean('removido').notNull().default(false),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    index('cliente_contato_cliente').on(t.clienteId),
    index('cliente_contato_whatsapp').on(t.whatsapp),
    check('cliente_contato_whatsapp_digitos', sql`${t.whatsapp} is null or ${t.whatsapp} ~ '^55[0-9]{10,11}$'`),
  ],
);

export const transferenciaCarteira = pgTable('transferencia_carteira', {
  id: uuid('id').primaryKey().defaultRandom(),
  clienteId: uuid('cliente_id').notNull().references(() => cliente.id),
  deVendedorId: uuid('de_vendedor_id').notNull().references(() => usuario.id),
  paraVendedorId: uuid('para_vendedor_id').notNull().references(() => usuario.id),
  transferidoPor: uuid('transferido_por').notNull().references(() => usuario.id),
  motivo: text('motivo').notNull(),
  criadoEm: criadoEm(),
});

// ---------------------------------------------------------------------------
// CRM (Fase 5, bloco B): funil, holds e formulário público de lead
// ---------------------------------------------------------------------------

export const etapaNegociacaoEnum = pgEnum('etapa_negociacao', ['lead', 'qualificado', 'proposta', 'negociacao', 'fechado', 'perdido']);
export const origemLeadEnum = pgEnum('origem_lead', ['formulario', 'indicacao', 'instagram', 'whatsapp', 'prospeccao', 'outro']);

/** Negociação de um cliente. Quem vê segue a carteira do cliente. */
export const negociacao = pgTable(
  'negociacao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clienteId: uuid('cliente_id').notNull().references(() => cliente.id),
    titulo: text('titulo').notNull(),
    etapa: etapaNegociacaoEnum('etapa').notNull().default('lead'),
    etapaDesde: timestamp('etapa_desde', { withTimezone: true }).notNull().defaultNow(),
    origem: origemLeadEnum('origem').notNull().default('outro'),
    dataDesejada: date('data_desejada', { mode: 'string' }),
    tipoEvento: text('tipo_evento'),
    /** Cachê proposto, em centavos. */
    valorCentavos: centavos('valor_centavos'),
    motivoPerda: text('motivo_perda'),
    observacoes: text('observacoes'),
    /** Próxima atividade combinada (ex.: "Ligar para confirmar") e a data dela. */
    proximaAtividade: text('proxima_atividade'),
    proximaAtividadeEm: date('proxima_atividade_em', { mode: 'string' }),
    /** Última movimentação (etapa, edição, anotação, hold): base do alerta de lead parado. */
    ultimaAtividadeEm: timestamp('ultima_atividade_em', { withTimezone: true }).notNull().defaultNow(),
    /** Quando saiu de "lead" pela primeira vez: base do tempo de resposta. */
    primeiraRespostaEm: timestamp('primeira_resposta_em', { withTimezone: true }),
    /** Show criado ao fechar a venda (bloco D). */
    eventoId: uuid('evento_id').references(() => evento.id),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }),
    /** Lixeira: marca de apagado e o lote que volta junto ao restaurar. */
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
    apagadoPor: uuid('apagado_por').references(() => usuario.id),
    loteLixeira: uuid('lote_lixeira'),
  },
  (t) => [
    index('negociacao_lote_lixeira').on(t.loteLixeira).where(sql`${t.loteLixeira} is not null`),
    index('negociacao_cliente').on(t.clienteId),
    index('negociacao_etapa').on(t.etapa),
    check('negociacao_titulo', sql`length(trim(${t.titulo})) > 0`),
    check('negociacao_valor', sql`${t.valorCentavos} is null or ${t.valorCentavos} > 0`),
    check('negociacao_perdido_motivo', sql`${t.etapa} <> 'perdido' or length(trim(coalesce(${t.motivoPerda}, ''))) > 0`),
  ],
);

/** Histórico da negociação: troca de etapa (com data) e anotações. Só aceita inserção. */
export const negociacaoHistorico = pgTable(
  'negociacao_historico',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    negociacaoId: uuid('negociacao_id').notNull().references(() => negociacao.id),
    /** 'etapa' ou 'nota'. */
    tipo: varchar('tipo', { length: 5 }).notNull(),
    de: etapaNegociacaoEnum('de'),
    para: etapaNegociacaoEnum('para'),
    texto: text('texto'),
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    index('negociacao_historico_negociacao').on(t.negociacaoId),
    check('negociacao_historico_tipo', sql`${t.tipo} in ('etapa', 'nota')`),
  ],
);

/** Opção de data (hold): segura a data até a validade. Não é show e não entra na agenda como confirmado. */
export const hold = pgTable(
  'hold',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    negociacaoId: uuid('negociacao_id').notNull().references(() => negociacao.id),
    data: date('data', { mode: 'string' }).notNull(),
    validade: date('validade', { mode: 'string' }).notNull(),
    /** 'ativo', 'liberado' (com motivo) ou 'convertido' (virou show, bloco D). */
    situacao: varchar('situacao', { length: 10 }).notNull().default('ativo'),
    motivoLiberacao: text('motivo_liberacao'),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }),
  },
  (t) => [
    index('hold_negociacao').on(t.negociacaoId),
    index('hold_data').on(t.data),
    check('hold_situacao', sql`${t.situacao} in ('ativo', 'liberado', 'convertido')`),
    check('hold_validade', sql`${t.validade} <= ${t.data}`),
  ],
);

/** Envios do formulário público, para o limite por origem. O IP nunca é guardado: só um resumo (hash) do dia. */
export const envioPublico = pgTable(
  'envio_publico',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    chave: varchar('chave', { length: 64 }).notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('envio_publico_chave').on(t.chave, t.criadoEm)],
);

// ---------------------------------------------------------------------------
// CRM e simulador (Fase 5, bloco C): filtros salvos, localização das cidades, simulador
// ---------------------------------------------------------------------------

/** Filtro combinado salvo com nome. É de quem salvou: ninguém mais vê. Cada tela ('crm', 'explorar') guarda e lista só os seus. */
export const filtroSalvo = pgTable(
  'filtro_salvo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
    /** Tela dona do filtro: 'crm' (padrão, o que já existia) ou 'explorar' (Explorar gastos). */
    tela: text('tela').notNull().default('crm'),
    nome: text('nome').notNull(),
    criterios: jsonb('criterios').notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [
    unique('filtro_salvo_nome').on(t.usuarioId, t.tela, t.nome),
    check('filtro_salvo_nome_vazio', sql`length(trim(${t.nome})) > 0`),
    check('filtro_salvo_tela', sql`${t.tela} in ('crm', 'explorar')`),
  ],
);

/**
 * Latitude e longitude de uma cidade (base pública do OpenStreetMap ou correção à mão), para a busca de dobra.
 * Em milionésimos de grau (inteiro). Cidade não achada fica marcada para correção.
 */
export const cidadeLocal = pgTable(
  'cidade_local',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Cidade sem acento, minúscula, + "|" + UF. */
    chave: text('chave').notNull(),
    cidade: text('cidade').notNull(),
    uf: varchar('uf', { length: 2 }),
    latMicro: integer('lat_micro'),
    lonMicro: integer('lon_micro'),
    /** 'osm', 'manual' ou 'nao_achada'. */
    origem: varchar('origem', { length: 10 }).notNull(),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cidade_local_chave').on(t.chave),
    check('cidade_local_origem', sql`${t.origem} in ('osm', 'manual', 'nao_achada')`),
    check('cidade_local_coordenadas', sql`${t.origem} = 'nao_achada' or (${t.latMicro} between -90000000 and 90000000 and ${t.lonMicro} between -180000000 and 180000000)`),
  ],
);

/** Rota do simulador salva para reaproveitar: distância digitada à mão e praças de pedágio. */
export const rotaSalva = pgTable(
  'rota_salva',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    origem: text('origem').notNull(),
    destino: text('destino').notNull(),
    segundaCidade: text('segunda_cidade'),
    /** Distância total da viagem (ida e volta), em km. */
    distanciaKm: integer('distancia_km').notNull(),
    /** [{ nome, valorCentavos }] */
    pedagios: jsonb('pedagios').notNull(),
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [check('rota_salva_distancia', sql`${t.distanciaKm} >= 0`), check('rota_salva_nome', sql`length(trim(${t.nome})) > 0`)],
);

/** Modelo da aba Outros do simulador (custos avulsos que se repetem). */
export const modeloOutros = pgTable(
  'modelo_outros',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    /** [{ nome, valorCentavos, pessoas, observacao }] */
    itens: jsonb('itens').notNull(),
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [check('modelo_outros_nome', sql`length(trim(${t.nome})) > 0`)],
);

/** Simulação de show salva. Os resultados (rateio, margem) são recalculados ao abrir. */
export const simulacao = pgTable(
  'simulacao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    titulo: text('titulo').notNull(),
    clienteId: uuid('cliente_id').references(() => cliente.id),
    data: date('data', { mode: 'string' }).notNull(),
    cacheCentavos: centavos('cache_centavos').notNull(),
    /** Todas as entradas do simulador (rota, carro, transporte, alimentação, outros, o que está incluído). */
    entrada: jsonb('entrada').notNull(),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }),
  },
  (t) => [
    index('simulacao_cliente').on(t.clienteId),
    check('simulacao_cache', sql`${t.cacheCentavos} > 0`),
    check('simulacao_titulo', sql`length(trim(${t.titulo})) > 0`),
  ],
);

// ---------------------------------------------------------------------------
// Financeiro (Fase 2): categorias, despesas recorrentes, faturas e lançamentos
// ---------------------------------------------------------------------------

export const categoria = pgTable(
  'categoria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    tipo: tipoCategoriaEnum('tipo').notNull(),
    /** Categorias que já existiam são do PJ. */
    escopo: escopoFinanceiroEnum('escopo').notNull().default('pj'),
    /** Posição na lista (orçamento e telas). */
    ordem: integer('ordem').notNull().default(0),
    ativo: boolean('ativo').notNull().default(true),
    criadoEm: criadoEm(),
  },
  (t) => [unique('categoria_nome_tipo_escopo').on(t.nome, t.tipo, t.escopo)],
);

export const subcategoria = pgTable(
  'subcategoria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    categoriaId: uuid('categoria_id').notNull().references(() => categoria.id),
    nome: text('nome').notNull(),
    ativo: boolean('ativo').notNull().default(true),
    criadoEm: criadoEm(),
  },
  (t) => [unique().on(t.categoriaId, t.nome)],
);

/**
 * Despesa recorrente ou parcelada: o modelo gera os lançamentos de cada mês.
 * Valor vazio = pendente de valor (os lançamentos gerados ficam fora dos totais).
 */
export const despesaModelo = pgTable(
  'despesa_modelo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tipo: tipoDespesaEnum('tipo').notNull(),
    descricao: text('descricao').notNull(),
    categoriaId: uuid('categoria_id').notNull().references(() => categoria.id),
    subcategoriaId: uuid('subcategoria_id').references(() => subcategoria.id),
    caixaId: uuid('caixa_id').notNull().references(() => caixa.id),
    contaId: uuid('conta_id').references(() => conta.id),
    cartaoId: uuid('cartao_id').references(() => cartao.id),
    formaPagamento: formaPagamentoEnum('forma_pagamento').notNull(),
    /** Fixa e balão: valor de cada vencimento (balão: total do ano). Parcelada: valor total. */
    valorCentavos: centavos('valor_centavos'),
    diaVencimento: integer('dia_vencimento').notNull(),
    /** Balão anual: mês do primeiro vencimento do ano (1 a 12). */
    mesVencimento: integer('mes_vencimento'),
    /** Primeiro mês de competência (sempre dia 1). */
    inicio: date('inicio', { mode: 'string' }).notNull(),
    /** Último mês (fixa com prazo). */
    termino: date('termino', { mode: 'string' }),
    /** Parcelada: número de parcelas. Balão: em quantas vezes o balão é pago. */
    numeroParcelas: integer('numero_parcelas'),
    /** Item da tela de Configuração que alimenta este valor (contador, internet...). */
    chaveConfiguracao: text('chave_configuracao').unique(),
    /** Dívida: quanto foi financiado (opcional). Com ele, o painel calcula os juros. */
    valorFinanciadoCentavos: centavos('valor_financiado_centavos'),
    /** Balão: correção anual. Percentual em centésimos de % (1050 = 10,5%) ou valor em centavos. */
    correcaoForma: formaCorrecaoEnum('correcao_forma'),
    correcaoValor: integer('correcao_valor'),
    /** Ano do último ciclo do balão que já recebeu a correção (impede aplicar duas vezes). */
    correcaoCicloAplicado: integer('correcao_ciclo_aplicado'),
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    /** Lixeira: marca de apagado e o lote que volta junto ao restaurar. */
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
    apagadoPor: uuid('apagado_por').references(() => usuario.id),
    loteLixeira: uuid('lote_lixeira'),
  },
  (t) => [
    index('despesa_modelo_lote_lixeira').on(t.loteLixeira).where(sql`${t.loteLixeira} is not null`),
    check('despesa_modelo_valor', sql`${t.valorCentavos} is null or ${t.valorCentavos} > 0`),
    check('despesa_modelo_financiado', sql`${t.valorFinanciadoCentavos} is null or ${t.valorFinanciadoCentavos} > 0`),
    check('despesa_modelo_dia', sql`${t.diaVencimento} between 1 and 31`),
    check('despesa_modelo_mes', sql`${t.mesVencimento} is null or ${t.mesVencimento} between 1 and 12`),
    check('despesa_modelo_parcelas', sql`${t.numeroParcelas} is null or ${t.numeroParcelas} between 1 and 120`),
    check('despesa_modelo_conta_ou_cartao', sql`${t.contaId} is null or ${t.cartaoId} is null`),
    check(
      'despesa_modelo_correcao',
      sql`(${t.correcaoForma} is null) = (${t.correcaoValor} is null) and (${t.correcaoValor} is null or ${t.correcaoValor} > 0)`,
    ),
  ],
);

/** Fatura de um cartão em um mês. Só existe para agrupar compras e receber um único pagamento. */
export const fatura = pgTable(
  'fatura',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cartaoId: uuid('cartao_id').notNull().references(() => cartao.id),
    /** Mês em que a fatura fecha (sempre dia 1). */
    mesReferencia: date('mes_referencia', { mode: 'string' }).notNull(),
    fechamento: date('fechamento', { mode: 'string' }).notNull(),
    vencimento: date('vencimento', { mode: 'string' }).notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [unique().on(t.cartaoId, t.mesReferencia)],
);

/** Situação do cupom fiscal enviado por foto (Bloco B). */
export const situacaoCupomEnum = pgEnum('situacao_cupom', ['para_confirmar', 'confirmado', 'descartado']);

/** Foto de cupom lida pela IA. Nada entra no Financeiro sem o ok de quem tem `financeiro: editar`. */
export const cupom = pgTable(
  'cupom',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caminho: text('caminho').notNull().unique(),
    /** Impede ler a mesma foto duas vezes. Fica nulo depois de descartado. */
    hashOriginal: text('hash_original').unique(),
    /** Gerada no aparelho: o reenvio offline não duplica. */
    chaveOffline: text('chave_offline').unique(),
    situacao: situacaoCupomEnum('situacao').notNull().default('para_confirmar'),
    /** Nulo quando o cupom não foi lido. */
    leitura: jsonb('leitura'),
    lidoEm: timestamp('lido_em', { withTimezone: true }),
    modelo: text('modelo'),
    tokensUsados: integer('tokens_usados').notNull().default(0),
    erroLeitura: text('erro_leitura'),
    naoJuntar: boolean('nao_juntar').notNull().default(false),
    enviadoPor: uuid('enviado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    confirmadoPor: uuid('confirmado_por').references(() => usuario.id),
    confirmadoEm: timestamp('confirmado_em', { withTimezone: true }),
  },
);

/** Dinheiro entregue a uma pessoa para gastar (não é despesa). Os gastos são despesas em dinheiro ligadas a ele. */
export const adiantamento = pgTable(
  'adiantamento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pessoaId: uuid('pessoa_id').notNull().references(() => pessoa.id),
    caixaId: uuid('caixa_id').notNull().references(() => caixa.id),
    contaId: uuid('conta_id').notNull().references(() => conta.id),
    valorCentavos: centavos('valor_centavos').notNull(),
    data: date('data', { mode: 'string' }).notNull(),
    descricao: text('descricao').notNull(),
    eventoId: uuid('evento_id').references((): AnyPgColumn => evento.id),
    centroCustoId: uuid('centro_custo_id').references((): AnyPgColumn => centroCusto.id),
    acertoTipo: text('acerto_tipo'),
    acertoValorCentavos: centavos('acerto_valor_centavos'),
    acertoData: date('acerto_data', { mode: 'string' }),
    acertoContaId: uuid('acerto_conta_id').references(() => conta.id),
    acertadoEm: timestamp('acertado_em', { withTimezone: true }),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
    apagadoPor: uuid('apagado_por').references(() => usuario.id),
    loteLixeira: uuid('lote_lixeira'),
  },
  (t) => [
    index('adiantamento_lote_lixeira').on(t.loteLixeira).where(sql`${t.loteLixeira} is not null`),
    check('adiantamento_valor', sql`${t.valorCentavos} > 0`),
    check('adiantamento_show_ou_centro', sql`${t.eventoId} is null or ${t.centroCustoId} is null`),
    check('adiantamento_acerto_tipo', sql`${t.acertoTipo} is null or ${t.acertoTipo} in ('devolucao', 'complemento')`),
    check('adiantamento_acerto_valor', sql`${t.acertoValorCentavos} is null or ${t.acertoValorCentavos} >= 0`),
  ],
);

export const lancamento = pgTable(
  'lancamento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tipo: tipoLancamentoEnum('tipo').notNull(),
    status: statusLancamentoEnum('status').notNull().default('previsto'),
    tipoDespesa: tipoDespesaEnum('tipo_despesa'),
    categoriaId: uuid('categoria_id').references(() => categoria.id),
    subcategoriaId: uuid('subcategoria_id').references(() => subcategoria.id),
    descricao: text('descricao').notNull(),
    /** Vazio = pendente de valor: não entra em totais, saldos nem projeções. */
    valorCentavos: centavos('valor_centavos'),
    competencia: date('competencia', { mode: 'string' }).notNull(),
    vencimento: date('vencimento', { mode: 'string' }).notNull(),
    dataPagamento: date('data_pagamento', { mode: 'string' }),
    caixaId: uuid('caixa_id').notNull().references(() => caixa.id),
    contaId: uuid('conta_id').references(() => conta.id),
    /** Transferência: caixa e conta que recebem. */
    caixaDestinoId: uuid('caixa_destino_id').references(() => caixa.id),
    contaDestinoId: uuid('conta_destino_id').references(() => conta.id),
    /**
     * Compra no cartão: o cartão e a fatura (uma compra pertence a uma só fatura).
     * O vencimento da compra é o da fatura; ela vira "paga" quando a fatura é paga.
     */
    cartaoId: uuid('cartao_id').references(() => cartao.id),
    dataCompra: date('data_compra', { mode: 'string' }),
    faturaId: uuid('fatura_id').references(() => fatura.id),
    /** Pagamento de fatura: qual fatura ele quita. */
    faturaPagaId: uuid('fatura_paga_id').references(() => fatura.id),
    formaPagamento: formaPagamentoEnum('forma_pagamento').notNull(),
    /** Receita: contratante. */
    clienteId: uuid('cliente_id').references(() => cliente.id),
    despesaModeloId: uuid('despesa_modelo_id').references(() => despesaModelo.id),
    /** Show ligado (cachê, comissão ou custo do show). */
    eventoId: uuid('evento_id').references(() => evento.id),
    /** Centro de custo (Carro, Estúdio, turnê). Um lançamento vai para um show ou para um centro, não para os dois. */
    centroCustoId: uuid('centro_custo_id').references((): AnyPgColumn => centroCusto.id),
    /** Preenchido só nos lançamentos que o evento gera sozinho. */
    origemEvento: origemEventoEnum('origem_evento'),
    /** Repasse de quarta que pagou este cachê/comissão. */
    repasseId: uuid('repasse_id').references(() => repasse.id),
    /** Ajuste (juros, multa, desconto, correção): a parcela de origem. O valor base dela não muda. */
    ajusteDeId: uuid('ajuste_de_id').references((): AnyPgColumn => lancamento.id),
    tipoAjuste: tipoAjusteEnum('tipo_ajuste'),
    parcelaNumero: integer('parcela_numero'),
    parcelaTotal: integer('parcela_total'),
    /** Já pago antes da data de início do controle: fica no histórico (show, relatórios), fora do saldo e do fluxo. */
    antesDoControle: boolean('antes_do_controle').notNull().default(false),
    /** Gerada no aparelho: o reenvio do mesmo lançamento offline não duplica. */
    chaveOffline: text('chave_offline').unique(),
    /** Cupom (foto) que originou ou foi juntado a este lançamento. */
    cupomId: uuid('cupom_id').references(() => cupom.id),
    /** Reembolso: pessoa que pagou do próprio bolso. A despesa fica prevista até o reembolso ser pago. */
    pagoPorPessoaId: uuid('pago_por_pessoa_id').references(() => pessoa.id),
    /** Gasto feito com um adiantamento (despesa em dinheiro, sem conta). */
    adiantamentoId: uuid('adiantamento_id').references(() => adiantamento.id),
    observacoes: text('observacoes'),
    motivoCancelamento: text('motivo_cancelamento'),
    canceladoEm: timestamp('cancelado_em', { withTimezone: true }),
    canceladoPor: uuid('cancelado_por').references(() => usuario.id),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }),
    /** Lixeira: marca de apagado e o lote que volta junto ao restaurar. */
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
    apagadoPor: uuid('apagado_por').references(() => usuario.id),
    loteLixeira: uuid('lote_lixeira'),
  },
  (t) => [
    index('lancamento_lote_lixeira').on(t.loteLixeira).where(sql`${t.loteLixeira} is not null`),
    check(
      'lancamento_valor_positivo',
      sql`${t.valorCentavos} is null or ${t.valorCentavos} > 0 or (${t.tipoAjuste} = 'desconto' and ${t.valorCentavos} < 0)`,
    ),
    check('lancamento_ajuste', sql`(${t.ajusteDeId} is null) = (${t.tipoAjuste} is null)`),
    /** Um ajuste ativo de cada tipo por parcela: lançar de novo atualiza em vez de duplicar. */
    uniqueIndex('lancamento_ajuste_tipo')
      .on(t.ajusteDeId, t.tipoAjuste)
      .where(sql`${t.ajusteDeId} is not null and ${t.status} <> 'cancelado' and ${t.apagadoEm} is null`),
    check(
      'lancamento_pendente_so_despesa',
      sql`${t.valorCentavos} is not null or (${t.tipo} = 'despesa' and ${t.cartaoId} is null)`,
    ),
    check(
      'lancamento_pago_completo',
      sql`${t.status} <> 'pago' or (${t.valorCentavos} is not null and ${t.dataPagamento} is not null)`,
    ),
    check(
      'lancamento_cancelado_com_motivo',
      sql`${t.status} <> 'cancelado' or length(trim(coalesce(${t.motivoCancelamento}, ''))) > 0`,
    ),
    check(
      'lancamento_transferencia',
      sql`(${t.tipo} = 'transferencia') = (${t.caixaDestinoId} is not null) and (${t.caixaDestinoId} is null or ${t.caixaDestinoId} <> ${t.caixaId})`,
    ),
    check('lancamento_pagamento_fatura', sql`(${t.tipo} = 'pagamento_fatura') = (${t.faturaPagaId} is not null)`),
    check(
      'lancamento_compra_cartao',
      sql`(${t.cartaoId} is null) = (${t.faturaId} is null) and (${t.cartaoId} is null) = (${t.dataCompra} is null) and (${t.cartaoId} is null or (${t.tipo} = 'despesa' and ${t.formaPagamento} = 'cartao_credito'))`,
    ),
    check('lancamento_conta_ou_cartao', sql`${t.contaId} is null or ${t.cartaoId} is null`),
    check(
      'lancamento_categoria',
      sql`${t.tipo} in ('transferencia', 'pagamento_fatura') or ${t.categoriaId} is not null`,
    ),
    /** Regra da fatura: no máximo um pagamento ativo por fatura. */
    uniqueIndex('lancamento_um_pagamento_por_fatura')
      .on(t.faturaPagaId)
      .where(sql`${t.faturaPagaId} is not null and ${t.status} <> 'cancelado' and ${t.apagadoEm} is null`),
    /** O modelo nunca gera duas vezes o mesmo mês. */
    uniqueIndex('lancamento_modelo_competencia')
      .on(t.despesaModeloId, t.competencia)
      .where(sql`${t.despesaModeloId} is not null`),
    check('lancamento_pago_por', sql`${t.pagoPorPessoaId} is null or (${t.tipo} = 'despesa' and ${t.cartaoId} is null)`),
    check(
      'lancamento_adiantamento',
      sql`${t.adiantamentoId} is null or (${t.tipo} = 'despesa' and ${t.formaPagamento} = 'dinheiro' and ${t.contaId} is null)`,
    ),
    index('lancamento_cupom').on(t.cupomId).where(sql`${t.cupomId} is not null`),
    index('lancamento_adiantamento_idx').on(t.adiantamentoId).where(sql`${t.adiantamentoId} is not null`),
    check('lancamento_origem_evento', sql`${t.origemEvento} is null or ${t.eventoId} is not null`),
    check('lancamento_show_ou_centro', sql`${t.eventoId} is null or ${t.centroCustoId} is null`),
    index('lancamento_centro_custo').on(t.centroCustoId).where(sql`${t.centroCustoId} is not null`),
    /** Cada show gera no máximo um cachê e uma comissão ativos por parcela (sem parcela = 0). */
    uniqueIndex('lancamento_evento_origem_parcela')
      .on(t.eventoId, t.origemEvento, sql`coalesce(${t.parcelaNumero}, 0)`)
      .where(sql`${t.origemEvento} is not null and ${t.status} <> 'cancelado'`),
    index('lancamento_evento').on(t.eventoId),
    index('lancamento_vencimento').on(t.vencimento),
    index('lancamento_competencia').on(t.competencia),
    index('lancamento_fatura').on(t.faturaId),
  ],
);

/** Divisão de uma despesa entre integrantes da equipe, por percentual ou valor fixo. */
export const lancamentoDivisao = pgTable(
  'lancamento_divisao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    lancamentoId: uuid('lancamento_id').notNull().references(() => lancamento.id),
    integrante: text('integrante').notNull(),
    /** Percentual em pontos-base: 10000 = 100%. */
    percentualBp: integer('percentual_bp'),
    valorCentavos: centavos('valor_centavos'),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('divisao_um_criterio', sql`(${t.percentualBp} is null) <> (${t.valorCentavos} is null)`),
    check('divisao_percentual', sql`${t.percentualBp} is null or ${t.percentualBp} between 1 and 10000`),
    check('divisao_valor', sql`${t.valorCentavos} is null or ${t.valorCentavos} > 0`),
  ],
);

/** Centro de custo além dos shows (cada show já é um): Carro, Estúdio, "Turnê Sul jan/27". Não se apaga: arquiva. */
export const centroCusto = pgTable(
  'centro_custo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    arquivado: boolean('arquivado').notNull().default(false),
    criadoEm: criadoEm(),
  },
  (t) => [unique('centro_custo_nome').on(t.nome), check('centro_custo_nome_preenchido', sql`length(trim(${t.nome})) > 0`)],
);

/**
 * Rateio: a parte de um gasto em cada show ou centro de custo. As partes somam o valor do lançamento.
 * Com rateio, o show/centro direto do lançamento fica vazio. Some junto com o lançamento na lixeira.
 */
export const lancamentoRateio = pgTable(
  'lancamento_rateio',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    lancamentoId: uuid('lancamento_id').notNull().references(() => lancamento.id),
    eventoId: uuid('evento_id').references(() => evento.id),
    centroCustoId: uuid('centro_custo_id').references(() => centroCusto.id),
    valorCentavos: centavos('valor_centavos').notNull(),
    /** Posição da parte (a ordem em que foi escolhida; a sobra dos centavos fica na primeira). */
    ordem: integer('ordem').notNull().default(0),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('rateio_um_destino', sql`(${t.eventoId} is null) <> (${t.centroCustoId} is null)`),
    check('rateio_valor_positivo', sql`${t.valorCentavos} > 0`),
    index('lancamento_rateio_lancamento').on(t.lancamentoId),
    index('lancamento_rateio_evento').on(t.eventoId).where(sql`${t.eventoId} is not null`),
    uniqueIndex('lancamento_rateio_evento_unico').on(t.lancamentoId, t.eventoId).where(sql`${t.eventoId} is not null`),
    uniqueIndex('lancamento_rateio_centro_unico').on(t.lancamentoId, t.centroCustoId).where(sql`${t.centroCustoId} is not null`),
  ],
);

/** Limite mensal de gastos por categoria. */
export const orcamento = pgTable(
  'orcamento',
  {
    categoriaId: uuid('categoria_id').primaryKey().references(() => categoria.id),
    limiteMensalCentavos: centavos('limite_mensal_centavos').notNull(),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('orcamento_limite', sql`${t.limiteMensalCentavos} > 0`)],
);

/** Comprovante: o arquivo fica no armazenamento privado; aqui só o endereço interno. */
export const anexo = pgTable('anexo', {
  id: uuid('id').primaryKey().defaultRandom(),
  lancamentoId: uuid('lancamento_id').notNull().references(() => lancamento.id),
  caminho: text('caminho').notNull().unique(),
  nomeArquivo: text('nome_arquivo').notNull(),
  tipoMime: text('tipo_mime').notNull(),
  tamanhoBytes: integer('tamanho_bytes').notNull(),
  criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
  criadoEm: criadoEm(),
});

/** Etiqueta do financeiro (sem grupo) ou do CRM (com grupo: tipo de evento, origem, temperatura...). */
export const etiqueta = pgTable(
  'etiqueta',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull().unique(),
    criadoEm: criadoEm(),
    grupo: text('grupo'),
    /** Cor em hexadecimal, ex.: #2f6b3a. */
    cor: varchar('cor', { length: 7 }).notNull().default('#6b5e52'),
    /** Etiqueta escondida das listas (nada é apagado). */
    arquivada: boolean('arquivada').notNull().default(false),
  },
  (t) => [check('etiqueta_cor', sql`${t.cor} ~ '^#[0-9a-fA-F]{6}$'`)],
);

export const clienteEtiqueta = pgTable(
  'cliente_etiqueta',
  {
    clienteId: uuid('cliente_id').notNull().references(() => cliente.id),
    etiquetaId: uuid('etiqueta_id').notNull().references(() => etiqueta.id),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [primaryKey({ columns: [t.clienteId, t.etiquetaId] })],
);

export const lancamentoEtiqueta = pgTable(
  'lancamento_etiqueta',
  {
    lancamentoId: uuid('lancamento_id').notNull().references(() => lancamento.id),
    etiquetaId: uuid('etiqueta_id').notNull().references(() => etiqueta.id),
  },
  (t) => [primaryKey({ columns: [t.lancamentoId, t.etiquetaId] })],
);

// ---------------------------------------------------------------------------
// Eventos e agenda (Fase 3)
// ---------------------------------------------------------------------------

/** Horário "HH:MM" (hora local de São Paulo). */
const horario = (coluna: string) => varchar(coluna, { length: 5 });

export const evento = pgTable(
  'evento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    data: date('data', { mode: 'string' }).notNull(),
    inicio: horario('inicio'),
    fim: horario('fim'),
    cidade: text('cidade').notNull(),
    uf: varchar('uf', { length: 2 }),
    local: text('local'),
    clienteId: uuid('cliente_id').references(() => cliente.id),
    /** Contratante sem cadastro no CRM. */
    contratante: text('contratante'),
    /** Valor total da data (cachê artístico + ajuda de custo). */
    cacheCentavos: centavos('cache_centavos'),
    /** Ajuda de custo dentro do valor total: a comissão não incide sobre ela. Shows antigos: 0. */
    ajudaCustoCentavos: centavos('ajuda_custo_centavos').notNull().default(0),
    /** Comissão do escritório gravada no evento (2000 = 20%). */
    comissaoBp: integer('comissao_bp').notNull().default(2000),
    status: statusEventoEnum('status').notNull(),
    prazoReserva: date('prazo_reserva', { mode: 'string' }),
    vendedorId: uuid('vendedor_id').references(() => usuario.id),
    /** Artista dono do show (pessoa tipo artista). Nulo = show da casa/agência sem artista definido. */
    artistaId: uuid('artista_id').references(() => pessoa.id),
    origem: text('origem').notNull().default('manual'),
    /** Código do show no System One (importação por arquivo): identifica o repetido. */
    systemOneId: text('system_one_id'),
    /** Show de histórico (importado, anterior ao corte): não gera cachê nem comissão no financeiro. */
    semFinanceiro: boolean('sem_financeiro').notNull().default(false),
    observacoes: text('observacoes'),
    motivoCancelamento: text('motivo_cancelamento'),
    canceladoEm: timestamp('cancelado_em', { withTimezone: true }),
    canceladoPor: uuid('cancelado_por').references(() => usuario.id),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }),
    /** Lixeira: marca de apagado e o lote que volta junto ao restaurar. */
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
    apagadoPor: uuid('apagado_por').references(() => usuario.id),
    loteLixeira: uuid('lote_lixeira'),
  },
  (t) => [
    index('evento_lote_lixeira').on(t.loteLixeira).where(sql`${t.loteLixeira} is not null`),
    check('evento_cache_positivo', sql`${t.cacheCentavos} is null or ${t.cacheCentavos} > 0`),
    check('evento_verde_com_cache', sql`${t.status} <> 'verde' or ${t.cacheCentavos} is not null`),
    check('evento_amarelo_com_prazo', sql`${t.status} <> 'amarelo' or ${t.prazoReserva} is not null`),
    check('evento_cinza_com_motivo', sql`${t.status} <> 'cinza' or length(trim(coalesce(${t.motivoCancelamento}, ''))) > 0`),
    check('evento_comissao', sql`${t.comissaoBp} between 0 and 10000`),
    check(
      'evento_ajuda_custo',
      sql`${t.ajudaCustoCentavos} >= 0 and (${t.cacheCentavos} is null or ${t.ajudaCustoCentavos} < ${t.cacheCentavos})`,
    ),
    check('evento_inicio', sql`${t.inicio} is null or ${t.inicio} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check('evento_fim', sql`${t.fim} is null or ${t.fim} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check('evento_origem', sql`${t.origem} in ('manual', 'crm', 'importacao')`),
    index('evento_data').on(t.data),
    index('evento_artista').on(t.artistaId),
    uniqueIndex('evento_system_one').on(t.systemOneId).where(sql`${t.systemOneId} is not null`),
  ],
);

/** Registro de cada importação de shows do System One (quem, quando, arquivo e contagens). */
export const importacaoSystemOne = pgTable(
  'importacao_system_one',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nomeArquivo: text('nome_arquivo').notNull(),
    criados: integer('criados').notNull(),
    atualizados: integer('atualizados').notNull(),
    ignorados: integer('ignorados').notNull(),
    importadoPor: uuid('importado_por').notNull().references(() => usuario.id),
    importadoEm: criadoEm('importado_em'),
  },
  (t) => [check('importacao_system_one_contagens', sql`${t.criados} >= 0 and ${t.atualizados} >= 0 and ${t.ignorados} >= 0`)],
);

/**
 * Equipe escalada: usuário do sistema (vê o show na Produção), pessoa cadastrada ou nome livre (exatamente um).
 * Com valor, a despesa prevista do show fica ligada em `lancamentoId`; sem ela, o valor está pendente.
 */
export const eventoEquipe = pgTable(
  'evento_equipe',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventoId: uuid('evento_id').notNull().references(() => evento.id),
    usuarioId: uuid('usuario_id').references(() => usuario.id),
    pessoaId: uuid('pessoa_id').references(() => pessoa.id),
    nome: text('nome'),
    funcao: text('funcao').notNull(),
    valorCentavos: centavos('valor_centavos'),
    lancamentoId: uuid('lancamento_id').references(() => lancamento.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('evento_equipe_pessoa', sql`num_nonnulls(${t.usuarioId}, ${t.pessoaId}, ${t.nome}) = 1`),
    check('evento_equipe_valor_positivo', sql`${t.valorCentavos} is null or ${t.valorCentavos} > 0`),
    uniqueIndex('evento_equipe_usuario').on(t.eventoId, t.usuarioId).where(sql`${t.usuarioId} is not null`),
    uniqueIndex('evento_equipe_pessoa_unica').on(t.eventoId, t.pessoaId).where(sql`${t.pessoaId} is not null`),
    uniqueIndex('evento_equipe_lancamento').on(t.lancamentoId).where(sql`${t.lancamentoId} is not null`),
    index('evento_equipe_evento').on(t.eventoId),
  ],
);

/** Deslocamento do show. Saída e chegada em hora local de São Paulo. */
export const deslocamento = pgTable(
  'deslocamento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventoId: uuid('evento_id').notNull().references(() => evento.id),
    tipo: text('tipo').notNull(),
    origem: text('origem').notNull(),
    destino: text('destino').notNull(),
    saida: timestamp('saida', { mode: 'string' }).notNull(),
    chegada: timestamp('chegada', { mode: 'string' }).notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('deslocamento_tipo', sql`${t.tipo} in ('carro', 'van', 'aviao', 'onibus', 'outro')`),
    check('deslocamento_horarios', sql`${t.chegada} > ${t.saida}`),
    index('deslocamento_evento').on(t.eventoId),
  ],
);

/** Repasse de quarta: o que a agência depositou. Os cachês e comissões pagos apontam para ele. */
export const repasse = pgTable(
  'repasse',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    quarta: date('quarta', { mode: 'string' }).notNull(),
    dataRecebimento: date('data_recebimento', { mode: 'string' }).notNull(),
    valorRecebidoCentavos: centavos('valor_recebido_centavos').notNull(),
    valorEsperadoCentavos: centavos('valor_esperado_centavos').notNull(),
    caixaId: uuid('caixa_id').notNull().references(() => caixa.id),
    contaId: uuid('conta_id').references(() => conta.id),
    observacoes: text('observacoes'),
    cancelado: boolean('cancelado').notNull().default(false),
    motivoCancelamento: text('motivo_cancelamento'),
    canceladoEm: timestamp('cancelado_em', { withTimezone: true }),
    canceladoPor: uuid('cancelado_por').references(() => usuario.id),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('repasse_valores', sql`${t.valorRecebidoCentavos} > 0 and ${t.valorEsperadoCentavos} > 0`),
    check('repasse_quarta', sql`extract(isodow from ${t.quarta}) = 3`),
    check('repasse_cancelado_com_motivo', sql`not ${t.cancelado} or length(trim(coalesce(${t.motivoCancelamento}, ''))) > 0`),
    index('repasse_quarta_idx').on(t.quarta),
  ],
);

// ---------------------------------------------------------------------------
// Produção: ficha do evento (Fase 4)
// ---------------------------------------------------------------------------

/** Uma ficha por show. Nada é apagado: itens removidos ficam marcados. */
export const ficha = pgTable('ficha', {
  id: uuid('id').primaryKey().defaultRandom(),
  eventoId: uuid('evento_id').notNull().unique().references(() => evento.id),
  status: statusFichaEnum('status').notNull().default('em_edicao'),
  prontaEm: timestamp('pronta_em', { withTimezone: true }),
  prontaPor: uuid('pronta_por').references(() => usuario.id),
  criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
  criadoEm: criadoEm(),
  /** Última alteração em qualquer parte da ficha (seção "Observações e controle"). */
  alteradoPor: uuid('alterado_por').notNull().references(() => usuario.id),
  alteradoEm: timestamp('alterado_em', { withTimezone: true }).notNull().defaultNow(),
});

export const fichaSecao = pgTable(
  'ficha_secao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fichaId: uuid('ficha_id').notNull().references(() => ficha.id),
    tipo: tipoSecaoEnum('tipo').notNull(),
    /** Um status por seção (o dono pediu em 02/12/2026). */
    status: statusCampoEnum('status').notNull().default('pendente'),
    responsavelId: uuid('responsavel_id').references(() => usuario.id),
    observacoes: text('observacoes'),
  },
  (t) => [unique('ficha_secao_unica').on(t.fichaId, t.tipo)],
);

/** Campo da seção. A lista de campos fica no código (packages/producao). */
export const fichaCampo = pgTable(
  'ficha_campo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    secaoId: uuid('secao_id').notNull().references(() => fichaSecao.id),
    chave: text('chave').notNull(),
    valor: text('valor'),
    status: statusCampoEnum('status').notNull().default('pendente'),
  },
  (t) => [unique('ficha_campo_unico').on(t.secaoId, t.chave)],
);

/** Contatos de produção e de emergência. Telefone normalizado: 55 + DDD + número. */
export const fichaContato = pgTable(
  'ficha_contato',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    secaoId: uuid('secao_id').notNull().references(() => fichaSecao.id),
    funcao: text('funcao').notNull(),
    nome: text('nome').notNull(),
    telefone: varchar('telefone', { length: 13 }),
    status: statusCampoEnum('status').notNull().default('pendente'),
    removido: boolean('removido').notNull().default(false),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('ficha_contato_telefone', sql`${t.telefone} is null or ${t.telefone} ~ '^55[1-9][0-9]{9,10}$'`),
    index('ficha_contato_secao').on(t.secaoId),
  ],
);

export const fichaChecklist = pgTable(
  'ficha_checklist',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    secaoId: uuid('secao_id').notNull().references(() => fichaSecao.id),
    texto: text('texto').notNull(),
    feito: boolean('feito').notNull().default(false),
    feitoPor: uuid('feito_por').references(() => usuario.id),
    feitoEm: timestamp('feito_em', { withTimezone: true }),
    removido: boolean('removido').notNull().default(false),
    criadoEm: criadoEm(),
  },
  (t) => [index('ficha_checklist_secao').on(t.secaoId)],
);

/** Rider, fotos de palco e outros arquivos, no armazenamento privado. */
export const fichaAnexo = pgTable(
  'ficha_anexo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    secaoId: uuid('secao_id').notNull().references(() => fichaSecao.id),
    caminho: text('caminho').notNull().unique(),
    nomeArquivo: text('nome_arquivo').notNull(),
    tipoMime: text('tipo_mime').notNull(),
    tamanhoBytes: integer('tamanho_bytes').notNull(),
    removido: boolean('removido').notNull().default(false),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [index('ficha_anexo_secao').on(t.secaoId)],
);

/**
 * PDF da versão do grupo, uma linha por versão. O link público usa o código (token),
 * vale até 7 dias depois do show e pode ser revogado. Nova versão revoga a anterior.
 */
export const fichaDocumento = pgTable(
  'ficha_documento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fichaId: uuid('ficha_id').notNull().references(() => ficha.id),
    versao: integer('versao').notNull(),
    caminho: text('caminho').notNull().unique(),
    token: varchar('token', { length: 64 }).notNull().unique(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    revogadoEm: timestamp('revogado_em', { withTimezone: true }),
    revogadoPor: uuid('revogado_por').references(() => usuario.id),
    geradoPor: uuid('gerado_por').notNull().references(() => usuario.id),
    geradoEm: criadoEm('gerado_em'),
  },
  (t) => [unique('ficha_documento_versao').on(t.fichaId, t.versao)],
);

// ---------------------------------------------------------------------------
// Financeiro: preferências, metas, avisos e importação bancária
// ---------------------------------------------------------------------------

/** Preferências de cada pessoa (ordem das abas, mostrar metas concluídas no painel...). */
export const preferencia = pgTable(
  'preferencia',
  {
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
    chave: text('chave').notNull(),
    valor: jsonb('valor').notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.usuarioId, t.chave] })],
);

/** Meta financeira (ex.: R$ 50 mil de caixa operacional). Remover = arquivar; nada é apagado. */
export const meta = pgTable(
  'meta',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    escopo: escopoFinanceiroEnum('escopo').notNull(),
    nome: text('nome').notNull(),
    valorAlvoCentavos: centavos('valor_alvo_centavos').notNull(),
    icone: text('icone').notNull().default('alvo'),
    /** manual: valor informado; saldo_escopo: saldo realizado dos caixas do PJ ou do PF. */
    fonte: fonteMetaEnum('fonte').notNull().default('manual'),
    valorAtualCentavos: centavos('valor_atual_centavos').notNull().default(0),
    concluidaEm: timestamp('concluida_em', { withTimezone: true }),
    /** A animação de comemoração já foi mostrada. */
    comemoradaEm: timestamp('comemorada_em', { withTimezone: true }),
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('meta_alvo', sql`${t.valorAlvoCentavos} > 0`),
    check('meta_atual', sql`${t.valorAtualCentavos} >= 0`),
    check('meta_nome', sql`length(trim(${t.nome})) > 0`),
  ],
);

/** Aparelho inscrito para receber notificações push (celular ou computador). */
export const inscricaoPush = pgTable('inscricao_push', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  ativo: boolean('ativo').notNull().default(true),
  criadoEm: criadoEm(),
});

/** Aviso de vencimento já enviado (não repete o mesmo aviso no mesmo dia). */
export const avisoEnviado = pgTable('aviso_enviado', {
  chave: text('chave').primaryKey(),
  enviadoEm: timestamp('enviado_em', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Conexão com banco: agregador de Open Finance (Pluggy), APIs diretas PJ (Sicredi, Inter Empresas)
 * ou importação de arquivo OFX. Chaves e segredos ficam só em variáveis de ambiente.
 */
export const conexaoBancaria = pgTable('conexao_bancaria', {
  id: uuid('id').primaryKey().defaultRandom(),
  provedor: provedorBancoEnum('provedor').notNull(),
  escopo: escopoFinanceiroEnum('escopo').notNull(),
  nome: text('nome').notNull(),
  /** Identificador da conexão no provedor (item da Pluggy, conta na API). Nunca senha. */
  idExterno: text('id_externo'),
  contaId: uuid('conta_id').references(() => conta.id),
  consentimentoExpiraEm: date('consentimento_expira_em', { mode: 'string' }),
  ultimaSincronizacao: timestamp('ultima_sincronizacao', { withTimezone: true }),
  ultimoErro: text('ultimo_erro'),
  ativo: boolean('ativo').notNull().default(true),
  /** Titular da conta conectada (quem autorizou no banco). Base da política de 1 conexão PF + 1 PJ. */
  titularId: uuid('titular_id').references(() => usuario.id),
  criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
  criadoEm: criadoEm(),
});

/**
 * Pedido de conexões bancárias adicionais (além da política de 1 PF + 1 PJ por titular).
 * O administrador aprova, recusa ou revoga no painel autenticado; nada é aprovado por link de e-mail.
 * Nada é apagado: a linha guarda o histórico inteiro da decisão.
 */
export const solicitacaoConexao = pgTable(
  'solicitacao_conexao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    solicitanteId: uuid('solicitante_id').notNull().references(() => usuario.id),
    /** Titular das conexões. Normalmente é o próprio solicitante. */
    titularId: uuid('titular_id').notNull().references(() => usuario.id),
    escopo: escopoFinanceiroEnum('escopo').notNull(),
    quantidade: integer('quantidade').notNull(),
    justificativa: text('justificativa').notNull(),
    situacao: text('situacao').notNull().default('pendente'),
    decididoPor: uuid('decidido_por').references(() => usuario.id),
    decididoEm: timestamp('decidido_em', { withTimezone: true }),
    motivoDecisao: text('motivo_decisao'),
    /** Quantos dias a liberação vale a partir da decisão. Null = sem prazo. */
    validadeDias: integer('validade_dias'),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('solicitacao_conexao_quantidade', sql`${t.quantidade} > 0`),
    check('solicitacao_conexao_situacao', sql`${t.situacao} in ('pendente', 'aprovada', 'recusada', 'revogada')`),
    check('solicitacao_conexao_validade', sql`${t.validadeDias} is null or ${t.validadeDias} > 0`),
    index('solicitacao_conexao_situacao').on(t.situacao),
    index('solicitacao_conexao_titular').on(t.titularId),
  ],
);

/** Movimento vindo do banco, antes de virar (ou ser ligado a) um lançamento. */
export const transacaoBancaria = pgTable(
  'transacao_bancaria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conexaoId: uuid('conexao_id').references(() => conexaoBancaria.id),
    provedor: provedorBancoEnum('provedor').notNull(),
    /** Identificador do movimento no banco (FITID no OFX): impede importar duas vezes. */
    idExterno: text('id_externo').notNull(),
    escopo: escopoFinanceiroEnum('escopo').notNull(),
    contaId: uuid('conta_id').references(() => conta.id),
    cartaoId: uuid('cartao_id').references(() => cartao.id),
    /** Últimos 4 dígitos do cartão informados pelo banco, para identificar o cartão. */
    finalCartao: varchar('final_cartao', { length: 4 }),
    data: date('data', { mode: 'string' }).notNull(),
    descricao: text('descricao').notNull(),
    /** Positivo entra, negativo sai. */
    valorCentavos: bigint('valor_centavos', { mode: 'number' }).notNull(),
    parcelaNumero: integer('parcela_numero'),
    parcelaTotal: integer('parcela_total'),
    classe: classeTransacaoEnum('classe').notNull().default('pendente'),
    lancamentoId: uuid('lancamento_id').references(() => lancamento.id),
    /** Crédito do banco que é o depósito do recebimento de quarta (Fase 6). */
    repasseId: uuid('repasse_id').references(() => repasse.id),
    /** Movimento do banco conciliado com um adiantamento (entrega ou acerto), não com um lançamento. */
    adiantamentoId: uuid('adiantamento_id').references(() => adiantamento.id),
    /** "Não é nenhum destes": a junção automática e as dúvidas pulam o movimento, que segue em movimento sem lançamento. */
    naoJuntar: boolean('nao_juntar').notNull().default(false),
    importadoPor: uuid('importado_por').notNull().references(() => usuario.id),
    importadoEm: criadoEm('importado_em'),
  },
  (t) => [
    unique('transacao_bancaria_origem').on(t.provedor, t.idExterno),
    check('transacao_valor', sql`${t.valorCentavos} <> 0`),
    index('transacao_bancaria_data').on(t.data),
    uniqueIndex('transacao_bancaria_repasse').on(t.repasseId).where(sql`${t.repasseId} is not null`),
  ],
);

/** Junção de lançamentos com um movimento do banco, um pix de cachê ou um cupom. Guarda o estado anterior para desfazer. */
export const juncao = pgTable(
  'juncao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tipo: text('tipo').notNull(),
    transacaoId: uuid('transacao_id').references(() => transacaoBancaria.id),
    cupomId: uuid('cupom_id').references(() => cupom.id),
    lancamentoIds: uuid('lancamento_ids').array().notNull(),
    criadosIds: uuid('criados_ids').array().notNull().default(sql`'{}'::uuid[]`),
    estadoAnterior: jsonb('estado_anterior').notNull(),
    automatica: boolean('automatica').notNull(),
    criadoEm: criadoEm(),
    /** Nulo quando a junção é automática. */
    criadoPor: uuid('criado_por').references(() => usuario.id),
    desfeitaEm: timestamp('desfeita_em', { withTimezone: true }),
    desfeitaPor: uuid('desfeita_por').references(() => usuario.id),
  },
  (t) => [
    index('juncao_transacao').on(t.transacaoId).where(sql`${t.transacaoId} is not null`),
    index('juncao_cupom').on(t.cupomId).where(sql`${t.cupomId} is not null`),
    check('juncao_tipo', sql`${t.tipo} in ('transacao', 'pix_cache', 'cupom')`)],
);

// ---------------------------------------------------------------------------
// CRM (Fase 5, bloco D): contrato, parcelas e pós-venda
// ---------------------------------------------------------------------------

/** Modelo de contrato (.docx) enviado pelo dono. Só um fica ativo; os anteriores ficam guardados. */
export const modeloContrato = pgTable(
  'modelo_contrato',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nomeArquivo: text('nome_arquivo').notNull(),
    /** Endereço interno no armazenamento privado. */
    caminho: text('caminho').notNull().unique(),
    tamanhoBytes: integer('tamanho_bytes').notNull(),
    ativo: boolean('ativo').notNull().default(true),
    enviadoPor: uuid('enviado_por').notNull().references(() => usuario.id),
    enviadoEm: criadoEm('enviado_em'),
  },
  (t) => [uniqueIndex('modelo_contrato_um_ativo').on(t.ativo).where(sql`${t.ativo}`)],
);

/** Contrato gerado para um show: cada nova geração é uma nova versão (nada é apagado). */
export const contrato = pgTable(
  'contrato',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventoId: uuid('evento_id').notNull().references(() => evento.id),
    negociacaoId: uuid('negociacao_id').references(() => negociacao.id),
    clienteId: uuid('cliente_id').references(() => cliente.id),
    modeloId: uuid('modelo_id').notNull().references(() => modeloContrato.id),
    versao: integer('versao').notNull(),
    caminho: text('caminho').notNull().unique(),
    nomeArquivo: text('nome_arquivo').notNull(),
    geradoPor: uuid('gerado_por').notNull().references(() => usuario.id),
    geradoEm: criadoEm('gerado_em'),
  },
  (t) => [unique('contrato_evento_versao').on(t.eventoId, t.versao), index('contrato_cliente').on(t.clienteId)],
);

/** Parcelas do cachê de um show vendido a prazo. A soma é o cachê. */
export const eventoParcela = pgTable(
  'evento_parcela',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventoId: uuid('evento_id').notNull().references(() => evento.id),
    numero: integer('numero').notNull(),
    total: integer('total').notNull(),
    vencimento: date('vencimento', { mode: 'string' }).notNull(),
    valorCentavos: centavos('valor_centavos').notNull(),
    /** Recebida antes do início do controle: o cachê e a comissão dela ficam pagos, fora do caixa. */
    recebidaAntesDoControle: boolean('recebida_antes_do_controle').notNull().default(false),
    /** Parcelas substituídas ficam guardadas como inativas (nada é apagado). */
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    uniqueIndex('evento_parcela_numero').on(t.eventoId, t.numero).where(sql`${t.ativo}`),
    check('evento_parcela_valor', sql`${t.valorCentavos} > 0`),
    check('evento_parcela_ordem', sql`${t.numero} between 1 and ${t.total} and ${t.total} between 2 and 24`),
  ],
);

// ---------------------------------------------------------------------------
// Vendas e comissões do vendedor
// ---------------------------------------------------------------------------

/** Percentual: pontos-base sobre o valor vendido (10% = 1000). Fixo: centavos por show. */
export const formaComissaoEnum = pgEnum('forma_comissao', ['percentual', 'fixo']);
export const tipoMetaVendedorEnum = pgEnum('tipo_meta_vendedor', ['valor_vendido', 'comissao', 'shows']);
export const periodoMetaEnum = pgEnum('periodo_meta', ['mensal', 'anual']);
/** Sobre o que a comissão do vendedor incide: cachê artístico (total − ajuda de custo, o padrão) ou valor total. */
export const baseComissaoVendedorEnum = pgEnum('base_comissao_vendedor', ['artistico', 'total']);

/** Comissão padrão de cada vendedor e o que ele pode ver. Quem define é o dono, em Usuários. */
export const comissaoVendedor = pgTable(
  'comissao_vendedor',
  {
    usuarioId: uuid('usuario_id').primaryKey().references(() => usuario.id),
    forma: formaComissaoEnum('forma').notNull().default('percentual'),
    valor: bigint('valor', { mode: 'number' }).notNull().default(0),
    /** Status de pagamento das parcelas dos shows dele. Desligado por padrão. */
    verPagamentos: boolean('ver_pagamentos').notNull().default(false),
    atualizadoPor: uuid('atualizado_por').notNull().references(() => usuario.id),
    atualizadoEm: criadoEm('atualizado_em'),
  },
  (t) => [check('comissao_vendedor_valor', sql`${t.valor} >= 0 and (${t.forma} = 'fixo' or ${t.valor} <= 10000)`)],
);

/**
 * Ajuste da comissão em uma venda (show) específica. Sem linha aqui, vale o padrão do vendedor.
 * Forma e valor nulos: a venda só mudou a base e segue a regra padrão atual do vendedor.
 */
export const comissaoVenda = pgTable(
  'comissao_venda',
  {
    eventoId: uuid('evento_id').primaryKey().references(() => evento.id),
    forma: formaComissaoEnum('forma'),
    valor: bigint('valor', { mode: 'number' }),
    /** Base da comissão nesta venda. Sem linha aqui, vale o cachê artístico. */
    base: baseComissaoVendedorEnum('base').notNull().default('artistico'),
    definidoPor: uuid('definido_por').notNull().references(() => usuario.id),
    definidoEm: criadoEm('definido_em'),
  },
  (t) => [
    check('comissao_venda_valor', sql`${t.valor} is null or (${t.valor} >= 0 and (${t.forma} = 'fixo' or ${t.valor} <= 10000))`),
    check('comissao_venda_regra_inteira', sql`(${t.forma} is null) = (${t.valor} is null)`),
  ],
);

/** Meta de um vendedor para um mês ou um ano. O dono cria; o vendedor vê só as dele. */
export const metaVendedor = pgTable(
  'meta_vendedor',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    vendedorId: uuid('vendedor_id').notNull().references(() => usuario.id),
    tipo: tipoMetaVendedorEnum('tipo').notNull(),
    /** Centavos (valor vendido, comissão) ou quantidade de shows. */
    alvo: bigint('alvo', { mode: 'number' }).notNull(),
    periodo: periodoMetaEnum('periodo').notNull(),
    /** Primeiro dia do mês (mensal) ou do ano (anual). */
    referencia: date('referencia', { mode: 'string' }).notNull(),
    concluidaEm: timestamp('concluida_em', { withTimezone: true }),
    comemoradaEm: timestamp('comemorada_em', { withTimezone: true }),
    ativo: boolean('ativo').notNull().default(true),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    index('meta_vendedor_vendedor').on(t.vendedorId),
    check('meta_vendedor_alvo', sql`${t.alvo} > 0`),
    check(
      'meta_vendedor_referencia',
      sql`extract(day from ${t.referencia}) = 1 and (${t.periodo} = 'mensal' or extract(month from ${t.referencia}) = 1)`,
    ),
  ],
);

/** Simulação de consórcio salva com um nome. Só cálculo: não cria lançamento nem dívida. */
export const simulacaoConsorcio = pgTable('simulacao_consorcio', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  /** Os dados informados (carta, prazo, taxas, reajuste, lance, financiamento e rendimento). */
  parametros: jsonb('parametros').notNull(),
  ativo: boolean('ativo').notNull().default(true),
  criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
  criadoEm: criadoEm(),
});

/** Pós-venda: retorno do contratante depois do show. Um por show. */
export const posVenda = pgTable(
  'pos_venda',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventoId: uuid('evento_id').notNull().unique().references(() => evento.id),
    clienteId: uuid('cliente_id').references(() => cliente.id),
    /** De 1 a 5, opcional. */
    nota: integer('nota'),
    feedback: text('feedback').notNull(),
    proximaDataSugerida: date('proxima_data_sugerida', { mode: 'string' }),
    registradoPor: uuid('registrado_por').notNull().references(() => usuario.id),
    registradoEm: criadoEm('registrado_em'),
  },
  (t) => [
    check('pos_venda_nota', sql`${t.nota} is null or ${t.nota} between 1 and 5`),
    check('pos_venda_feedback', sql`length(trim(${t.feedback})) > 0`),
  ],
);

// ---------------------------------------------------------------------------
// Assistente com IA (Fase 8)
// ---------------------------------------------------------------------------

/** Registro imutável de cada pergunta feita ao assistente com IA. */
export const assistenteRegistro = pgTable('assistente_registro', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
  pergunta: text('pergunta').notNull(),
  modulo: text('modulo').notNull(),
  filtrosEntendidos: text('filtros_entendidos').notNull(),
  oQueFicouDeFora: text('o_que_ficou_de_fora'),
  tokensUsados: integer('tokens_usados').notNull().default(0),
  /** Critérios validados (ids já resolvidos), guardados até a pessoa confirmar a busca. */
  criterios: jsonb('criterios'),
  /** entendida | sem_acesso | nao_entendi | limite. Só "entendida" conta no limite. */
  situacao: text('situacao').notNull().default('entendida'),
  criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
});

/** Controle de limite mensal de consultas da IA para a empresa toda. */
export const limiteMensalAssistente = pgTable('limite_mensal_assistente', {
  /** Mês no formato AAAA-MM-01 */
  mes: text('mes').primaryKey(),
  consultasRealizadas: integer('consultas_realizadas').notNull().default(0),
  limiteMaximo: integer('limite_maximo').notNull().default(300),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Bloco C (Extras)
// ---------------------------------------------------------------------------

/** "Sempre usar esta categoria": se a descrição contém o texto (sem maiúsculas e acentos), sugere a categoria. */
export const regraCategoria = pgTable(
  'regra_categoria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    escopo: escopoFinanceiroEnum('escopo').notNull(),
    texto: text('texto').notNull(),
    categoriaId: uuid('categoria_id').notNull().references(() => categoria.id),
    subcategoriaId: uuid('subcategoria_id').references(() => subcategoria.id),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('regra_categoria_escopo_texto').on(t.escopo, sql`lower(${t.texto})`).where(sql`${t.apagadoEm} is null`),
    check('regra_categoria_texto', sql`length(trim(${t.texto})) > 0`),
  ],
);

/** Relatório salvo com parâmetros; pode ir por e-mail no dia 1 de cada mês. */
export const modeloRelatorio = pgTable('modelo_relatorio', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  /** Id do relatório no gerador. */
  relatorio: text('relatorio').notNull(),
  parametros: jsonb('parametros').notNull(),
  enviarEmail: boolean('enviar_email').notNull().default(false),
  emails: text('emails').array().notNull().default(sql`'{}'::text[]`),
  ultimoEnvio: date('ultimo_envio', { mode: 'string' }),
  criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
  criadoEm: criadoEm(),
  apagadoEm: timestamp('apagado_em', { withTimezone: true }),
});

/** Acerto pós-show: extras, descontos e reembolso do contratante, ligados aos lançamentos gerados. */
export const acertoShow = pgTable(
  'acerto_show',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventoId: uuid('evento_id').notNull().unique().references(() => evento.id),
    extrasCentavos: centavos('extras_centavos').notNull().default(0),
    descontosCentavos: centavos('descontos_centavos').notNull().default(0),
    reembolsoCentavos: centavos('reembolso_centavos').notNull().default(0),
    observacao: text('observacao'),
    extrasLancamentoId: uuid('extras_lancamento_id').references(() => lancamento.id),
    descontosLancamentoId: uuid('descontos_lancamento_id').references(() => lancamento.id),
    reembolsoLancamentoId: uuid('reembolso_lancamento_id').references(() => lancamento.id),
    registradoPor: uuid('registrado_por').notNull().references(() => usuario.id),
    registradoEm: criadoEm('registrado_em'),
    atualizadoPor: uuid('atualizado_por').references(() => usuario.id),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }),
  },
  (t) => [
    check('acerto_show_valores', sql`${t.extrasCentavos} >= 0 and ${t.descontosCentavos} >= 0 and ${t.reembolsoCentavos} >= 0`),
  ],
);

/** Link público do roteiro do dia de um show (sem login). */
export const roteiroLink = pgTable(
  'roteiro_link',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventoId: uuid('evento_id').notNull().references(() => evento.id),
    token: varchar('token', { length: 64 }).notNull().unique(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    revogadoEm: timestamp('revogado_em', { withTimezone: true }),
    geradoPor: uuid('gerado_por').notNull().references(() => usuario.id),
    geradoEm: criadoEm('gerado_em'),
  },
  (t) => [index('roteiro_link_evento').on(t.eventoId)],
);

/** Link pessoal da agenda (assinatura de calendário .ics). */
export const agendaLink = pgTable(
  'agenda_link',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id),
    token: varchar('token', { length: 64 }).notNull().unique(),
    criadoEm: criadoEm(),
    revogadoEm: timestamp('revogado_em', { withTimezone: true }),
  },
  (t) => [index('agenda_link_usuario').on(t.usuarioId)],
);

/** Modelo de mensagem pronta para WhatsApp. */
export const modeloMensagem = pgTable('modelo_mensagem', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  texto: text('texto').notNull(),
  ordem: integer('ordem').notNull().default(0),
  criadoPor: uuid('criado_por').references(() => usuario.id),
  criadoEm: criadoEm(),
  apagadoEm: timestamp('apagado_em', { withTimezone: true }),
});

/** Registro de cada mensagem aberta no WhatsApp (linha do tempo do cliente). Só aceita inserção. */
export const mensagemEnviada = pgTable(
  'mensagem_enviada',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clienteId: uuid('cliente_id').notNull().references(() => cliente.id),
    negociacaoId: uuid('negociacao_id').references(() => negociacao.id),
    eventoId: uuid('evento_id').references(() => evento.id),
    modeloId: uuid('modelo_id').references(() => modeloMensagem.id),
    texto: text('texto').notNull(),
    telefone: varchar('telefone', { length: 13 }).notNull(),
    enviadoPor: uuid('enviado_por').notNull().references(() => usuario.id),
    enviadoEm: criadoEm('enviado_em'),
  },
  (t) => [index('mensagem_enviada_cliente').on(t.clienteId)],
);

/** Recibo do cachê emitido para o contratante: numeração sequencial, histórico e cancelamento com motivo. */
export const reciboDoShow = pgTable(
    'recibo_do_show',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        eventoId: uuid('evento_id').notNull().references(() => evento.id),
        numeroSequencial: integer('numero_sequencial').notNull(),
        valorCentavos: bigint('valor_centavos', { mode: 'number' }).notNull(),
        recebidoEm: date('recebido_em', { mode: 'string' }).notNull(),
        dataEmissao: timestamp('data_emissao', { withTimezone: true }).defaultNow().notNull(),
        canceladoEm: timestamp('cancelado_em', { withTimezone: true }),
        motivoCancelamento: text('motivo_cancelamento'),
        geradoPor: uuid('gerado_por').notNull().references(() => usuario.id),
        criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
    },
    (t) => [
        check('recibo_do_show_valor_centavos', sql`${t.valorCentavos} > 0`),
        check('recibo_do_show_numero_sequencial', sql`${t.numeroSequencial} > 0`),
        index('recibo_do_show_evento').on(t.eventoId),
        unique('recibo_do_show_evento_sequencial').on(t.eventoId, t.numeroSequencial),
    ]
);
/**
 * Link público de datas livres: de 1 a 12 meses (AAAA-MM).
 */
export const linkDatasLivres = pgTable(
  'link_datas_livres',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    token: varchar('token', { length: 64 }).notNull().unique(),
    meses: text('meses').array().notNull(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    desativadoEm: timestamp('desativado_em', { withTimezone: true }),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [check('link_datas_livres_meses', sql`cardinality(${t.meses}) between 1 and 12`)],
);

/**
 * Rate limit dos crons: cada rota (/api/avisos/enviar, /api/bancos/sincronizar,
 * /api/lixeira/limpar) grava um registro (segredo + minuto) e recusa se já houver
 * um para o minuto atual. Assim o limite funciona mesmo em serverless com várias
 * instâncias.
 */
/**
 * Recibo de pagamento do funcionário arquivado: o PDF gerado (salário + reembolso − vale) fica
 * guardado com os valores do momento, para consulta depois. Só aceita inserção (histórico).
 */
export const reciboPagamento = pgTable(
  'recibo_pagamento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pessoaId: uuid('pessoa_id').notNull().references(() => pessoa.id),
    dataPagamento: date('data_pagamento', { mode: 'string' }).notNull(),
    salarioCentavos: centavos('salario_centavos').notNull(),
    reembolsoCentavos: centavos('reembolso_centavos').notNull(),
    valeCentavos: centavos('vale_centavos').notNull(),
    totalCentavos: centavos('total_centavos').notNull(),
    caminho: text('caminho').notNull().unique(),
    nomeArquivo: text('nome_arquivo').notNull(),
    geradoPor: uuid('gerado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
    apagadoEm: timestamp('apagado_em', { withTimezone: true }),
    apagadoPor: uuid('apagado_por').references(() => usuario.id),
  },
  (t) => [
    index('recibo_pagamento_pessoa').on(t.pessoaId),
    check('recibo_pagamento_valores', sql`${t.salarioCentavos} >= 0 and ${t.reembolsoCentavos} >= 0 and ${t.valeCentavos} >= 0`),
  ],
);

export const execucaoCron = pgTable(
  'execucao_cron',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    segredo: text('segredo').notNull(),
    minuto: timestamp('minuto', { withTimezone: true }).notNull(),
    executadoEm: timestamp('executado_em', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique('execucao_cron_segredo_minuto').on(t.segredo, t.minuto)],
);

// ---------------------------------------------------------------------------
// Saúde financeira e score de crédito (PF/PJ do próprio titular)
// ---------------------------------------------------------------------------

/** De onde veio a pontuação: digitada pela pessoa ou trazida por integração oficial. */
export const fonteScoreEnum = pgEnum('fonte_score', ['manual', 'integracao_oficial', 'documento']);

/**
 * Uma consulta de score do próprio titular (Serasa Score PF do CPF ou PJ do CNPJ).
 * Histórico imutável: consulta registrada nunca é alterada. Privado do titular
 * (ver saude-score.ts: só quem é o titular, ou o dono, lê).
 */
export const scoreCredito = pgTable(
  'score_credito',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** PF = CPF do titular; PJ = CNPJ. Os dois escopos são analisados separadamente. */
    escopo: escopoFinanceiroEnum('escopo').notNull(),
    /** Dono deste score. Só ele (e o administrador) enxerga. */
    titularId: uuid('titular_id').notNull().references(() => usuario.id),
    /** CPF (PF) ou CNPJ (PJ) consultado, só dígitos. Nunca de terceiros. */
    documento: varchar('documento', { length: 14 }).notNull(),
    /** Pontuação oficial, quando a Serasa informa o intervalo (ex.: 0 a 1000). */
    pontuacao: integer('pontuacao').notNull(),
    /** Menor e maior valor possíveis, quando a fonte informa. */
    escalaMinima: integer('escala_minima'),
    escalaMaxima: integer('escala_maxima'),
    /** O que a Serasa informou oficialmente na consulta (texto livre, resumido). */
    informacoesOficiais: text('informacoes_oficiais'),
    /** Data da consulta (a do score, não a do cadastro). */
    dataConsulta: date('data_consulta', { mode: 'string' }).notNull(),
    fonte: fonteScoreEnum('fonte').notNull().default('manual'),
    /** Nome do canal/serviço de onde o número veio (ex.: "App Serasa Experian"). */
    fonteDetalhe: text('fonte_detalhe'),
    observacoes: text('observacoes'),
    /** Evidência autorizada (documento oficial): mesmo endereço do anexo da produção. */
    documentoCaminho: text('documento_caminho'),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('score_credito_pontuacao', sql`${t.pontuacao} >= 0`),
    check('score_credito_escala', sql`${t.escalaMinima} is null or ${t.escalaMaxima} is null or ${t.escalaMinima} < ${t.escalaMaxima}`),
    check('score_credito_documento', sql`${t.documento} ~ '^[0-9]{11}$' or ${t.documento} ~ '^[0-9]{14}$'`),
    index('score_credito_titular').on(t.titularId, t.escopo, t.dataConsulta),
    /** No mesmo dia, uma consulta por titular e escopo: reapresentar atualiza em vez de duplicar. */
    uniqueIndex('score_credito_dia').on(t.titularId, t.escopo, t.documento, t.dataConsulta),
  ],
);

/**
 * Retrato mensal dos indicadores de saúde financeira (saldo, gasto médio, fôlego),
 * gravado para o gráfico de evolução. Um por escopo e mês: regravar o mês atualiza.
 */
export const saudeFinanceiraHistorico = pgTable(
  'saude_financeira_historico',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    escopo: escopoFinanceiroEnum('escopo').notNull(),
    /** AAAA-MM-01 do mês retratado. */
    competencia: date('competencia', { mode: 'string' }).notNull(),
    saldoCentavos: centavos('saldo_centavos').notNull(),
    gastoMedioCentavos: centavos('gasto_medio_centavos').notNull(),
    /** Fôlego em meses × 10 (inteiro: 3,5 meses = 35). Null quando não há gasto médio. */
    folegoDecimos: integer('folego_decimos'),
    nivel: text('nivel').notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('saude_historico_nivel', sql`${t.nivel} in ('critico', 'atencao', 'bom')`),
    check('saude_historico_folego', sql`${t.folegoDecimos} is null or ${t.folegoDecimos} >= 0`),
    unique('saude_historico_mes').on(t.escopo, t.competencia),
  ],
);

/**
 * Plano de melhoria financeira (30/60/90 dias) sugerido pelo consultor de IA.
 * Cada ação é aceita, editada ou descartada pela pessoa; nada financeiro é executado.
 */
export const planoMelhoria = pgTable(
  'plano_melhoria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    escopo: escopoFinanceiroEnum('escopo').notNull(),
    titularId: uuid('titular_id').notNull().references(() => usuario.id),
    titulo: text('titulo').notNull(),
    /** 30, 60 ou 90. */
    dias: integer('dias').notNull(),
    inicio: date('inicio', { mode: 'string' }).notNull(),
    /** aceito = acompanhando; descartado = some da lista (nada é apagado). */
    situacao: text('situacao').notNull().default('aceito'),
    criadoPor: uuid('criado_por').notNull().references(() => usuario.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('plano_melhoria_dias', sql`${t.dias} in (30, 60, 90)`),
    check('plano_melhoria_situacao', sql`${t.situacao} in ('aceito', 'descartado', 'concluido')`),
    index('plano_melhoria_titular').on(t.titularId, t.escopo),
  ],
);

/** Item de um plano: problema, evidência, impacto, ação, prioridade, prazo e como acompanhar. */
export const planoMelhoriaAcao = pgTable(
  'plano_melhoria_acao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    planoId: uuid('plano_id').notNull().references(() => planoMelhoria.id),
    ordem: integer('ordem').notNull().default(0),
    problema: text('problema').notNull(),
    evidencia: text('evidencia').notNull(),
    impacto: text('impacto').notNull(),
    acao: text('acao').notNull(),
    prioridade: text('prioridade').notNull().default('media'),
    prazoSugerido: date('prazo_sugerido', { mode: 'string' }),
    acompanhamento: text('acompanhamento').notNull(),
    /** aceita (mostra), descartada (some) ou feita (riscada). */
    situacao: text('situacao').notNull().default('pendente'),
    feitoEm: timestamp('feito_em', { withTimezone: true }),
    criadoEm: criadoEm(),
  },
  (t) => [
    check('plano_acao_prioridade', sql`${t.prioridade} in ('alta', 'media', 'baixa')`),
    check('plano_acao_situacao', sql`${t.situacao} in ('pendente', 'feita', 'descartada')`),
    index('plano_acao_plano').on(t.planoId),
  ],
);
