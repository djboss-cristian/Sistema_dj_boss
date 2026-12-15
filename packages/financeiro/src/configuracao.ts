import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { caixa, categoria, configuracao, despesaModelo, grupoPessoa, subcategoria } from '@djboss/db/schema';
import { executarComo, exigir, exigirAdministrador, type Acesso } from '@djboss/core';
import { atualizarValorRecorrente, criarDespesaRecorrente } from './recorrentes';
import { hojeEmSaoPaulo, mesDe } from './regras';
import { validar } from './validar';

/** Dia de vencimento usado enquanto o dono não informa o real. */
export const DIA_PADRAO = 10;

/** Seções da tela de Configuração, na ordem em que aparecem. */
export const SECOES_CONFIGURACAO = [
  { chave: 'empresa', titulo: 'Empresa e impostos' },
  { chave: 'pessoal', titulo: 'Pessoal' },
  { chave: 'financeiro', titulo: 'Financeiro' },
  { chave: 'documentos', titulo: 'Documentos e modelos' },
  { chave: 'producao', titulo: 'Produção' },
  { chave: 'crm', titulo: 'CRM e vendas' },
  { chave: 'acessos', titulo: 'Pessoas e acessos' },
  { chave: 'notificacoes', titulo: 'Notificações' },
  { chave: 'assistente', titulo: 'Assistente' },
  { chave: 'lixeira', titulo: 'Lixeira' },
] as const;
export type SecaoConfiguracao = (typeof SECOES_CONFIGURACAO)[number]['chave'];

type ItemBase = { chave: string; secao: SecaoConfiguracao; rotulo: string; ajuda?: string };
export interface ColunaLista {
  chave: string;
  rotulo: string;
  opcoes?: { valor: string; texto: string }[];
  dica?: string;
}
export type LinhaLista = Record<string, string>;
export type DefinicaoItem =
  | (ItemBase & { tipo: 'escolha'; opcoes: { valor: string; texto: string }[]; aPreencher?: string[] })
  | (ItemBase & { tipo: 'texto'; padrao?: string })
  /** Texto longo: começa vazio, "a preencher", até o dono salvar o texto real. */
  | (ItemBase & { tipo: 'texto_longo' })
  /** Lista de linhas (room list, flight list): começa vazia, "a preencher", até o dono salvar. */
  | (ItemBase & { tipo: 'lista'; colunas: ColunaLista[]; padrao?: LinhaLista[] })
  | (ItemBase & { tipo: 'valor_mensal'; descricao: string; categoria: string; subcategoria?: string; referencia?: string })
  | (ItemBase & { tipo: 'marcador'; padrao: { boaBp: number; ressalvaBp: number } })
  | (ItemBase & { tipo: 'percentual' })
  /** Percentual guardado em pontos-base (2000 = 20%), com padrão. Na tela vai em %. */
  | (ItemBase & { tipo: 'bp'; padrao: number; minBp?: number; maxBp?: number })
  /** Chances por etapa do funil (% guardada em pontos-base). Na tela vai em %. */
  | (ItemBase & { tipo: 'chances'; padrao: { lead: number; qualificado: number; proposta: number; negociacao: number } })
  /** Texto que pode ficar vazio. `formato` confere CNPJ ou data (AAAA-MM-DD). `vazioValido`: vazio já conta como preenchido. */
  | (ItemBase & { tipo: 'texto_opcional'; formato?: 'cnpj' | 'data'; vazioValido?: boolean; dica?: string; contato?: boolean })
  /** Número inteiro com padrão (prazos em dias, raio em km). */
  | (ItemBase & { tipo: 'numero'; padrao: number; min: number; max: number; unidade: string })
  /** Valor em reais guardado em centavos (inteiro positivo). Opcional: sem valor, fica "a preencher". */
  | (ItemBase & { tipo: 'dinheiro_opcional'; dica?: string });

/**
 * Tipos de quarto da room list e as vagas de cada um. No tipo "outro" as vagas são
 * informadas em cada quarto (número inteiro, a partir de 1) e o nome vem do próprio quarto.
 */
