/**
 * Regras puras da ficha de produção: campos de cada seção, status automático, pendências,
 * listas de voos e quartos, telefone, botões de WhatsApp e Waze, validade do link e minuta de hotel.
 */
import { somarDias, TIPOS_DE_QUARTO } from '@djboss/financeiro';

export type TipoSecao = 'contatos' | 'apresentacao' | 'transporte' | 'hospedagem' | 'tecnica' | 'emergencia' | 'observacoes';
export type StatusCampo = 'confirmado' | 'pendente' | 'nao_se_aplica';

/** Mesma ordem do PDF do grupo (pedido do dono em 02/12/2026). O cabeçalho vem do show. */
export const SECOES: { tipo: TipoSecao; titulo: string }[] = [
  { tipo: 'contatos', titulo: 'Produção' },
  { tipo: 'apresentacao', titulo: 'Apresentação' },
  { tipo: 'transporte', titulo: 'Transporte' },
  { tipo: 'hospedagem', titulo: 'Hospedagem' },
  { tipo: 'tecnica', titulo: 'Área técnica e riders' },
  { tipo: 'emergencia', titulo: 'Emergência' },
  { tipo: 'observacoes', titulo: 'Observações e controle' },
];

/** Emergência é controle interno: nunca vai para o PDF do grupo. */
export const SECOES_INTERNAS: TipoSecao[] = ['emergencia'];

export const NOMES_STATUS_CAMPO: Record<StatusCampo, string> = {
  confirmado: 'Confirmado',
  pendente: 'Pendente',
  nao_se_aplica: 'Não se aplica',
};

export type TipoCampo =
  | 'texto'
  | 'texto_longo'
  | 'hora'
  | 'data'
  | 'endereco'
  | 'telefone'
  | 'site'
  | 'escolha'
  | 'lista_voos'
  | 'lista_quartos';
export interface DefinicaoCampo {
  chave: string;
  rotulo: string;
  tipo: TipoCampo;
  opcoes?: { valor: string; texto: string }[];
  dica?: string;
  /** Tem status próprio e conta como pendência (só horário do set, local e hotel). */
  obrigatorio?: boolean;
  /** Só aparece quando outro campo da seção tem este valor (ex.: voos só no aéreo). */
  soSe?: { chave: string; valor: string };
  /** Item da Configuração que dá o valor sugerido (e o "Restaurar padrão"). */
  padraoDe?: string;
  /** Subtítulo do bloco que começa neste campo. */
  bloco?: string;
  /** Valor com que o campo nasce. */
  inicial?: string;
}

const SO_AEREO = { chave: 'tipo', valor: 'aereo' };

export const CAMPOS: Record<TipoSecao, DefinicaoCampo[]> = {
  contatos: [],
  apresentacao: [
    { chave: 'horario_set', rotulo: 'Horário do set', tipo: 'hora', obrigatorio: true },
    { chave: 'local', rotulo: 'Local', tipo: 'texto', obrigatorio: true },
    { chave: 'endereco', rotulo: 'Endereço', tipo: 'endereco' },
    { chave: 'lineup', rotulo: 'Line-up com horários', tipo: 'texto_longo', dica: 'Uma atração por linha. Ex.: 22:00 Atração Exemplo' },
    { chave: 'passagem_som', rotulo: 'Passagem de som', tipo: 'texto', dica: 'Ex.: 17:00, no palco principal' },
  ],
  transporte: [
    {
      chave: 'tipo',
      rotulo: 'Transporte',
      tipo: 'escolha',
      inicial: 'terrestre',
      opcoes: [
        { valor: 'terrestre', texto: 'Terrestre' },
        { valor: 'aereo', texto: 'Aéreo' },
      ],
    },
    { chave: 'voos', rotulo: 'Voos (flight list)', tipo: 'lista_voos', soSe: SO_AEREO, padraoDe: 'flight_list', bloco: 'Aéreo' },
    { chave: 'motorista', rotulo: 'Motorista', tipo: 'texto', soSe: SO_AEREO, bloco: 'Motorista ou van após o voo' },
    { chave: 'motorista_telefone', rotulo: 'Contato do motorista', tipo: 'telefone', soSe: SO_AEREO },
    { chave: 'veiculo', rotulo: 'Veículo', tipo: 'texto', soSe: SO_AEREO, dica: 'Ex.: van branca' },
    { chave: 'placa', rotulo: 'Placa', tipo: 'texto', soSe: SO_AEREO },
  ],
  hospedagem: [
    { chave: 'hotel', rotulo: 'Hotel', tipo: 'texto', obrigatorio: true },
    { chave: 'endereco', rotulo: 'Endereço', tipo: 'endereco' },
    { chave: 'telefone', rotulo: 'Telefone', tipo: 'telefone' },
    { chave: 'reserva', rotulo: 'Número da reserva', tipo: 'texto' },
    { chave: 'site', rotulo: 'Site', tipo: 'site' },
    { chave: 'alimentacao', rotulo: 'Alimentação', tipo: 'texto', dica: 'Ex.: café da manhã incluso' },
    { chave: 'entrada', rotulo: 'Entrada (check-in)', tipo: 'data' },
    { chave: 'saida', rotulo: 'Saída (check-out)', tipo: 'data' },
    { chave: 'chegada', rotulo: 'Horário de chegada', tipo: 'hora' },
    { chave: 'quartos_lista', rotulo: 'Quartos (room list)', tipo: 'lista_quartos', padraoDe: 'room_list' },
  ],
  tecnica: [
    { chave: 'rider_camarim', rotulo: 'Rider de camarim', tipo: 'texto_longo', padraoDe: 'rider_camarim' },
    { chave: 'rider_tecnico', rotulo: 'Rider técnico', tipo: 'texto_longo', padraoDe: 'rider_tecnico' },
    { chave: 'rider_efeitos', rotulo: 'Rider de efeitos', tipo: 'texto_longo', padraoDe: 'rider_efeitos' },
  ],
  emergencia: [],
  observacoes: [],
};

