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
}
export interface Quarto {
  tipo: string;
  hospedes: string;
}

export const COLUNAS_VOO: { chave: keyof Voo; rotulo: string; dica?: string }[] = [
  { chave: 'nome', rotulo: 'Nome' },
  { chave: 'origem', rotulo: 'Origem', dica: 'GRU' },
  { chave: 'voo', rotulo: 'Voo', dica: 'LA 3456, 05/12 14:10' },
  { chave: 'codigo', rotulo: 'Código de embarque', dica: 'ABC123' },
  { chave: 'cartao', rotulo: 'Link do cartão de embarque (opcional)', dica: 'https://…' },
];
export const COLUNAS_QUARTO: { chave: keyof Quarto; rotulo: string }[] = [
  { chave: 'tipo', rotulo: 'Quarto' },
  { chave: 'hospedes', rotulo: 'Quem fica' },
];
export const nomeDoQuarto = (tipo: string) => TIPOS_DE_QUARTO.find((t) => t.valor === tipo)?.texto ?? tipo;

const texto200 = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');

function linhas<T extends object>(colunas: { chave: keyof T }[], brutas: unknown): T[] {
  if (!Array.isArray(brutas)) return [];
  return brutas
    .map((b) => Object.fromEntries(colunas.map((c) => [c.chave, texto200((b as Record<string, unknown>)?.[c.chave as string])])) as T)
    .filter((l) => colunas.some((c) => (l as Record<string, string>)[c.chave as string]));
}

/** Valida a lista de voos do show. Devolve o JSON gravado, ou null se não sobrou linha. */
export function validarVoos(brutas: unknown): string | null {
  const v = linhas<Voo>(COLUNAS_VOO, brutas);
  for (const l of v) {
    if (l.cartao && !/^https:\/\/\S+$/i.test(l.cartao)) throw new Error('Cartão de embarque: use um link que comece com https://.');
  }
  return v.length ? JSON.stringify(v) : null;
}

export function validarQuartos(brutas: unknown): string | null {
  const q = linhas<Quarto>(COLUNAS_QUARTO, brutas);
  for (const l of q) {
    if (!TIPOS_DE_QUARTO.some((t) => t.valor === l.tipo)) throw new Error('Quarto: escolha uma das opções (single, duplo, triplo ou quádruplo).');
  }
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
export const lerVoos = (valor: string | null | undefined): Voo[] => linhas<Voo>(COLUNAS_VOO, lerJson(valor));
export const lerQuartos = (valor: string | null | undefined): Quarto[] => linhas<Quarto>(COLUNAS_QUARTO, lerJson(valor));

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

const ERRO_TELEFONE = 'Telefone inválido: informe DDD + número. Ex.: (11) 98765-4321.';

/** Normaliza para 55 + DDD + número. Vazio: null. */
export function normalizarTelefone(texto: string | null | undefined): string | null {
  let d = (texto ?? '').replace(/\D/g, '');
  if (!d) return null;
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  else if (d.startsWith('0')) d = d.replace(/^0+/, '');
  if (!/^[1-9]{2}\d{8,9}$/.test(d)) throw new Error(ERRO_TELEFONE);
  return `55${d}`;
}

export function formatarTelefone(t: string): string {
  const d = t.startsWith('55') ? t.slice(2) : t;
  const ddd = d.slice(0, 2);
  const n = d.slice(2);
  return n.length === 9 ? `(${ddd}) ${n.slice(0, 5)}-${n.slice(5)}` : `(${ddd}) ${n.slice(0, 4)}-${n.slice(4)}`;
}

export const linkWhatsApp = (telefone: string) => `https://wa.me/${telefone}`;
export const linkWaze = (endereco: string) => `https://waze.com/ul?q=${encodeURIComponent(endereco)}&navigate=yes`;

/** Site digitado sem "https://" vira link. */
export const linkSite = (site: string) => (/^https?:\/\//i.test(site) ? site : `https://${site}`);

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
    ? [`Quartos (${m.quartos.length}):`, ...m.quartos.map((q) => `- ${nomeDoQuarto(q.tipo)}: ${q.hospedes || falta}`)]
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