export const TIPOS_DE_QUARTO: { valor: string; texto: string; vagas: number | null }[] = [
  { valor: 'single', texto: 'Single', vagas: 1 },
  { valor: 'duplo', texto: 'Duplo', vagas: 2 },
  { valor: 'triplo', texto: 'Triplo', vagas: 3 },
  { valor: 'quadruplo', texto: 'Quádruplo', vagas: 4 },
  { valor: 'outro', texto: 'Outro', vagas: null },
];

/** Tipos com vagas fixas: os modelos e a Configuração só usam estes. */
export const TIPOS_DE_QUARTO_FIXOS = TIPOS_DE_QUARTO.filter((t) => t.vagas !== null);

/** Faixa do tempo sem uso, em minutos (a menor opção que a pessoa pode escolher é 15; o teto é 8 horas). */
const LIMITE_SESSAO_MIN = 15;
const LIMITE_SESSAO_MAX = 480;

/** Itens da tela de Configuração (financeiro.md). */
export const ITENS_CONFIGURACAO: DefinicaoItem[] = [
  {
    chave: 'regime_tributario', secao: 'empresa',
    rotulo: 'Regime tributário',
    tipo: 'escolha',
    opcoes: [
      { valor: 'mei', texto: 'MEI' },
      { valor: 'simples_nacional', texto: 'Simples Nacional' },
      { valor: 'lucro_presumido', texto: 'Lucro Presumido' },
      { valor: 'nao_definido', texto: 'Ainda não definido' },
    ],
    aPreencher: ['nao_definido'],
    ajuda: 'O teto anual do MEI deve ser verificado com o contador. O regime não muda nenhum cálculo.',
  },
  {
    chave: 'aliquota_imposto', secao: 'empresa',
    rotulo: 'Alíquota de imposto sobre o cachê (%)',
    tipo: 'percentual',
    ajuda: 'Usada só na margem de cada show, como estimativa. Em branco, a margem não desconta imposto. Defina com o contador.',
  },
  {
    chave: 'cnpj',
    secao: 'empresa',
    rotulo: 'CNPJ',
    tipo: 'texto_opcional',
    formato: 'cnpj',
    dica: '00.000.000/0000-00',
    ajuda: 'Só números ou com pontos e barra. A empresa usa nos documentos.',
  },
  { chave: 'endereco_empresa', secao: 'empresa', rotulo: 'Endereço da empresa', tipo: 'texto_opcional', dica: 'Rua, número, cidade e UF' },
  { chave: 'contador_nome', secao: 'empresa', rotulo: 'Contador: nome', tipo: 'texto_opcional' },
  {
    chave: 'contador_contato',
    secao: 'empresa',
    rotulo: 'Contador: contato',
    tipo: 'texto_opcional',
    dica: 'Telefone ou e-mail',
    ajuda: 'O valor pago ao contador agora é uma despesa fixa, em Financeiro.',
  },
  {
    chave: 'data_inicio_pj',
    secao: 'financeiro',
    rotulo: 'Data de início do caixa PJ',
    tipo: 'texto_opcional',
    formato: 'data',
    vazioValido: true,
    ajuda: 'Em branco: vale desde sempre. Saldos de abertura e parcelas já recebidas ficam em Configuração > Início do controle.',
  },
  {
    chave: 'data_inicio_pf',
    secao: 'financeiro',
    rotulo: 'Data de início do caixa PF',
    tipo: 'texto_opcional',
    formato: 'data',
    vazioValido: true,
    ajuda: 'Em branco: vale desde sempre. Saldos de abertura e parcelas já recebidas ficam em Configuração > Início do controle.',
  },
  {
    chave: 'cupom_modelo',
    secao: 'financeiro',
    rotulo: 'Cupom: modelo da IA que lê a foto',
    tipo: 'texto',
    padrao: 'claude-haiku-5-5',
    ajuda: 'Modelo da Anthropic que lê o cupom. Nunca troca sozinho por outro. Sem ANTHROPIC_API_KEY, a leitura fica desligada.',
  },
  {
    chave: 'cupom_limite_mensal',
    secao: 'financeiro',
    rotulo: 'Cupom: limite mensal de leituras',
    tipo: 'numero',
    padrao: 300,
    min: 1,
    max: 100000,
    unidade: 'leituras',
    ajuda: 'Limite para toda a empresa. Passando dele, o cupom vai para "Para confirmar" sem leitura, para preencher à mão.',
  },
  {
    chave: 'dre_categorias_financeiras',
    secao: 'financeiro',
    rotulo: 'DRE: categorias do resultado financeiro',
    tipo: 'lista',
    colunas: [{ chave: 'nome', rotulo: 'Categoria', dica: 'Ex.: Juros' }],
    padrao: [{ nome: 'Juros' }, { nome: 'Tarifas bancárias' }, { nome: 'IOF' }],
    ajuda: 'Categorias de despesa que o DRE para investidor mostra como resultado financeiro, junto com juros e multa.',
  },
  {
    chave: 'comissao_padrao_bp',
    secao: 'crm',
    rotulo: 'Comissão padrão da agência (%)',
    tipo: 'bp',
    padrao: 2000,
    ajuda: 'Percentual do cachê que fica com a agência quando o show não tem outro combinado.',
  },
  {
    chave: 'sessao_max_outros_min',
    secao: 'acessos',
    rotulo: 'Limite de sessão: equipe',
    tipo: 'numero',
    padrao: 120,
    min: LIMITE_SESSAO_MIN,
    max: LIMITE_SESSAO_MAX,
    unidade: 'minutos',
    ajuda: 'Maior tempo sem uso que cada pessoa da equipe pode escolher antes do bloqueio. Não pode passar do limite do administrador.',
  },
  {
    chave: 'sessao_max_admin_min',
    secao: 'acessos',
    rotulo: 'Limite de sessão: administrador',
    tipo: 'numero',
    padrao: 480,
    min: LIMITE_SESSAO_MIN,
    max: LIMITE_SESSAO_MAX,
    unidade: 'minutos',
    ajuda: 'Maior tempo sem uso que o administrador pode escolher. No máximo 480 minutos (8 horas).',
  },
  {
    chave: 'orcamento_alerta_bp',
    secao: 'financeiro',
    rotulo: 'Avisar orçamento a partir de',
    tipo: 'bp',
    padrao: 8000,
    minBp: 5000,
    maxBp: 9900,
    ajuda: 'Quando o gasto da categoria chega a este percentual do limite (sem ter estourado), o sistema avisa.',
  },
  {
    chave: 'lixeira_dias',
    secao: 'lixeira',
    rotulo: 'Guardar itens apagados por',
    tipo: 'numero',
    padrao: 30,
    min: 1,
    max: 365,
    unidade: 'dias',
    ajuda: 'Depois desse prazo, o item da lixeira some de vez.',
  },
  { chave: 'pro_labore', secao: 'pessoal', rotulo: 'Pró-labore', tipo: 'valor_mensal', descricao: 'Pró-labore', categoria: 'Pró-labore', ajuda: 'Valor a definir.' },
  {
    chave: 'reserva_empresarial', secao: 'pessoal',
    rotulo: 'Reserva empresarial: onde fica',
    tipo: 'escolha',
    opcoes: [
      { valor: 'aplicacao_cnpj', texto: 'Aplicação dentro do CNPJ' },
      { valor: 'conta_pj_separada', texto: 'Conta PJ separada' },
    ],
  },
  {
    chave: 'marcador_simulador', secao: 'crm',
    rotulo: 'Limites do marcador do simulador',
    tipo: 'marcador',
    padrao: { boaBp: 6000, ressalvaBp: 5000 },
    ajuda: 'Margem a partir do primeiro limite: vale a pena. Entre os dois: com ressalva. Abaixo do segundo: não vale.',
  },
  {
    chave: 'crm_lead_parado_dias', secao: 'crm',
    rotulo: 'CRM: lead parado depois de',
    tipo: 'numero',
    padrao: 7,
    min: 1,
    max: 90,
    unidade: 'dias',
    ajuda: 'Negociação aberta sem nenhuma movimentação por esse tempo avisa o vendedor no Painel do dia.',
  },
  {
    chave: 'crm_aviso_hold_dias', secao: 'crm',
    rotulo: 'CRM: avisar do hold antes de vencer',
    tipo: 'numero',
    padrao: 2,
    min: 0,
    max: 30,
    unidade: 'dias',
    ajuda: 'O Painel do dia mostra a opção de data que vence dentro desse prazo (e as já vencidas).',
  },
  {
    chave: 'crm_raio_dobra_km', secao: 'crm',
    rotulo: 'CRM: raio da busca de dobra',
    tipo: 'numero',
    padrao: 300,
    min: 10,
    max: 2000,
    unidade: 'km',
    ajuda: 'Distância em linha reta a partir da cidade do show. Dá para mudar em cada busca.',
  },
  {
    chave: 'crm_chance_etapa', secao: 'crm',
    rotulo: 'CRM: chance de fechar por etapa (%)',
    tipo: 'chances',
    padrao: { lead: 1000, qualificado: 2500, proposta: 5000, negociacao: 7500 },
    ajuda: 'Chance de cada etapa aberta virar venda. Lead 10%, qualificado 25%, proposta 50%, negociação 75%. A previsão ponderada multiplica o valor pela chance.',
  },
  {
    chave: 'bancos_aviso_consentimento_dias', secao: 'notificacoes',
    rotulo: 'Bancos: avisar da autorização antes de vencer',
    tipo: 'numero',
    padrao: 15,
    min: 1,
    max: 90,
    unidade: 'dias',
    ajuda: 'A autorização do Open Finance tem validade. Dentro desse prazo, o Painel do dia e a tela Bancos avisam para renovar.',
  },
  {
    chave: 'assistente_limite_mensal', secao: 'assistente',
    rotulo: 'Assistente: limite mensal de consultas',
    tipo: 'numero',
    padrao: 300,
    min: 1,
    max: 100000,
    unidade: 'consultas',
    ajuda: 'Limite mensal para toda a empresa (não por pessoa). O administrador muda aqui. Sem ANTHROPIC_API_KEY, o assistente fica desligado.',
  },
  {
    chave: 'assistente_modelo', secao: 'assistente',
    rotulo: 'Assistente: modelo da IA',
    tipo: 'escolha',
    opcoes: [
      { valor: 'claude-opus-5-5', texto: 'Claude Opus 5.5 (padrão, cerca de US$ 0,01 a 0,02 por pergunta)' },
      { valor: 'claude-sonnet-5-5', texto: 'Claude Sonnet 5.5 (custo menor)' },
      { valor: 'claude-haiku-5-5', texto: 'Claude Haiku 5.5 (mais rápido e barato)' },
    ],
    ajuda: 'Modelo da Anthropic usado pelo assistente. A variável de ambiente ANTHROPIC_MODEL tem prioridade sobre esta configuração.',
  },
  {
    chave: 'assistente_quota_em_falha', secao: 'assistente',
    rotulo: 'Assistente: política de quota em falha pós-confirmação',
    tipo: 'escolha',
    opcoes: [
      { valor: 'consumir', texto: 'Consumir quota mesmo se falhar (padrão, mais simples)' },
      { valor: 'estornar', texto: 'Estornar quota se a execução falhar após confirmar' },
    ],
    ajuda: 'Se a busca falhar após o usuário confirmar: "consumir" mantém a quota gasta (simples, evita abuso de tentativas); "estornar" devolve a quota (mais generoso, mas pode permitir tentativas repetidas).',
  },
  {
    chave: 'nome_documentos',
    secao: 'documentos',
    rotulo: 'Nome para documentos',
    tipo: 'texto',
    ajuda: 'Nome completo que sai nos documentos. O preparo do sistema já traz o nome do dono.',
  },
  { chave: 'nome_exibicao', secao: 'documentos', rotulo: 'Nome de exibição', tipo: 'texto', padrao: 'DJ Boss' },
  {
    chave: 'rider_camarim', secao: 'documentos',
    rotulo: 'Rider de camarim (padrão)',
    tipo: 'texto_longo',
    ajuda: 'Texto que a ficha de cada show já traz. Cada show pode ajustar o seu.',
  },
  {
    chave: 'rider_tecnico', secao: 'documentos',
    rotulo: 'Rider técnico (padrão)',
    tipo: 'texto_longo',
    ajuda: 'Texto que a ficha de cada show já traz. Cada show pode ajustar o seu.',
  },
  {
    chave: 'rider_efeitos', secao: 'documentos',
    rotulo: 'Rider de efeitos (padrão)',
    tipo: 'texto_longo',
    ajuda: 'Texto que a ficha de cada show já traz. Cada show pode ajustar o seu.',
  },
  {
    chave: 'diaria_equipe_centavos', secao: 'producao',
    rotulo: 'Diária da equipe (por dia)',
    tipo: 'dinheiro_opcional',
    dica: 'Ex.: 80,00',
    ajuda: 'Valor por pessoa e por dia de viagem. O botão "Lançar diárias" do show usa este valor; cada show pode ajustar na hora. Em branco, o botão avisa que falta configurar.',
  },
  {
    chave: 'room_list', secao: 'producao',
    rotulo: 'Room list (quartos)',
    tipo: 'lista',
    ajuda: 'Quartos que a equipe fixa costuma usar. A ficha de cada show já traz esta lista e cada show ajusta o que mudar.',
    colunas: [
      { chave: 'tipo', rotulo: 'Quarto', opcoes: TIPOS_DE_QUARTO_FIXOS },
      { chave: 'hospedes', rotulo: 'Quem fica', dica: 'Ex.: Roadie, Filmmaker' },
    ],
  },
  {
    chave: 'flight_list', secao: 'producao',
    rotulo: 'Flight list (equipe fixa)',
    tipo: 'lista',
    ajuda: 'Quem viaja nos shows com transporte aéreo e de onde sai. Voo e código de embarque são preenchidos na ficha de cada show.',
    colunas: [
      { chave: 'nome', rotulo: 'Nome' },
      { chave: 'origem', rotulo: 'Aeroporto de origem', dica: 'Ex.: GRU' },
    ],
  },
];