/** Campos obrigatórios ("seção.chave"): os únicos com status próprio e que contam como pendência. */
export const OBRIGATORIOS = (Object.keys(CAMPOS) as TipoSecao[]).flatMap((s) =>
  CAMPOS[s].filter((c) => c.obrigatorio).map((c) => `${s}.${c.chave}`),
);

/** Campo aparece (na tela e no PDF) conforme os valores da própria seção. */
export function campoVisivel(def: DefinicaoCampo, valores: Record<string, string | null | undefined>): boolean {
  return !def.soSe || valores[def.soSe.chave] === def.soSe.valor;
}

/**
 * Status de um campo ao salvar:
 * - comum: preenchido vira confirmado; vazio fica pendente (e não conta);
 * - obrigatório: segue o status escolhido, mas ao ser preenchido pela primeira vez vira confirmado.
 */
export function statusAutomatico(
  def: DefinicaoCampo,
  valor: string | null,
  informado?: StatusCampo,
  anterior?: string | null,
): StatusCampo {
  if (!def.obrigatorio) return valor ? 'confirmado' : 'pendente';
  const s = informado ?? (valor ? 'confirmado' : 'pendente');
  if (s === 'pendente' && valor && !anterior) return 'confirmado';
  return s;
}

// ---------------------------------------------------------------------------
// Listas: voos (flight list) e quartos (room list)
// ---------------------------------------------------------------------------

export interface Voo {
  nome: string;
  origem: string;
  /** Companhia, número e horário, em texto livre. */
  voo: string;
  /** Código de embarque (localizador). */
  codigo: string;
  /** Link do cartão de embarque (opcional). */
  cartao: string;
  /** Pessoa cadastrada. Voo antigo não tem; então só vale o nome guardado. */
  pessoaId?: string;
}
export interface Hospede {
  /** Pessoa cadastrada; sem ela, o nome é texto livre. */
  pessoaId?: string;
  /** Nome guardado: vale quando não há pessoa ou quando ela foi para a lixeira. */
  nome: string;
}
export interface Quarto {
  /** single, duplo, triplo, quadruplo ou outro. */
  tipo: string;
  /** Nome do quarto no tipo "outro" (aparece nos documentos). */
  nomeOutro?: string;
  vagas: number;
  hospedes: Hospede[];
}

