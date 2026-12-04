import { and, desc, eq, gte, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { dispositivo, usuario } from '@djboss/db/schema';
import { exigirAdministrador, executarComo, type Acesso, type Modulo } from './acesso';

export type AreaAtividade = Modulo | 'acessos';
export type AcaoAtividade = 'entrou' | 'criou' | 'editou' | 'apagou' | 'restaurou' | 'exportou';

export interface ItemAtividade {
  quando: Date;
  quem: string;
  acao: AcaoAtividade;
  oQue: string;
}

export interface FiltroAtividade {
  usuarioId?: string;
  area?: AreaAtividade;
  /** AAAA-MM-DD, inclusive. */
  de: string;
  /** AAAA-MM-DD, inclusive. */
  ate: string;
  /** Começa em 0. */
  pagina: number;
}

export const TAMANHO_PAGINA_ATIVIDADE = 50;

/** Tabela → área e nome em português. Fica fixo: tabela fora do mapa aparece só sem filtro de área. */
const TABELAS: Record<string, { area: AreaAtividade; nome: string }> = {
  // Financeiro
  lancamento: { area: 'financeiro', nome: 'Lançamento' },
  lancamento_divisao: { area: 'financeiro', nome: 'Divisão de lançamento' },
  lancamento_etiqueta: { area: 'financeiro', nome: 'Etiqueta de lançamento' },
  etiqueta: { area: 'financeiro', nome: 'Etiqueta' },
  fatura: { area: 'financeiro', nome: 'Fatura' },
  cartao: { area: 'financeiro', nome: 'Cartão' },
  conta: { area: 'financeiro', nome: 'Conta' },
  caixa: { area: 'financeiro', nome: 'Caixa' },
  categoria: { area: 'financeiro', nome: 'Categoria' },
  subcategoria: { area: 'financeiro', nome: 'Subcategoria' },
  despesa_modelo: { area: 'financeiro', nome: 'Despesa recorrente' },
  orcamento: { area: 'financeiro', nome: 'Orçamento' },
  repasse: { area: 'financeiro', nome: 'Repasse' },
  transacao_bancaria: { area: 'financeiro', nome: 'Transação bancária' },
  conexao_bancaria: { area: 'financeiro', nome: 'Conexão bancária' },
  // CRM
  cliente: { area: 'crm', nome: 'Cliente' },
  cliente_contato: { area: 'crm', nome: 'Contato do cliente' },
  cliente_etiqueta: { area: 'crm', nome: 'Etiqueta de cliente' },
  negociacao: { area: 'crm', nome: 'Negociação' },
  negociacao_historico: { area: 'crm', nome: 'Histórico de negociação' },
  hold: { area: 'crm', nome: 'Reserva de data' },
  envio_publico: { area: 'crm', nome: 'Envio ao cliente' },
  filtro_salvo: { area: 'crm', nome: 'Filtro salvo' },
  contrato: { area: 'crm', nome: 'Contrato' },
  modelo_contrato: { area: 'crm', nome: 'Modelo de contrato' },
  comissao_vendedor: { area: 'crm', nome: 'Comissão do vendedor' },
  comissao_venda: { area: 'crm', nome: 'Comissão de venda' },
  meta_vendedor: { area: 'crm', nome: 'Meta do vendedor' },
  meta: { area: 'crm', nome: 'Meta' },
  pos_venda: { area: 'crm', nome: 'Pós-venda' },
  transferencia_carteira: { area: 'crm', nome: 'Transferência de carteira' },
  // Eventos
  evento: { area: 'eventos', nome: 'Show' },
  evento_parcela: { area: 'eventos', nome: 'Parcela do show' },
  evento_equipe: { area: 'eventos', nome: 'Equipe do show' },
  deslocamento: { area: 'eventos', nome: 'Deslocamento' },
  importacao_system_one: { area: 'eventos', nome: 'Importação de shows' },
  cidade_local: { area: 'eventos', nome: 'Cidade' },
  rota_salva: { area: 'eventos', nome: 'Rota salva' },
  modelo_outros: { area: 'eventos', nome: 'Modelo de custos' },
  simulacao: { area: 'eventos', nome: 'Simulação' },
  simulacao_consorcio: { area: 'eventos', nome: 'Simulação de consórcio' },
  // Produção
  ficha: { area: 'producao', nome: 'Ficha' },
  ficha_secao: { area: 'producao', nome: 'Seção da ficha' },
  ficha_campo: { area: 'producao', nome: 'Campo da ficha' },
  ficha_contato: { area: 'producao', nome: 'Contato da ficha' },
  ficha_checklist: { area: 'producao', nome: 'Checklist da ficha' },
  ficha_anexo: { area: 'producao', nome: 'Anexo da ficha' },
  ficha_documento: { area: 'producao', nome: 'Documento da ficha' },
  pessoa: { area: 'producao', nome: 'Pessoa' },
  grupo_pessoa: { area: 'producao', nome: 'Grupo de pessoas' },
  funcao: { area: 'producao', nome: 'Função' },
  // Acessos
  usuario: { area: 'acessos', nome: 'Usuário' },
  permissao_modulo: { area: 'acessos', nome: 'Permissão' },
  delegacao: { area: 'acessos', nome: 'Delegação' },
  perfil_acesso: { area: 'acessos', nome: 'Perfil de acesso' },
  dispositivo: { area: 'acessos', nome: 'Aparelho' },
  configuracao: { area: 'acessos', nome: 'Configuração' },
  inscricao_push: { area: 'acessos', nome: 'Aviso no celular' },
};

function tabelasDaArea(area: AreaAtividade): string[] {
  return Object.entries(TABELAS).filter(([, v]) => v.area === area).map(([t]) => t);
}

function acaoDoRegistro(acao: string, antes: Record<string, unknown> | null, depois: Record<string, unknown> | null): AcaoAtividade {
  if (acao === 'INSERT') return 'criou';
  if (acao === 'DELETE') return 'apagou';
  const antesApagado = antes?.apagado_em ?? null;
  const depoisApagado = depois?.apagado_em ?? null;
  if (antesApagado === null && depoisApagado !== null) return 'apagou';
  if (antesApagado !== null && depoisApagado === null) return 'restaurou';
  return 'editou';
}

/**
 * Quem fez o quê e quando (só administrador). Vem da auditoria, sem valores dos campos.
 * "Entrou" vem do último acesso de cada aparelho (o acesso do aparelho não passa pela auditoria).
 * "Exportou" não aparece: as exportações não são gravadas na auditoria.
 */
export async function listarAtividade(
  db: Db,
  a: Acesso,
  f: FiltroAtividade,
): Promise<{ itens: ItemAtividade[]; temMais: boolean }> {
  exigirAdministrador(a);
  const tam = TAMANHO_PAGINA_ATIVIDADE;
  const pagina = Math.max(0, Math.floor(f.pagina));
  const fim = (pagina + 1) * tam + 1;
  const inicio = sql`(${f.de}::date)::timestamp at time zone 'America/Sao_Paulo'`;
  const limite = sql`((${f.ate}::date + 1))::timestamp at time zone 'America/Sao_Paulo'`;

  const condicoes = [
    sql`a.ocorrido_em >= ${inicio}`,
    sql`a.ocorrido_em < ${limite}`,
    sql`a.tabela <> 'dispositivo'`,
  ];
  if (f.usuarioId) condicoes.push(sql`a.usuario_id = ${f.usuarioId}`);
  if (f.area) {
    const tabelas = tabelasDaArea(f.area).filter((t) => t !== 'dispositivo');
    if (tabelas.length === 0) condicoes.push(sql`false`);
    else condicoes.push(sql`a.tabela in (${sql.join(tabelas.map((t) => sql`${t}`), sql`, `)})`);
  }

  const resultado = await db.execute(sql`
    select a.ocorrido_em as quando, coalesce(u.nome, 'Sistema') as quem, a.tabela, a.acao, a.antes, a.depois
      from auditoria a
      left join usuario u on u.id = a.usuario_id
     where ${sql.join(condicoes, sql` and `)}
     order by a.ocorrido_em desc, a.id desc
     limit ${fim}`);
  const linhas = (resultado as unknown as { rows?: Record<string, unknown>[] }).rows ?? (resultado as unknown as Record<string, unknown>[]);

  const itens: ItemAtividade[] = linhas.map((l) => ({
    quando: new Date(l.quando as string | Date),
    quem: String(l.quem),
    acao: acaoDoRegistro(String(l.acao), (l.antes as Record<string, unknown> | null) ?? null, (l.depois as Record<string, unknown> | null) ?? null),
    oQue: TABELAS[String(l.tabela)]?.nome ?? 'Outro registro',
  }));

  if (!f.area || f.area === 'acessos') {
    const cond = [gte(dispositivo.ultimoAcesso, sql`${inicio}`), lt(dispositivo.ultimoAcesso, sql`${limite}`)];
    if (f.usuarioId) cond.push(eq(dispositivo.usuarioId, f.usuarioId));
    const entradas = await db
      .select({ quando: dispositivo.ultimoAcesso, quem: usuario.nome })
      .from(dispositivo)
      .innerJoin(usuario, eq(usuario.id, dispositivo.usuarioId))
      .where(and(...cond))
      .orderBy(desc(dispositivo.ultimoAcesso))
      .limit(fim);
    for (const e of entradas) itens.push({ quando: e.quando, quem: e.quem, acao: 'entrou', oQue: 'Aparelho' });
  }

  itens.sort((x, y) => y.quando.getTime() - x.quando.getTime());
  const fatia = itens.slice(pagina * tam, pagina * tam + tam + 1);
  return { itens: fatia.slice(0, tam), temMais: fatia.length > tam };
}

export interface AparelhoDaPessoa {
  id: string;
  descricao: string;
  primeiroAcesso: Date;
  ultimoAcesso: Date;
  revogadoEm: Date | null;
}

/** Aparelhos de uma pessoa, do uso mais recente ao mais antigo (só administrador). */
export async function listarAparelhos(db: Db, a: Acesso, usuarioId: string): Promise<AparelhoDaPessoa[]> {
  exigirAdministrador(a);
  const linhas = await db
    .select()
    .from(dispositivo)
    .where(eq(dispositivo.usuarioId, usuarioId))
    .orderBy(desc(dispositivo.ultimoAcesso));
  return linhas.map((d) => ({
    id: d.id,
    descricao: d.descricao ?? 'Aparelho sem nome',
    primeiroAcesso: d.primeiroAcesso,
    ultimoAcesso: d.ultimoAcesso,
    revogadoEm: d.revogadoEm,
  }));
}

/** Desconecta o aparelho: a sessão dele encerra na próxima requisição e o identificador não volta. */
export async function desconectarAparelho(db: Db, a: Acesso, dispositivoId: string): Promise<void> {
  exigirAdministrador(a);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .update(dispositivo)
      .set({ revogadoEm: sql`now()` })
      .where(and(eq(dispositivo.id, dispositivoId), sql`${dispositivo.revogadoEm} is null`));
  });
}

/** Verdadeiro quando o administrador desconectou esse aparelho. */
export async function aparelhoRevogado(db: Db, usuarioId: string, identificador: string): Promise<boolean> {
  if (!identificador) return false;
  const [d] = await db
    .select({ id: dispositivo.id })
    .from(dispositivo)
    .where(and(eq(dispositivo.usuarioId, usuarioId), eq(dispositivo.identificador, identificador), isNotNull(dispositivo.revogadoEm)));
  return Boolean(d);
}

/** Decide o que fazer com a sessão: sem identificador do aparelho não dá para revogar, então pede novo login. */
export function decidirAparelho(identificador: string | undefined, revogado: boolean): 'ok' | 'revogado' | 'desconhecido' {
  if (!identificador) return 'desconhecido';
  return revogado ? 'revogado' : 'ok';
}