export interface ItemConfiguracao {
  chave: string;
  secao: SecaoConfiguracao;
  rotulo: string;
  tipo: DefinicaoItem['tipo'];
  definicao: DefinicaoItem;
  valor: unknown;
  status: 'a_preencher' | 'preenchido';
  atualizadoEm: Date | null;
}

const definicao = (chave: string) => {
  const d = ITENS_CONFIGURACAO.find((i) => i.chave === chave);
  if (!d) throw new Error('Item de configuração desconhecido.');
  return d;
};

/** Tela de Configuração: só o administrador. Leitores de outros módulos usam `lerConfiguracao`, sem esta trava. */
export async function itensDeConfiguracao(db: Db, acesso: Acesso): Promise<ItemConfiguracao[]> {
  exigirAdministrador(acesso);
  const gravados = await db.select().from(configuracao);
  return ITENS_CONFIGURACAO.map((d) => {
    const g = gravados.find((x) => x.chave === d.chave);
    const padrao = d.tipo === 'texto' || d.tipo === 'marcador' || d.tipo === 'numero' || d.tipo === 'bp' || d.tipo === 'chances' ? d.padrao : undefined;
    const padraoLista = d.tipo === 'lista' ? d.padrao : undefined;
    const vazio = d.tipo === 'texto_opcional' || d.tipo === 'texto_longo' || (d.tipo === 'texto' && d.padrao === undefined) ? '' : d.tipo === 'lista' ? [] : undefined;
    return {
      chave: d.chave,
      secao: d.secao,
      rotulo: d.rotulo,
      tipo: d.tipo,
      definicao: d,
      valor: g ? g.valor : (padrao ?? padraoLista ?? vazio ?? null),
      status: g ? g.status : padrao !== undefined || padraoLista !== undefined || (d.tipo === 'texto_opcional' && d.vazioValido) ? 'preenchido' : 'a_preencher',
      atualizadoEm: g?.atualizadoEm ?? null,
    };
  });
}