export const COLUNAS_VOO: { chave: keyof Voo; rotulo: string; dica?: string }[] = [
  { chave: 'nome', rotulo: 'Nome' },
  { chave: 'origem', rotulo: 'Origem', dica: 'GRU' },
  { chave: 'voo', rotulo: 'Voo', dica: 'LA 3456, 05/12 14:10' },
  { chave: 'codigo', rotulo: 'Código de embarque', dica: 'ABC123' },
  { chave: 'cartao', rotulo: 'Link do cartão de embarque (opcional)', dica: 'https://…' },
];
/** Vagas do tipo de quarto; null no "outro" (cada quarto informa as suas) e em tipo desconhecido. */
export const vagasDoTipo = (tipo: string): number | null => TIPOS_DE_QUARTO.find((t) => t.valor === tipo)?.vagas ?? null;
/** Nome do quarto como aparece nos documentos: o "outro" usa o nome escolhido. */
export const nomeDoQuarto = (tipo: string, nomeOutro?: string | null) =>
  tipo === 'outro' && nomeOutro?.trim() ? nomeOutro.trim() : (TIPOS_DE_QUARTO.find((t) => t.valor === tipo)?.texto ?? tipo);
export const VAGAS_MAXIMAS_OUTRO = 50;

const texto200 = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');

function linhas<T extends object>(colunas: { chave: keyof T }[], brutas: unknown): T[] {
  if (!Array.isArray(brutas)) return [];
  return brutas
    .map((b) => Object.fromEntries(colunas.map((c) => [c.chave, texto200((b as Record<string, unknown>)?.[c.chave as string])])) as T)
    .filter((l) => colunas.some((c) => (l as Record<string, string>)[c.chave as string]));
}

const ID_PESSOA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id de pessoa do JSON. Na leitura, id estragado some; na gravação, vira erro. */
function idDePessoa(bruto: unknown, estrito: boolean): string | undefined {
  if (bruto === undefined || bruto === null || bruto === '') return undefined;
  if (typeof bruto === 'string' && ID_PESSOA.test(bruto)) return bruto.toLowerCase();
  if (estrito) throw new Error('Pessoa inválida. Escolha de novo na lista.');
  return undefined;
}

function voosDe(brutas: unknown, estrito: boolean): Voo[] {
  if (!Array.isArray(brutas)) return [];
  const colunas = COLUNAS_VOO.map((c) => c.chave);
  return brutas.flatMap((b) => {
    const l = Object.fromEntries(colunas.map((c) => [c, texto200((b as Record<string, unknown>)?.[c as string])])) as unknown as Voo;
    const pessoaId = idDePessoa((b as Record<string, unknown>)?.pessoaId, estrito);
    if (!colunas.some((c) => l[c]) && !pessoaId) return [];
    if (pessoaId) {
      if (!l.nome && estrito) throw new Error('Voo: informe o nome da pessoa.');
      l.pessoaId = pessoaId;
    }
    return [l];
  });
}

/** O que os documentos usam de uma pessoa cadastrada. CPF já vem formatado (ou mascarado) e só vai para o documento interno. */
export interface PessoaNoDocumento {
  nome: string;
  cpf: string | null;
  nascimento: string | null;
}
export type PessoasDoDocumento = Record<string, PessoaNoDocumento>;

/** Nome do voo ou do hóspede: o da pessoa cadastrada, quando ela existe e não está na lixeira; senão, o nome guardado. */
export const nomeAtual = (item: { pessoaId?: string; nome: string }, pessoas: PessoasDoDocumento = {}): string =>
  (item.pessoaId && pessoas[item.pessoaId]?.nome) || item.nome;

/** Valida a lista de voos do show. Devolve o JSON gravado, ou null se não sobrou linha. */
export function validarVoos(brutas: unknown): string | null {
  const v = voosDe(brutas, true);
  for (const l of v) {
    if (l.cartao && !/^https:\/\/\S+$/i.test(l.cartao)) throw new Error('Cartão de embarque: use um link que comece com https://.');
  }
  return v.length ? JSON.stringify(v) : null;
}

/** Texto de vagas: "1 vaga", "2 vagas". */
export const textoDeVagas = (n: number) => `${n} ${n === 1 ? 'vaga' : 'vagas'}`;

/**
 * Quarto vindo do JSON, no formato novo ou no antigo (`hospedes` em texto: vira um hóspede).
 * Na leitura é tolerante; na gravação (`estrito`) valida tipo, vagas e hóspedes.
 */
