import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { caixa, categoria, configuracao, despesaModelo, grupoPessoa, subcategoria } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { atualizarValorRecorrente, criarDespesaRecorrente } from './recorrentes';
import { hojeEmSaoPaulo, mesDe } from './regras';
import { validar } from './validar';

/** Dia de vencimento usado enquanto o dono não informa o real. */
export const DIA_PADRAO = 10;

type ItemBase = { chave: string; rotulo: string; ajuda?: string };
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
  /** Texto longo com um exemplo: fica "a preencher" até o dono salvar o texto real. */
  | (ItemBase & { tipo: 'texto_longo'; exemplo: string })
  /** Lista de linhas (room list, flight list). O exemplo fica "a preencher" até o dono salvar. */
  | (ItemBase & { tipo: 'lista'; colunas: ColunaLista[]; exemplo: LinhaLista[] })
  | (ItemBase & { tipo: 'valor_mensal'; descricao: string; categoria: string; subcategoria?: string; referencia?: string })
  | (ItemBase & { tipo: 'marcador'; padrao: { boaBp: number; ressalvaBp: number } })
  | (ItemBase & { tipo: 'percentual' })
  /** Número inteiro com padrão (prazos em dias, raio em km). */
  | (ItemBase & { tipo: 'numero'; padrao: number; min: number; max: number; unidade: string });

/** Tipos de quarto da room list. */
export const TIPOS_DE_QUARTO = [
  { valor: 'single', texto: 'Single' },
  { valor: 'duplo', texto: 'Duplo' },
  { valor: 'triplo', texto: 'Triplo' },
  { valor: 'quadruplo', texto: 'Quádruplo' },
];