/** Agrupa os itens por seção, na ordem das seções. */
export function itensPorSecao(itens: ItemConfiguracao[]): { secao: SecaoConfiguracao; titulo: string; itens: ItemConfiguracao[] }[] {
  return SECOES_CONFIGURACAO.map((s) => ({ secao: s.chave, titulo: s.titulo, itens: itens.filter((i) => i.secao === s.chave) })).filter((g) => g.itens.length);
}

/** Limites do tempo sem uso (minutos) que a empresa definiu, ou os de fábrica. */
export async function lerLimitesDeSessao(db: Db): Promise<{ maxOutros: number; maxAdmin: number }> {
  const [outros, admin] = await Promise.all([lerConfiguracao(db, 'sessao_max_outros_min'), lerConfiguracao(db, 'sessao_max_admin_min')]);
  return { maxOutros: Number(outros), maxAdmin: Number(admin) };
}

/**
 * Valor em uso de um item (gravado, ou o padrão; texto e lista sem padrão voltam vazios), para outros módulos.
 * Sem checagem de permissão: só leitura de textos de configuração, nunca valores financeiros.
 */
export async function lerConfiguracao(db: Db, chave: string): Promise<unknown> {
  const d = definicao(chave);
  if (d.tipo === 'valor_mensal' || d.tipo === 'percentual' || d.tipo === 'marcador') throw new Error('Item financeiro: use itensDeConfiguracao.');
  const [g] = await db.select().from(configuracao).where(eq(configuracao.chave, chave));
  if (g) return g.valor;
  if (d.tipo === 'texto') return d.padrao ?? '';
  if (d.tipo === 'numero' || d.tipo === 'bp' || d.tipo === 'chances') return d.padrao ?? null;
  if (d.tipo === 'texto_opcional' || d.tipo === 'texto_longo') return '';
  return d.tipo === 'lista' ? (d.padrao ?? []) : null;
}