function quartoDe(b: unknown, estrito: boolean): Quarto | null {
  const r = (b ?? {}) as Record<string, unknown>;
  const tipo = texto200(r.tipo);
  const brutos = Array.isArray(r.hospedes) ? r.hospedes : typeof r.hospedes === 'string' && r.hospedes.trim() ? [{ nome: r.hospedes }] : [];
  const hospedes: Hospede[] = brutos.flatMap((h) => {
    const nome = texto200(typeof h === 'string' ? h : (h as Record<string, unknown>)?.nome);
    const pessoaId = typeof h === 'string' ? undefined : idDePessoa((h as Record<string, unknown>)?.pessoaId, estrito);
    if (!nome && !pessoaId) return [];
    if (!nome && estrito) throw new Error('Quarto: informe o nome de cada hóspede.');
    return [pessoaId ? { pessoaId, nome } : { nome }];
  });
  if (!tipo && !hospedes.length) return null;
  const fixo = vagasDoTipo(tipo);
  if (estrito && !TIPOS_DE_QUARTO.some((t) => t.valor === tipo)) {
    throw new Error('Quarto: escolha uma das opções (single, duplo, triplo, quádruplo ou outro).');
  }
  let vagas: number;
  let nomeOutro: string | undefined;
  if (fixo !== null) vagas = fixo;
  else {
    const n = typeof r.vagas === 'string' && r.vagas.trim() ? Number(r.vagas) : r.vagas;
    const valida = typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= VAGAS_MAXIMAS_OUTRO;
    if (estrito && tipo === 'outro' && !valida) throw new Error(`Quarto outro: informe as vagas (número inteiro de 1 a ${VAGAS_MAXIMAS_OUTRO}).`);
    vagas = valida ? (n as number) : Math.max(1, hospedes.length);
    if (tipo === 'outro') {
      nomeOutro = texto200(r.nomeOutro);
      if (!nomeOutro) {
        if (estrito && r.vagas !== undefined) throw new Error('Quarto outro: informe o nome do quarto.');
        nomeOutro = 'Outro';
      }
    }
  }
  if (estrito && hospedes.length > vagas) throw new Error(`Esse quarto tem ${textoDeVagas(vagas)}`);
  return { tipo, ...(nomeOutro ? { nomeOutro } : {}), vagas, hospedes };
}

const quartosDe = (brutos: unknown, estrito: boolean): Quarto[] =>
  (Array.isArray(brutos) ? brutos : []).flatMap((b) => {
    const q = quartoDe(b, estrito);
    return q ? [q] : [];
  });

/** Valida a room list e devolve o JSON no formato novo (ou null se não sobrou quarto). Aceita também o formato antigo. */
export function validarQuartos(brutas: unknown): string | null {
  const q = quartosDe(brutas, true);
  return q.length ? JSON.stringify(q) : null;
}

function lerJson(valor: string | null | undefined): unknown {
  if (!valor) return [];
  try {
    return JSON.parse(valor);
  } catch {
    return [];
  }
}
export const lerVoos = (valor: string | null | undefined): Voo[] => voosDe(lerJson(valor), false);
/** Lê a room list gravada, no formato novo ou no antigo (sem migração). */
export const lerQuartos = (valor: string | null | undefined): Quarto[] => quartosDe(lerJson(valor), false);

/** Flight list da Configuração (nome e origem) vira a lista do show, com voo e código em branco. */
export const voosDaConfiguracao = (config: unknown): Voo[] =>
  linhas<{ nome: string; origem: string }>([{ chave: 'nome' }, { chave: 'origem' }], config).map((l) => ({ ...l, voo: '', codigo: '', cartao: '' }));

/** Funções dos contatos de produção (producao.md). */
export const FUNCOES_CONTATO = [
  'Promoter',
  'Produtor geral',
  'Camarim',
  'Palco',
  'Som',
  'Iluminação',
  'LED',
  'Booker',
  'Emergência',
] as const;

// ---------------------------------------------------------------------------
// Telefone, WhatsApp e Waze
// ---------------------------------------------------------------------------

// As regras ficam no núcleo (usadas também pelo CRM); a Produção só as reexporta.
export { formatarTelefone, linkSite, linkWaze, linkWhatsApp, normalizarTelefone } from '@djboss/core';

// ---------------------------------------------------------------------------
// Pendências e link do grupo
// ---------------------------------------------------------------------------

/** Pendências = obrigatórios ainda pendentes, fora das seções marcadas "não se aplica". */
export function contarPendentes(secoes: { tipo: TipoSecao; status: StatusCampo; campos: { chave: string; status: StatusCampo }[] }[]): number {
  let n = 0;
  for (const s of secoes) {
    if (s.status === 'nao_se_aplica') continue;
    n += s.campos.filter((c) => c.status === 'pendente' && OBRIGATORIOS.includes(`${s.tipo}.${c.chave}`)).length;
  }
  return n;
}