/** Itens da tela de Configuração (financeiro.md). */
export const ITENS_CONFIGURACAO: DefinicaoItem[] = [
  {
    chave: 'regime_tributario',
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
    chave: 'aliquota_imposto',
    rotulo: 'Alíquota de imposto sobre o cachê (%)',
    tipo: 'percentual',
    ajuda: 'Usada só na margem de cada show, como estimativa. Em branco, a margem não desconta imposto. Defina com o contador.',
  },
  { chave: 'contador', rotulo: 'Contador', tipo: 'valor_mensal', descricao: 'Contador', categoria: 'Administrativo', subcategoria: 'Contador' },
  { chave: 'internet', rotulo: 'Internet', tipo: 'valor_mensal', descricao: 'Internet', categoria: 'Administrativo', subcategoria: 'Internet' },
  { chave: 'starlink', rotulo: 'Starlink', tipo: 'valor_mensal', descricao: 'Starlink', categoria: 'Administrativo', subcategoria: 'Starlink' },
  { chave: 'operadora', rotulo: 'Operadora', tipo: 'valor_mensal', descricao: 'Operadora', categoria: 'Administrativo', subcategoria: 'Operadora' },
  {
    chave: 'ajuda_aluguel',
    rotulo: 'Ajuda de aluguel',
    tipo: 'valor_mensal',
    descricao: 'Ajuda de aluguel',
    categoria: 'Administrativo',
    subcategoria: 'Ajuda de aluguel',
    referencia: 'Referência: R$ 500 por mês.',
  },
  { chave: 'pro_labore', rotulo: 'Pró-labore', tipo: 'valor_mensal', descricao: 'Pró-labore', categoria: 'Pró-labore', ajuda: 'Valor a definir.' },
  {
    chave: 'reserva_empresarial',
    rotulo: 'Reserva empresarial: onde fica',
    tipo: 'escolha',
    opcoes: [
      { valor: 'aplicacao_cnpj', texto: 'Aplicação dentro do CNPJ' },
      { valor: 'conta_pj_separada', texto: 'Conta PJ separada' },
    ],
  },
  {
    chave: 'marcador_simulador',
    rotulo: 'Limites do marcador do simulador',
    tipo: 'marcador',
    padrao: { boaBp: 6000, ressalvaBp: 5000 },
    ajuda: 'Margem a partir do primeiro limite: vale a pena. Entre os dois: com ressalva. Abaixo do segundo: não vale.',
  },
  {
    chave: 'crm_lead_parado_dias',
    rotulo: 'CRM: lead parado depois de',
    tipo: 'numero',
    padrao: 7,
    min: 1,
    max: 90,
    unidade: 'dias',
    ajuda: 'Negociação aberta sem nenhuma movimentação por esse tempo avisa o vendedor no Painel do dia.',
  },
  {
    chave: 'crm_aviso_hold_dias',
    rotulo: 'CRM: avisar do hold antes de vencer',
    tipo: 'numero',
    padrao: 2,
    min: 0,
    max: 30,
    unidade: 'dias',
    ajuda: 'O Painel do dia mostra a opção de data que vence dentro desse prazo (e as já vencidas).',
  },
  {
    chave: 'crm_raio_dobra_km',
    rotulo: 'CRM: raio da busca de dobra',
    tipo: 'numero',
    padrao: 300,
    min: 10,
    max: 2000,
    unidade: 'km',
    ajuda: 'Distância em linha reta a partir da cidade do show. Dá para mudar em cada busca.',
  },
  {
    chave: 'bancos_aviso_consentimento_dias',
    rotulo: 'Bancos: avisar da autorização antes de vencer',
    tipo: 'numero',
    padrao: 15,
    min: 1,
    max: 90,
    unidade: 'dias',
    ajuda: 'A autorização do Open Finance tem validade. Dentro desse prazo, o Painel do dia e a tela Bancos avisam para renovar.',
  },
  {
    chave: 'assistente_limite_mensal',
    rotulo: 'Assistente: limite mensal de consultas',
    tipo: 'numero',
    padrao: 300,
    min: 1,
    max: 100000,
    unidade: 'consultas',
    ajuda: 'Limite mensal para toda a empresa (não por pessoa). O administrador muda aqui. Sem ANTHROPIC_API_KEY, o assistente fica desligado.',
  },
  {
    chave: 'assistente_modelo',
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
    chave: 'assistente_quota_em_falha',
    rotulo: 'Assistente: política de quota em falha pós-confirmação',
    tipo: 'escolha',
    opcoes: [
      { valor: 'consumir', texto: 'Consumir quota mesmo se falhar (padrão, mais simples)' },
      { valor: 'estornar', texto: 'Estornar quota se a execução falhar após confirmar' },
    ],
    ajuda: 'Se a busca falhar após o usuário confirmar: "consumir" mantém a quota gasta (simples, evita abuso de tentativas); "estornar" devolve a quota (mais generoso, mas pode permitir tentativas repetidas).',
  },
  { chave: 'nome_documentos', rotulo: 'Nome para documentos', tipo: 'texto', padrao: 'Christian André' },
  { chave: 'nome_exibicao', rotulo: 'Nome de exibição', tipo: 'texto', padrao: 'DJ Boss' },
  {
    chave: 'rider_camarim',
    rotulo: 'Rider de camarim (padrão)',
    tipo: 'texto_longo',
    ajuda: 'Texto que a ficha de cada show já traz. Cada show pode ajustar o seu.',
    exemplo: 'EXEMPLO: substitua pelo rider real.\n- Água sem gás\n- Toalhas\n- Frutas da estação',
  },
  {
    chave: 'rider_tecnico',
    rotulo: 'Rider técnico (padrão)',
    tipo: 'texto_longo',
    ajuda: 'Texto que a ficha de cada show já traz. Cada show pode ajustar o seu.',
    exemplo: 'EXEMPLO: substitua pelo rider real.\n- Equipamento de DJ\n- Retorno no palco\n- Microfone sem fio',
  },
  {
    chave: 'rider_efeitos',
    rotulo: 'Rider de efeitos (padrão)',
    tipo: 'texto_longo',
    ajuda: 'Texto que a ficha de cada show já traz. Cada show pode ajustar o seu.',
    exemplo: 'EXEMPLO: substitua pelo rider real.\n- Máquina de fumaça\n- Jatos de CO2',
  },
  {
    chave: 'room_list',
    rotulo: 'Room list (quartos)',
    tipo: 'lista',
    ajuda: 'Quartos que a equipe fixa costuma usar. A ficha de cada show já traz esta lista e cada show ajusta o que mudar.',
    colunas: [
      { chave: 'tipo', rotulo: 'Quarto', opcoes: TIPOS_DE_QUARTO },
      { chave: 'hospedes', rotulo: 'Quem fica', dica: 'Ex.: Roadie, Filmmaker' },
    ],
    exemplo: [
      { tipo: 'single', hospedes: 'Artista (exemplo)' },
      { tipo: 'duplo', hospedes: 'Equipe (exemplo)' },
    ],
  },
  {
    chave: 'flight_list',
    rotulo: 'Flight list (equipe fixa)',
    tipo: 'lista',
    ajuda: 'Quem viaja nos shows com transporte aéreo e de onde sai. Voo e código de embarque são preenchidos na ficha de cada show.',
    colunas: [
      { chave: 'nome', rotulo: 'Nome' },
      { chave: 'origem', rotulo: 'Aeroporto de origem', dica: 'Ex.: GRU' },
    ],
    exemplo: [
      { nome: 'Artista (exemplo)', origem: 'GRU' },
      { nome: 'Equipe (exemplo)', origem: 'GRU' },
    ],
  },
];