/** Linhas da lista: tira espaços, descarta linhas vazias, confere opções. */
function validarLista(d: Extract<DefinicaoItem, { tipo: 'lista' }>, valor: unknown): LinhaLista[] {
  if (!Array.isArray(valor)) throw new Error('Lista inválida.');
  const linhas: LinhaLista[] = [];
  for (const bruta of valor) {
    const linha: LinhaLista = {};
    for (const c of d.colunas) {
      const v = typeof bruta?.[c.chave] === 'string' ? bruta[c.chave].trim().slice(0, 200) : '';
      linha[c.chave] = v;
    }
    if (d.colunas.every((c) => !linha[c.chave])) continue;
    for (const c of d.colunas) {
      if (c.opcoes && !c.opcoes.some((o) => o.valor === linha[c.chave])) throw new Error(`${c.rotulo}: escolha uma das opções.`);
    }
    linhas.push(linha);
  }
  if (!linhas.length) throw new Error('Informe pelo menos uma linha.');
  return linhas;
}

async function idsDaCategoria(tx: Db, nome: string, sub?: string) {
  const [cat] = await tx.select().from(categoria).where(and(eq(categoria.nome, nome), eq(categoria.tipo, 'despesa')));
  if (!cat) throw new Error(`Categoria ${nome} não encontrada. Crie as categorias padrão antes.`);
  const [s] = sub
    ? await tx.select().from(subcategoria).where(and(eq(subcategoria.categoriaId, cat.id), eq(subcategoria.nome, sub)))
    : [];
  return { categoriaId: cat.id, subcategoriaId: s?.id ?? null };
}