/**
 * Obrigatórios feitos: campo confirmado ou "não se aplica"; os de uma seção "não se aplica" contam como feitos.
 * O total é sempre o de OBRIGATORIOS (campo sem linha gravada ainda é pendente).
 */
export function contarObrigatorios(secoes: { tipo: TipoSecao; status: StatusCampo; campos: { chave: string; status: StatusCampo }[] }[]): {
  total: number;
  feitos: number;
} {
  let feitos = 0;
  for (const s of secoes) {
    for (const chave of OBRIGATORIOS.filter((o) => o.startsWith(`${s.tipo}.`))) {
      const c = s.campos.find((x) => `${s.tipo}.${x.chave}` === chave);
      if (s.status === 'nao_se_aplica' || c?.status === 'confirmado' || c?.status === 'nao_se_aplica') feitos++;
    }
  }
  return { total: OBRIGATORIOS.length, feitos };
}

/**
 * Progresso "pronto para o show": obrigatórios feitos mais itens do checklist feitos, sobre o total.
 * Usa Math.floor: 100% só quando tudo está feito. Total 0 dá 0%.
 */
export function progressoDaFicha(p: {
  obrigatoriosTotal: number;
  obrigatoriosFeitos: number;
  checklistTotal: number;
  checklistFeitos: number;
}): { pct: number; faltam: number } {
  const total = p.obrigatoriosTotal + p.checklistTotal;
  const feitos = p.obrigatoriosFeitos + p.checklistFeitos;
  if (total <= 0) return { pct: 0, faltam: 0 };
  return { pct: Math.floor((feitos * 100) / total), faltam: Math.max(0, total - feitos) };
}

/** Link do PDF do grupo: vale até o fim do 7º dia depois do show, em São Paulo (UTC−3, sem horário de verão). */
export function expiracaoDoLink(dataShow: string): Date {
  return new Date(`${somarDias(dataShow, 8)}T03:00:00Z`);
}

// ---------------------------------------------------------------------------
// Minuta de hotel (pedido de reserva)
// ---------------------------------------------------------------------------

export const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export interface DadosMinuta {
  nomeDocumentos: string;
  nomeExibicao: string;
  show: { nome: string; data: string; cidade: string };
  hotel: string | null;
  entrada: string | null;
  saida: string | null;
  chegada: string | null;
  /** Room list do show. Vazia: a minuta lista a equipe escalada como hóspedes. */
  quartos: Quarto[];
  alimentacao: string | null;
  hospedes: { nome: string; funcao: string }[];
}

/** Texto pronto para copiar e enviar ao hotel. Nunca leva valores. */
export function minutaHotel(m: DadosMinuta): string {
  const falta = 'a confirmar';
  const entrada = m.entrada ? dataBR(m.entrada) : falta;
  const hospedes = [{ nome: m.nomeDocumentos, funcao: 'artista' }, ...m.hospedes];
  const quartos = m.quartos.length
    ? [`Quartos (${m.quartos.length}):`, ...m.quartos.map((q) => `- ${nomeDoQuarto(q.tipo, q.nomeOutro)}: ${q.hospedes.map((h) => h.nome).join(', ') || falta}`)]
    : [`Quartos: ${falta}`, '', `Hóspedes (${hospedes.length}):`, ...hospedes.map((h) => `- ${h.nome} (${h.funcao})`)];
  const linhas = [
    `Pedido de reserva: ${m.hotel ?? `hotel ${falta}`}`,
    '',
    `Olá! Gostaríamos de solicitar a reserva abaixo para a equipe de ${m.nomeExibicao}, que se apresenta em ${m.show.cidade} no dia ${dataBR(m.show.data)} (${m.show.nome}).`,
    '',
    `Entrada (check-in): ${entrada}${m.chegada ? `, chegada prevista às ${m.chegada}` : ''}`,
    `Saída (check-out): ${m.saida ? dataBR(m.saida) : falta}`,
    ...(m.alimentacao ? [`Alimentação: ${m.alimentacao}`] : []),
    '',
    ...quartos,
    '',
    `Responsável: ${m.nomeDocumentos}`,
    'Por favor, confirme a reserva e envie o número de confirmação.',
    '',
    'Obrigado!',
  ];
  return linhas.join('\n');
}