export interface ItemConfiguracao {
  chave: string;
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

export async function itensDeConfiguracao(db: Db, acesso: Acesso): Promise<ItemConfiguracao[]> {
  exigir(acesso, 'financeiro', 'ver');
  const gravados = await db.select().from(configuracao);
  return ITENS_CONFIGURACAO.map((d) => {
    const g = gravados.find((x) => x.chave === d.chave);
    const padrao = d.tipo === 'texto' || d.tipo === 'marcador' || d.tipo === 'numero' ? d.padrao : undefined;
    const exemplo = d.tipo === 'texto_longo' || d.tipo === 'lista' ? d.exemplo : undefined;
    return {
      chave: d.chave,
      rotulo: d.rotulo,
      tipo: d.tipo,
      definicao: d,
      valor: g ? g.valor : (padrao ?? exemplo ?? null),
      status: g ? g.status : padrao !== undefined ? 'preenchido' : 'a_preencher',
      atualizadoEm: g?.atualizadoEm ?? null,
    };
  });
}

/**
 * Valor em uso de um item (gravado, ou o padrão/exemplo), para outros módulos (ex.: a ficha de produção).
 * Sem checagem de permissão: só leitura de textos de configuração, nunca valores financeiros.
 */
export async function lerConfiguracao(db: Db, chave: string): Promise<unknown> {
  const d = definicao(chave);
  if (d.tipo === 'valor_mensal' || d.tipo === 'percentual' || d.tipo === 'marcador') throw new Error('Item financeiro: use itensDeConfiguracao.');
  const [g] = await db.select().from(configuracao).where(eq(configuracao.chave, chave));
  if (g) return g.valor;
  if (d.tipo === 'texto' || d.tipo === 'numero') return d.padrao ?? null;
  return d.tipo === 'texto_longo' || d.tipo === 'lista' ? d.exemplo : null;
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
  texto: z.string().trim().min(1, 'Preencha o campo.'),
  percentual: z.object({
    aliquotaBp: z.number().int().min(0, 'O percentual vai de 0% a 100%.').max(10000, 'O percentual vai de 0% a 100%.').nullable(),
  }),
};

/** Salva um item da Configuração. Valor mensal também atualiza a despesa fixa e seus pendentes. */
export async function salvarConfiguracao(
  db: Db,
  acesso: Acesso,
  chave: string,
  valor: unknown,
  opcoes: { hoje?: string } = {},
): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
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
    await atualizarValorRecorrente(db, acesso, m!.id, v.valorCentavos, { hoje: opcoes.hoje, dia: v.dia });
  } else if (d.tipo === 'marcador') {
    gravar = validar(esquemas.marcador, valor);
  } else if (d.tipo === 'percentual') {
    const v = validar(esquemas.percentual, valor);
    gravar = v;
    if (v.aliquotaBp == null) status = 'a_preencher';
  } else if (d.tipo === 'lista') {
    gravar = validarLista(d, valor);
  } else if (d.tipo === 'numero') {
    const faixa = `${d.rotulo}: de ${d.min} a ${d.max} ${d.unidade}.`;
    gravar = validar(z.number({ message: 'Informe um número inteiro.' }).int('Informe um número inteiro.').min(d.min, faixa).max(d.max, faixa), valor);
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