/** Grupos de pessoas criados na primeira vez, nesta ordem. */
export const GRUPOS_INICIAIS = ['Artistas', 'Vendedores', 'Equipe técnica', 'Dançarinas', 'Produção'];

/**
 * Cria, uma vez, as despesas fixas que a Configuração alimenta (contador, internet...), sem valor:
 * elas aparecem como "pendente de valor" até o dono preencher.
 */
export async function garantirConfiguracaoInicial(db: Db, acesso: Acesso, opcoes: { hoje?: string } = {}): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const hoje = opcoes.hoje ?? hojeEmSaoPaulo();
  const [pj] = await db.select().from(caixa).where(and(eq(caixa.tipo, 'operacional_pj'), eq(caixa.ativo, true)));
  if (!pj) throw new Error('Crie o caixa Operacional PJ antes.');
  for (const [i, nome] of GRUPOS_INICIAIS.entries()) {
    const [existe] = await db.select().from(grupoPessoa).where(eq(grupoPessoa.nome, nome));
    if (!existe) await db.insert(grupoPessoa).values({ nome, ordem: i + 1 });
  }
  for (const d of ITENS_CONFIGURACAO) {
    if (d.tipo !== 'valor_mensal') continue;
    const [existe] = await db.select().from(despesaModelo).where(eq(despesaModelo.chaveConfiguracao, d.chave));
    if (existe) continue;
    const ids = await idsDaCategoria(db, d.categoria, d.subcategoria);
    await criarDespesaRecorrente(
      db,
      acesso,
      {
        tipo: 'fixa_mensal',
        descricao: d.descricao,
        ...ids,
        caixaId: pj.id,
        formaPagamento: 'boleto',
        valorCentavos: null,
        diaVencimento: DIA_PADRAO,
        inicio: mesDe(hoje),
        chaveConfiguracao: d.chave,
      },
      { hoje },
    );
  }
}

