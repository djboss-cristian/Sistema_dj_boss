/**
 * Regras puras da ficha de produção: campos de cada seção, telefone, botões de WhatsApp e Waze,
 * pendências, validade do link do grupo e minuta de hotel.
 */
import { somarDias } from '@djboss/financeiro';

export type TipoSecao = 'contatos' | 'apresentacao' | 'transporte' | 'hospedagem' | 'tecnica' | 'emergencia' | 'observacoes';
export type StatusCampo = 'confirmado' | 'pendente' | 'nao_se_aplica';

/** Ordem da producao.md. O cabeçalho vem do show e não é uma seção gravada. */
export const SECOES: { tipo: TipoSecao; titulo: string }[] = [
  { tipo: 'contatos', titulo: 'Contatos de produção' },
  { tipo: 'apresentacao', titulo: 'Apresentação' },
  { tipo: 'transporte', titulo: 'Transporte' },
  { tipo: 'hospedagem', titulo: 'Hospedagem' },
  { tipo: 'tecnica', titulo: 'Área técnica e camarim' },
  { tipo: 'emergencia', titulo: 'Emergência' },
  { tipo: 'observacoes', titulo: 'Observações e controle' },
];

export const NOMES_STATUS_CAMPO: Record<StatusCampo, string> = {
  confirmado: 'Confirmado',
  pendente: 'Pendente',
  nao_se_aplica: 'Não se aplica',
};

export type TipoCampo = 'texto' | 'texto_longo' | 'hora' | 'data' | 'endereco' | 'telefone' | 'site' | 'escolha';
export interface DefinicaoCampo {
  chave: string;
  rotulo: string;
  tipo: TipoCampo;
  opcoes?: { valor: string; texto: string }[];
  dica?: string;
}

export const CAMPOS: Record<TipoSecao, DefinicaoCampo[]> = {
  contatos: [],
  apresentacao: [
    { chave: 'horario_set', rotulo: 'Horário do set', tipo: 'hora' },
    { chave: 'local', rotulo: 'Local', tipo: 'texto' },
    { chave: 'endereco', rotulo: 'Endereço', tipo: 'endereco' },
    { chave: 'lineup', rotulo: 'Line-up com horários', tipo: 'texto_longo', dica: 'Uma atração por linha. Ex.: 22:00 Atração Exemplo' },
    { chave: 'passagem_som', rotulo: 'Passagem de som', tipo: 'texto', dica: 'Ex.: 17:00, no palco principal' },
  ],
  transporte: [
    {
      chave: 'tipo',
      rotulo: 'Tipo',
      tipo: 'escolha',
      opcoes: [
        { valor: 'aereo', texto: 'Aéreo' },
        { valor: 'onibus', texto: 'Ônibus' },
        { valor: 'van', texto: 'Van' },
        { valor: 'carro', texto: 'Carro' },
      ],
    },
    { chave: 'motorista', rotulo: 'Motorista', tipo: 'texto' },
    { chave: 'motorista_telefone', rotulo: 'Contato do motorista', tipo: 'telefone' },
    { chave: 'veiculo', rotulo: 'Veículo', tipo: 'texto' },
    { chave: 'cor', rotulo: 'Cor', tipo: 'texto' },
    { chave: 'placa', rotulo: 'Placa', tipo: 'texto' },
    { chave: 'confirmacao', rotulo: 'Confirmação antecipada', tipo: 'texto_longo', dica: 'Quem confirma, com quanto tempo de antecedência.' },
  ],
  hospedagem: [
    { chave: 'hotel', rotulo: 'Hotel', tipo: 'texto' },
    { chave: 'endereco', rotulo: 'Endereço', tipo: 'endereco' },
    { chave: 'telefone', rotulo: 'Telefone', tipo: 'telefone' },
    { chave: 'reserva', rotulo: 'Número da reserva', tipo: 'texto' },
    { chave: 'site', rotulo: 'Site', tipo: 'site' },
    { chave: 'alimentacao', rotulo: 'Alimentação', tipo: 'texto', dica: 'Ex.: café da manhã incluso' },
    { chave: 'entrada', rotulo: 'Entrada (check-in)', tipo: 'data' },
    { chave: 'saida', rotulo: 'Saída (check-out)', tipo: 'data' },
    { chave: 'chegada', rotulo: 'Horário de chegada', tipo: 'hora' },
    { chave: 'quartos', rotulo: 'Quartos', tipo: 'texto', dica: 'Ex.: 2 duplos e 1 single' },
    { chave: 'equipe', rotulo: 'Hospedagem da equipe', tipo: 'texto_longo', dica: 'Quem fica em qual quarto.' },
  ],
  tecnica: [
    { chave: 'necessidades', rotulo: 'Necessidades técnicas', tipo: 'texto_longo' },
    { chave: 'rider', rotulo: 'Rider técnico', tipo: 'texto', dica: 'Anexe o arquivo abaixo; aqui, a versão ou observação.' },
    { chave: 'camarim', rotulo: 'Camarim', tipo: 'texto_longo' },
  ],
  emergencia: [],
  observacoes: [],
};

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

export function contarPendentes(f: {
  campos: { status: StatusCampo }[];
  contatos: { status: StatusCampo; removido: boolean }[];
}): number {
  return (
    f.campos.filter((c) => c.status === 'pendente').length +
    f.contatos.filter((c) => !c.removido && c.status === 'pendente').length
  );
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
  quartos: string | null;
  alimentacao: string | null;
  hospedes: { nome: string; funcao: string }[];
}

/** Texto pronto para copiar e enviar ao hotel. Nunca leva valores. */
export function minutaHotel(m: DadosMinuta): string {
  const falta = 'a confirmar';
  const entrada = m.entrada ? dataBR(m.entrada) : falta;
  const hospedes = [{ nome: m.nomeDocumentos, funcao: 'artista' }, ...m.hospedes];
  const linhas = [
    `Pedido de reserva: ${m.hotel ?? `hotel ${falta}`}`,
    '',
    `Olá! Gostaríamos de solicitar a reserva abaixo para a equipe de ${m.nomeExibicao}, que se apresenta em ${m.show.cidade} no dia ${dataBR(m.show.data)} (${m.show.nome}).`,
    '',
    `Entrada (check-in): ${entrada}${m.chegada ? `, chegada prevista às ${m.chegada}` : ''}`,
    `Saída (check-out): ${m.saida ? dataBR(m.saida) : falta}`,
    `Quartos: ${m.quartos ?? falta}`,
    ...(m.alimentacao ? [`Alimentação: ${m.alimentacao}`] : []),
    '',
    `Hóspedes (${hospedes.length}):`,
    ...hospedes.map((h) => `- ${h.nome} (${h.funcao})`),
    '',
    `Responsável: ${m.nomeDocumentos}`,
    'Por favor, confirme a reserva e envie o número de confirmação.',
    '',
    'Obrigado!',
  ];
  return linhas.join('\n');
}