const esquemas = {
  valor_mensal: z.object({
    valorCentavos: z.number().int().positive('Informe um valor maior que zero.').nullable(),
    dia: z.number().int().min(1, 'Dia de vencimento: de 1 a 31.').max(31, 'Dia de vencimento: de 1 a 31.'),
  }),
  marcador: z
    .object({ boaBp: z.number().int().min(1).max(10000), ressalvaBp: z.number().int().min(1).max(10000) })
    .refine((v) => v.boaBp > v.ressalvaBp, 'O limite de "vale a pena" precisa ser maior que o de "com ressalva".'),
  chances: z.object({
    lead: z.number().int().min(0).max(10000),
    qualificado: z.number().int().min(0).max(10000),
    proposta: z.number().int().min(0).max(10000),
    negociacao: z.number().int().min(0).max(10000),
  }),
  texto: z.string().trim().min(1, 'Preencha o campo.'),
  percentual: z.object({
    aliquotaBp: z.number().int().min(0, 'O percentual vai de 0% a 100%.').max(10000, 'O percentual vai de 0% a 100%.').nullable(),
  }),
};

function dataValida(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Texto opcional: vazio é aceito; CNPJ confere 14 dígitos e guarda com máscara; data precisa ser AAAA-MM-DD real. */
function textoOpcional(d: Extract<DefinicaoItem, { tipo: 'texto_opcional' }>, valor: unknown): string {
  const v = validar(z.string({ message: 'Informe um texto.' }), valor).trim().slice(0, 300);
  if (!v) return '';
  if (d.formato === 'cnpj') {
    const digitos = v.replace(/\D/g, '');
    if (digitos.length !== 14) throw new Error('CNPJ: informe os 14 dígitos.');
    // Guardado com máscara: um texto só de dígitos viraria número ao passar pelo jsonb em alguns drivers.
    return digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  }
  if (d.formato === 'data' && !dataValida(v)) throw new Error('Informe uma data válida, no formato AAAA-MM-DD.');
  return v;
}

/** Os limites de sessão andam juntos: a equipe nunca pode ter mais tempo que o administrador. */
async function conferirLimitesDeSessao(db: Db, chave: string, novo: number): Promise<void> {
  const atual = await lerLimitesDeSessao(db);
  if (chave === 'sessao_max_outros_min' && novo > atual.maxAdmin) {
    throw new Error(`O limite da equipe não pode passar do limite do administrador (${atual.maxAdmin} minutos).`);
  }
  if (chave === 'sessao_max_admin_min' && novo < atual.maxOutros) {
    throw new Error(`O limite do administrador não pode ser menor que o da equipe (${atual.maxOutros} minutos).`);
  }
}

/** Salva um item da Configuração. Valor mensal também atualiza a despesa fixa e seus pendentes. */
export async function salvarConfiguracao(
  db: Db,
  acesso: Acesso,
  chave: string,
  valor: unknown,
  opcoes: { hoje?: string } = {},
): Promise<void> {
  exigirAdministrador(acesso);
  const d = definicao(chave);
  let gravar: unknown;
  let status: 'a_preencher' | 'preenchido' = 'preenchido';

  if (d.tipo === 'escolha') {
    const v = validar(z.enum(d.opcoes.map((o) => o.valor) as [string, ...string[]], 'Escolha uma das opções.'), valor);
    gravar = v;
    if (d.aPreencher?.includes(v)) status = 'a_preencher';
  } else if (d.tipo === 'valor_mensal') {
    const v = validar(esquemas.valor_mensal, valor);
    gravar = v;
    if (v.valorCentavos == null) status = 'a_preencher';
    const [modelo] = await db.select().from(despesaModelo).where(eq(despesaModelo.chaveConfiguracao, chave));
    if (!modelo) await garantirConfiguracaoInicial(db, acesso, opcoes);
    const [m] = await db.select().from(despesaModelo).where(eq(despesaModelo.chaveConfiguracao, chave));
    // A chave é única: a despesa deste item na lixeira precisa voltar antes de mudar o valor.
    if (m!.apagadoEm) throw new Error('A despesa deste item está na lixeira. Restaure-a antes de mudar o valor.');
    await atualizarValorRecorrente(db, acesso, m!.id, v.valorCentavos, { hoje: opcoes.hoje, dia: v.dia });
  } else if (d.tipo === 'marcador') {
    gravar = validar(esquemas.marcador, valor);
  } else if (d.tipo === 'chances') {
    gravar = validar(esquemas.chances, valor);
  } else if (d.tipo === 'percentual') {
    const v = validar(esquemas.percentual, valor);
    gravar = v;
    if (v.aliquotaBp == null) status = 'a_preencher';
  } else if (d.tipo === 'lista') {
    gravar = validarLista(d, valor);
  } else if (d.tipo === 'numero') {
    const faixa = `${d.rotulo}: de ${d.min} a ${d.max} ${d.unidade}.`;
    gravar = validar(z.number({ message: 'Informe um número inteiro.' }).int('Informe um número inteiro.').min(d.min, faixa).max(d.max, faixa), valor);
    if (chave === 'sessao_max_outros_min' || chave === 'sessao_max_admin_min') await conferirLimitesDeSessao(db, chave, gravar as number);
  } else if (d.tipo === 'bp') {
    const minBp = d.minBp ?? 0;
    const maxBp = d.maxBp ?? 10000;
    const faixa = `O percentual vai de ${minBp / 100}% a ${maxBp / 100}%.`;
    gravar = validar(z.number({ message: 'Informe um percentual.' }).int('Informe um percentual.').min(minBp, faixa).max(maxBp, faixa), valor);
  } else if (d.tipo === 'dinheiro_opcional') {
    if (valor == null) {
      gravar = null;
      status = 'a_preencher';
    } else {
      gravar = validar(z.number({ message: 'Informe um valor.' }).int('Informe um valor.').positive('Informe um valor maior que zero.').max(100_000_000, 'Valor alto demais.'), valor);
    }
  } else if (d.tipo === 'texto_opcional') {
    gravar = textoOpcional(d, valor);
    if (gravar === '' && !d.vazioValido) status = 'a_preencher';
  } else if (d.tipo === 'texto_longo') {
    gravar = validar(esquemas.texto, valor).slice(0, 8000);
  } else {
    gravar = validar(esquemas.texto, valor);
  }

  await executarComo(db, acesso.usuarioId, async (tx) => {
    await tx
      .insert(configuracao)
      .values({ chave, valor: gravar, status, atualizadoPor: acesso.usuarioId })
      .onConflictDoUpdate({
        target: configuracao.chave,
        set: { valor: gravar, status, atualizadoPor: acesso.usuarioId, atualizadoEm: new Date() },
      });
  });
}

/** Percentual (em pontos-base) a partir do qual o orçamento do mês avisa. Padrão 8000 (80%). */
export async function alertaOrcamentoBp(db: Db): Promise<number> {
  return Number((await lerConfiguracao(db, 'orcamento_alerta_bp')) ?? 8000);
}

export interface ChancesPorEtapa {
  lead: number;
  qualificado: number;
  proposta: number;
  negociacao: number;
}

/** Chances de fechar por etapa aberta, em pontos-base. Padrão: lead 10%, qualificado 25%, proposta 50%, negociação 75%. */
export async function lerChancesPorEtapa(db: Db): Promise<ChancesPorEtapa> {
  const v = (await lerConfiguracao(db, 'crm_chance_etapa')) as Partial<ChancesPorEtapa> | null;
  const padrao = (): ChancesPorEtapa => ({ lead: 1000, qualificado: 2500, proposta: 5000, negociacao: 7500 });
  const p = padrao();
  const num = (x: unknown, def: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(10000, Math.max(0, Math.round(x))) : def);
  return {
    lead: num(v?.lead, p.lead),
    qualificado: num(v?.qualificado, p.qualificado),
    proposta: num(v?.proposta, p.proposta),
    negociacao: num(v?.negociacao, p.negociacao),
  };
}
