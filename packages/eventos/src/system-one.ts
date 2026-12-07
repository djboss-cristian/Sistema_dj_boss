/**
 * Importação de shows exportados do System One (arquivo .xlsx ou .csv), com prévia.
 *
 * - A prévia não grava nada. A confirmação refaz a prévia dentro da transação e grava só novos e atualizações.
 * - Dados de contato da agência (telefone, e-mail, documento, responsável, endereço) nunca são lidos:
 *   as colunas são removidas antes de qualquer outra coisa.
 * - Repetido = mesmo código do System One; sem código, mesma data, mesma cidade e nome parecido.
 * - Repetidos anteriores ao corte não são alterados. Shows novos anteriores ao corte entram como
 *   histórico, sem cachê nem comissão no financeiro.
 * - Sinal já pago (coluna opcional): no show novo confirmado, vira a parcela 1, marcada como recebida
 *   antes do controle (fica no show, fora do caixa); o resto do cachê vira a parcela 2, no dia do show.
 * - Ajuda de custo (coluna opcional): "Cachê" é sempre o valor total e a ajuda fica dentro dele. A exceção
 *   é com a coluna "Valor total": aí "Cachê" é o artístico e a ajuda é o total menos o cachê.
 *   Célula de ajuda em branco não mexe na ajuda do show.
 * - Só o administrador importa.
 */
import { asc, desc, sql } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { evento, importacaoSystemOne, lancamento } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, type Acesso } from '@djboss/core';
import { formatarReais, hojeEmSaoPaulo } from '@djboss/financeiro';
import { atualizarEventoImportado, inserirEventoImportado, type EdicaoEvento } from './eventos';
import { NOMES_STATUS, type StatusEvento } from './regras';

/** Repetidos a partir desta data são atualizados; antes dela, ficam como estão (pendência do dono). */
export const CORTE_SYSTEM_ONE = '2026-11-01';
export const LIMITE_LINHAS_SYSTEM_ONE = 2000;
/** Cidade usada quando reserva, data bloqueada ou cancelamento vem sem cidade. */
export const CIDADE_A_DEFINIR = 'A definir';

export const CAMPOS_SYSTEM_ONE = [
  { campo: 'codigo', rotulo: 'Código do show', obrigatorio: false },
  { campo: 'data', rotulo: 'Data', obrigatorio: true },
  { campo: 'nome', rotulo: 'Nome do show', obrigatorio: true },
  { campo: 'cidade', rotulo: 'Cidade', obrigatorio: true },
  { campo: 'uf', rotulo: 'UF', obrigatorio: false },
  { campo: 'local', rotulo: 'Casa ou local', obrigatorio: false },
  { campo: 'contratante', rotulo: 'Contratante (só o nome)', obrigatorio: false },
  { campo: 'status', rotulo: 'Status', obrigatorio: true },
  // "Valor total" antes do cachê: a sugestão de "Valor ..." para o cachê não pode pegar a coluna do total.
  { campo: 'total', rotulo: 'Valor total (cachê + ajuda)', obrigatorio: false },
  { campo: 'cache', rotulo: 'Cachê', obrigatorio: false },
  { campo: 'ajuda', rotulo: 'Ajuda de custo', obrigatorio: false },
  { campo: 'sinal', rotulo: 'Sinal já pago', obrigatorio: false },
  { campo: 'inicio', rotulo: 'Horário de início', obrigatorio: false },
] as const;

export type CampoSystemOne = (typeof CAMPOS_SYSTEM_ONE)[number]['campo'];
/** Índice da coluna (na tabela já sem as colunas de contato) para cada campo, ou null. */
export type MapaColunas = Record<CampoSystemOne, number | null>;

// ---------------------------------------------------------------------------
// Colunas
// ---------------------------------------------------------------------------

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Cabeçalhos com dados de contato da agência: nunca importados. */
const CONTATO = /(telefone|fone|celular|whats|zap|e ?mail|cpf|cnpj|documento|\brg\b|responsavel|contato|endereco|instagram|insta\b)/;

export const ehColunaDeContato = (cabecalho: string) => CONTATO.test(normalizar(cabecalho));

/** Remove as colunas de contato (cabeçalho e dados). É a primeira coisa feita com o arquivo. */
export function reduzirTabela(tabela: string[][]): string[][] {
  const cab = tabela[0] ?? [];
  const manter = cab.map((h, i) => (ehColunaDeContato(h) ? -1 : i)).filter((i) => i >= 0);
  return tabela.map((l) => manter.map((i) => (l[i] ?? '').trim()));
}

/** Nomes de colunas ignoradas por serem de contato (para avisar na tela). */
export function colunasIgnoradas(tabela: string[][]): string[] {
  return (tabela[0] ?? []).filter(ehColunaDeContato);
}

const PADROES: Record<CampoSystemOne, RegExp> = {
  codigo: /^(codigo|cod|id|n[o]? ?(do )?(show|evento)|numero)\b/,
  data: /^(data|dia)\b/,
  nome: /^(evento|show|nome|titulo|atracao)\b/,
  cidade: /^(cidade|municipio)\b/,
  uf: /^(uf|estado)$/,
  local: /^(local|casa|espaco|venue)\b/,
  contratante: /^(contratante|cliente|empresa)\b/,
  status: /^(status|situacao)\b/,
  total: /^(valor )?total\b/,
  cache: /^(cache|valor|cachet)\b/,
  ajuda: /^ajuda\b/,
  sinal: /^(sinal|entrada|adiantamento)\b/,
  inicio: /^(inicio|horario|hora)\b/,
};

/** Sugere as colunas pelo cabeçalho; nomes salvos da importação anterior têm preferência. */
export function sugerirColunas(cabecalho: string[], salvas: Partial<Record<CampoSystemOne, string>> = {}): MapaColunas {
  const cab = cabecalho.map(normalizar);
  const usadas = new Set<number>();
  const mapa = {} as MapaColunas;
  for (const { campo } of CAMPOS_SYSTEM_ONE) {
    const salvo = salvas[campo] ? cab.indexOf(normalizar(salvas[campo]!)) : -1;
    const i = salvo >= 0 ? salvo : cab.findIndex((h, j) => !usadas.has(j) && PADROES[campo].test(h));
    mapa[campo] = i >= 0 ? i : null;
    if (i >= 0) usadas.add(i);
  }
  return mapa;
}

/** Nomes das colunas escolhidas, para lembrar na próxima importação. */
export function nomesDasColunas(cabecalho: string[], mapa: MapaColunas): Partial<Record<CampoSystemOne, string>> {
  const r: Partial<Record<CampoSystemOne, string>> = {};
  for (const { campo } of CAMPOS_SYSTEM_ONE) {
    const i = mapa[campo];
    if (i != null && cabecalho[i]) r[campo] = cabecalho[i];
  }
  return r;
}

function conferirMapa(cabecalho: string[], mapa: MapaColunas) {
  for (const { campo, rotulo, obrigatorio } of CAMPOS_SYSTEM_ONE) {
    const i = mapa[campo];
    if (i == null) {
      if (obrigatorio) throw new Error(`Escolha a coluna de ${rotulo}.`);
      continue;
    }
    if (!Number.isInteger(i) || i < 0 || i >= cabecalho.length) throw new Error(`Coluna de ${rotulo} inválida. Escolha de novo.`);
  }
}

// ---------------------------------------------------------------------------
// Células
// ---------------------------------------------------------------------------

const dataValida = (a: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const iso = (a: number, m: number, d: number) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** dd/mm/aaaa, dd/mm/aa, aaaa-mm-dd ou número de série do Excel. Inválida: null. */
export function lerData(texto: string): string | null {
  const t = texto.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) {
    const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return dataValida(a, mes, d) ? iso(a, mes, d) : null;
  }
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t);
  if (m) {
    const d = Number(m[1]);
    const mes = Number(m[2]);
    const a = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return dataValida(a, mes, d) ? iso(a, mes, d) : null;
  }
  if (/^\d{5}$/.test(t)) {
    const n = Number(t);
    if (n < 20000 || n > 80000) return null;
    const dt = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  return null;
}

/** Valor em reais → centavos inteiros. Vazio: null. "12.000" é doze mil; "12000.5" vem da planilha. */
export function lerValor(texto: string): number | null {
  const t = texto.replace(/R\$/i, '').replace(/\s/g, '');
  if (!t) return null;
  let inteiro: string;
  let decimal = '';
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) || /^\d+(,\d{1,2})?$/.test(t)) {
    [inteiro, decimal = ''] = t.replace(/\./g, '').split(',') as [string, string?];
  } else if (/^\d+\.\d{1,2}$/.test(t)) {
    [inteiro, decimal = ''] = t.split('.') as [string, string?];
  } else {
    throw new Error(`Cachê inválido: "${texto.trim()}".`);
  }
  const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
  if (!Number.isSafeInteger(centavos) || centavos <= 0) throw new Error(`Cachê inválido: "${texto.trim()}".`);
  return centavos;
}

/** Ajuda de custo: como `lerValor`, mas "0" ou "0,00" valem zero (show sem ajuda). */
function lerValorOuZero(texto: string): number {
  if (/^\s*(R\$)?\s*0+([.,]0{1,2})?\s*$/i.test(texto)) return 0;
  try {
    return lerValor(texto) ?? 0;
  } catch {
    throw new Error(`Ajuda de custo inválida: "${texto.trim()}".`);
  }
}

/** Status escrito de vários jeitos → verde, amarelo ou cinza. Desconhecido: null. */
export function lerStatus(texto: string): StatusEvento | null {
  const t = normalizar(texto);
  if (!t) return null;
  if (/cancel|desmarc|suspens/.test(t)) return 'cinza';
  // "Blocked"/"Bloqueado" no System One é data segurada para o artista: vale como reserva (pendência do dono).
  if (/(reserv|opcao|pre |pendent|aguard|proposta|negocia|hold|block|bloque)/.test(`${t} `)) return 'amarelo';
  if (/(confirm|fechad|realiz|vendid|contratad|ok\b)/.test(t)) return 'verde';
  return null;
}

function lerHora(texto: string): string | null {
  const m = /^(\d{1,2})[:h](\d{2})?/i.exec(texto.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? '0');
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Prévia
// ---------------------------------------------------------------------------

export interface ShowLido {
  codigo: string | null;
  data: string;
  nome: string;
  cidade: string;
  uf: string | null;
  local: string | null;
  contratante: string | null;
  status: StatusEvento;
  /** Valor total da data (cachê artístico + ajuda de custo). */
  cacheCentavos: number | null;
  /** Ajuda de custo lida. null: célula em branco ou sem coluna (não mexe na ajuda do show existente). */
  ajudaCustoCentavos: number | null;
  /** Sinal já pago (só show novo confirmado usa). */
  sinalCentavos: number | null;
  inicio: string | null;
}

export type SituacaoSystemOne = 'novo' | 'atualiza' | 'igual' | 'antes_do_corte' | 'erro';

export interface LinhaPreviaSystemOne {
  /** Número da linha no arquivo (1 = cabeçalho). */
  linha: number;
  situacao: SituacaoSystemOne;
  show: ShowLido | null;
  /** Novo anterior ao corte: entra só como histórico, sem financeiro. */
  historico: boolean;
  eventoId: string | null;
  mudancas: { campo: string; de: string; para: string }[] | null;
  motivo: string | null;
}

export interface PreviaSystemOne {
  colunas: string[];
  linhas: LinhaPreviaSystemOne[];
}

type Existente = typeof evento.$inferSelect & { temRecebimento: boolean };
type Acao =
  | { tipo: 'novo'; show: ShowLido }
  | { tipo: 'atualiza'; eventoId: string; dados: EdicaoEvento & { systemOneId?: string | null } }
  | { tipo: 'nada' };

function exigirAdministrador(a: Acesso) {
  if (!ehAdministrador(a)) throw new AcessoNegado();
}

function lerLinha(l: string[], mapa: MapaColunas): ShowLido {
  const v = (campo: CampoSystemOne) => {
    const i = mapa[campo];
    return i == null ? '' : (l[i] ?? '').trim();
  };
  const data = lerData(v('data'));
  if (!data) throw new Error(v('data') ? `Data inválida: "${v('data')}".` : 'Linha sem data.');
  const nome = v('nome');
  if (!nome) throw new Error('Linha sem nome do show.');
  const status = lerStatus(v('status'));
  if (!status) throw new Error(`Status "${v('status')}" não reconhecido. Use confirmado, reserva ou cancelado.`);
  // Data bloqueada ou reserva ainda sem cidade entra como "A definir"; show confirmado precisa da cidade.
  const cidade = v('cidade') || (status === 'verde' ? '' : CIDADE_A_DEFINIR);
  if (!cidade) throw new Error('Linha sem cidade.');
  const cache = lerValor(v('cache'));
  let total: number | null;
  try {
    total = lerValor(v('total'));
  } catch {
    throw new Error(`Valor total inválido: "${v('total')}".`);
  }
  const ajudaLida = v('ajuda') ? lerValorOuZero(v('ajuda')) : null;
  let cacheCentavos: number | null;
  let ajudaCustoCentavos: number | null;
  if (total != null && cache != null) {
    // Com "Valor total", o cachê é o artístico: a ajuda é a diferença (e a coluna de ajuda, se vier, precisa bater).
    if (cache > total) throw new Error('O cachê é maior que o valor total.');
    ajudaCustoCentavos = total - cache;
    if (ajudaLida != null && ajudaLida !== ajudaCustoCentavos) throw new Error('A ajuda de custo não bate com o valor total menos o cachê.');
    cacheCentavos = total;
  } else {
    // Sem "Valor total", o cachê já é o valor total; a ajuda fica dentro dele.
    cacheCentavos = total ?? cache;
    ajudaCustoCentavos = ajudaLida;
  }
  if (status === 'verde' && cacheCentavos == null) throw new Error('Show confirmado precisa do cachê.');
  const ajuda = ajudaCustoCentavos ?? 0;
  if (ajuda > 0 && cacheCentavos == null) throw new Error('Informe o cachê junto com a ajuda de custo.');
  if (ajuda > 0 && ajuda >= cacheCentavos!) throw new Error('A ajuda de custo precisa ser menor que o valor total.');
  let sinalCentavos: number | null;
  try {
    sinalCentavos = lerValor(v('sinal'));
  } catch {
    throw new Error(`Sinal inválido: "${v('sinal')}".`);
  }
  if (sinalCentavos != null && (cacheCentavos == null || sinalCentavos >= cacheCentavos)) {
    throw new Error('O sinal precisa ser menor que o cachê.');
  }
  // Com sinal, a ajuda vai na parcela 2 (o resto): o resto precisa ser maior que a ajuda.
  if (sinalCentavos != null && ajuda > 0 && cacheCentavos! - sinalCentavos <= ajuda) {
    throw new Error('O valor depois do sinal precisa ser maior que a ajuda de custo.');
  }
  let uf = v('uf').toUpperCase();
  let cidadeFinal = cidade;
  // Show fora do Brasil: o System One põe o país na coluna UF ("Paraguai"). O país vai junto da cidade.
  if (uf && !/^[A-Z]{2}$/.test(uf) && /^\p{L}[\p{L} ]{2,}$/u.test(v('uf'))) {
    cidadeFinal = `${cidade} (${v('uf')})`;
    uf = '';
  }
  if (uf && !/^[A-Z]{2}$/.test(uf)) throw new Error(`UF inválida: "${v('uf')}". Use 2 letras.`);
  return {
    codigo: v('codigo') || null,
    data,
    nome,
    cidade: cidadeFinal,
    uf: uf || null,
    local: v('local') || null,
    contratante: v('contratante') || null,
    status,
    cacheCentavos,
    ajudaCustoCentavos,
    sinalCentavos,
    inicio: lerHora(v('inicio')),
  };
}

/** Nome parecido: igual, um contém o outro, ou metade das palavras em comum. */
function nomeParecido(a: string, b: string) {
  const x = normalizar(a);
  const y = normalizar(b);
  if (x === y) return true;
  if (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x))) return true;
  const px = new Set(x.split(' ').filter((p) => p.length > 2));
  const py = new Set(y.split(' ').filter((p) => p.length > 2));
  const comuns = [...px].filter((p) => py.has(p)).length;
  return comuns > 0 && comuns / Math.max(px.size, py.size) >= 0.5;
}

const brData = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const ou = (t: string | null | undefined) => t || '—';

/** O que muda no show existente (só colunas escolhidas e células preenchidas; vazio não apaga). */
function diferencas(e: Existente, s: ShowLido, mapa: MapaColunas, porCodigo: boolean) {
  const dados: EdicaoEvento & { systemOneId?: string | null } = {};
  const mudancas: { campo: string; de: string; para: string }[] = [];
  const mudar = <K extends keyof typeof dados>(campo: string, chave: K, de: string, para: string, valor: (typeof dados)[K]) => {
    dados[chave] = valor;
    mudancas.push({ campo, de, para });
  };
  if (s.codigo && e.systemOneId !== s.codigo) mudar('Código do System One', 'systemOneId', ou(e.systemOneId), s.codigo, s.codigo);
  if (porCodigo) {
    if (e.nome !== s.nome) mudar('Nome', 'nome', e.nome, s.nome, s.nome);
    if (e.data !== s.data) mudar('Data', 'data', brData(e.data), brData(s.data), s.data);
  }
  if (normalizar(e.cidade) !== normalizar(s.cidade)) mudar('Cidade', 'cidade', e.cidade, s.cidade, s.cidade);
  if (mapa.uf != null && s.uf && e.uf !== s.uf) mudar('UF', 'uf', ou(e.uf), s.uf, s.uf);
  if (mapa.local != null && s.local && e.local !== s.local) mudar('Local', 'local', ou(e.local), s.local, s.local);
  if (mapa.contratante != null && s.contratante && e.contratante !== s.contratante && !e.clienteId) {
    mudar('Contratante', 'contratante', ou(e.contratante), s.contratante, s.contratante);
  }
  if (mapa.inicio != null && s.inicio && e.inicio !== s.inicio) mudar('Início', 'inicio', ou(e.inicio), s.inicio, s.inicio);
  const temValor = mapa.cache != null || mapa.total != null;
  const comAjuda = mapa.ajuda != null || mapa.total != null;
  if (temValor && s.cacheCentavos != null && e.cacheCentavos !== s.cacheCentavos) {
    const de = e.cacheCentavos == null ? '—' : formatarReais(e.cacheCentavos);
    mudar(comAjuda ? 'Valor total' : 'Cachê', 'cacheCentavos', de, formatarReais(s.cacheCentavos), s.cacheCentavos);
  }
  // A ajuda só muda com valor lido (célula em branco não mexe) e com o valor do show lido.
  if (comAjuda && s.cacheCentavos != null && s.ajudaCustoCentavos != null && e.ajudaCustoCentavos !== s.ajudaCustoCentavos) {
    mudar('Ajuda de custo', 'ajudaCustoCentavos', formatarReais(e.ajudaCustoCentavos), formatarReais(s.ajudaCustoCentavos), s.ajudaCustoCentavos);
  }
  if (e.status !== s.status) {
    mudar('Status', 'status', NOMES_STATUS[e.status], NOMES_STATUS[s.status], s.status);
    if (s.status === 'amarelo') dados.prazoReserva = e.prazoReserva ?? s.data;
    if (s.status === 'cinza') dados.motivoCancelamento = 'Cancelado no System One.';
  }
  return { dados, mudancas };
}

async function carregarExistentes(db: Db): Promise<Existente[]> {
  const eventos = await db.select().from(evento).orderBy(asc(evento.criadoEm));
  const pagos = await db
    .selectDistinct({ id: lancamento.eventoId })
    .from(lancamento)
    .where(sql`${lancamento.origemEvento} is not null and ${lancamento.status} = 'pago'`);
  const comRecebimento = new Set(pagos.map((p) => p.id));
  return eventos.map((e) => ({ ...e, temRecebimento: comRecebimento.has(e.id) }));
}

async function montarPrevia(db: Db, tabelaBruta: string[][], mapa: MapaColunas): Promise<{ previa: PreviaSystemOne; acoes: Acao[] }> {
  const tabela = reduzirTabela(tabelaBruta);
  const [cabecalho = [], ...dados] = tabela;
  if (!dados.length) throw new Error('O arquivo não tem nenhuma linha de show.');
  if (dados.length > LIMITE_LINHAS_SYSTEM_ONE) throw new Error(`No máximo ${LIMITE_LINHAS_SYSTEM_ONE} linhas por vez. Divida o arquivo.`);
  conferirMapa(cabecalho, mapa);

  const existentes = await carregarExistentes(db);
  const porCodigo = new Map(existentes.filter((e) => e.systemOneId).map((e) => [e.systemOneId!, e]));
  const usados = new Set<string>();
  const codigosNoArquivo = new Set<string>();
  const linhas: LinhaPreviaSystemOne[] = [];
  const acoes: Acao[] = [];

  dados.forEach((l, i) => {
    const base: LinhaPreviaSystemOne = { linha: i + 2, situacao: 'erro', show: null, historico: false, eventoId: null, mudancas: null, motivo: null };
    const registrar = (linha: LinhaPreviaSystemOne, acao: Acao) => {
      linhas.push(linha);
      acoes.push(acao);
    };
    let show: ShowLido;
    try {
      show = lerLinha(l, mapa);
    } catch (e) {
      return registrar({ ...base, motivo: (e as Error).message }, { tipo: 'nada' });
    }
    base.show = show;
    if (show.codigo) {
      if (codigosNoArquivo.has(show.codigo)) return registrar({ ...base, motivo: 'Código repetido na planilha.' }, { tipo: 'nada' });
      codigosNoArquivo.add(show.codigo);
    }

    let achado = show.codigo ? porCodigo.get(show.codigo) : undefined;
    const peloCodigo = Boolean(achado);
    achado ??= existentes.find(
      (e) =>
        (!show.codigo || !e.systemOneId) &&
        !e.apagadoEm &&
        e.data === show.data &&
        normalizar(e.cidade) === normalizar(show.cidade) &&
        nomeParecido(e.nome, show.nome),
    );

    if (!achado) {
      return registrar({ ...base, situacao: 'novo', historico: show.data < CORTE_SYSTEM_ONE }, { tipo: 'novo', show });
    }
    // O código do System One é único: o show na lixeira trava a linha até ser restaurado ou apagado para sempre.
    if (achado.apagadoEm) {
      return registrar(
        { ...base, eventoId: achado.id, motivo: 'Este show está na lixeira. Restaure ou apague para sempre antes de importar de novo.' },
        { tipo: 'nada' },
      );
    }
    if (usados.has(achado.id)) {
      return registrar({ ...base, eventoId: achado.id, motivo: 'Show repetido na planilha.' }, { tipo: 'nada' });
    }
    usados.add(achado.id);
    if (achado.data < CORTE_SYSTEM_ONE) {
      return registrar(
        { ...base, situacao: 'antes_do_corte', eventoId: achado.id, motivo: 'Já está no sistema e é anterior a 01/11/2026: não é alterado.' },
        { tipo: 'nada' },
      );
    }
    const { dados: d, mudancas } = diferencas(achado, show, mapa, peloCodigo);
    if (!mudancas.length) return registrar({ ...base, situacao: 'igual', eventoId: achado.id }, { tipo: 'nada' });
    // A ajuda que fica no show precisa caber no valor total que fica (senão a gravação falharia).
    const totalFinal = d.cacheCentavos !== undefined ? d.cacheCentavos : achado.cacheCentavos;
    const ajudaFinal = d.ajudaCustoCentavos ?? achado.ajudaCustoCentavos;
    if (ajudaFinal > 0 && (totalFinal == null || ajudaFinal >= totalFinal)) {
      return registrar(
        { ...base, eventoId: achado.id, mudancas, motivo: 'A ajuda de custo do show ficaria maior que o valor total. Corrija no arquivo ou no show.' },
        { tipo: 'nada' },
      );
    }
    if (
      achado.temRecebimento &&
      (d.cacheCentavos !== undefined || d.ajudaCustoCentavos !== undefined || d.data !== undefined || d.status !== undefined)
    ) {
      return registrar(
        {
          ...base,
          eventoId: achado.id,
          mudancas,
          motivo: 'Este show já tem recebimento registrado. Mude cachê, data ou status direto no sistema, depois de cancelar o recebimento.',
        },
        { tipo: 'nada' },
      );
    }
    registrar({ ...base, situacao: 'atualiza', eventoId: achado.id, mudancas }, { tipo: 'atualiza', eventoId: achado.id, dados: d });
  });

  return { previa: { colunas: cabecalho, linhas }, acoes };
}

/** Prévia da importação. Não grava nada. */
export async function previaSystemOne(db: Db, a: Acesso, tabela: string[][], mapa: MapaColunas): Promise<PreviaSystemOne> {
  exigirAdministrador(a);
  return (await montarPrevia(db, tabela, mapa)).previa;
}

/**
 * Grava a importação: refaz a prévia dentro da transação (com trava, para dois envios
 * ao mesmo tempo não duplicarem) e aplica só novos e atualizações.
 */
export async function importarSystemOne(
  db: Db,
  a: Acesso,
  o: { nomeArquivo: string; tabela: string[][]; mapa: MapaColunas; hoje?: string },
): Promise<{ criados: number; atualizados: number; ignorados: number }> {
  exigirAdministrador(a);
  const hoje = o.hoje ?? hojeEmSaoPaulo();
  const nomeArquivo = o.nomeArquivo.trim().slice(0, 200) || 'arquivo';
  return executarComo(db, a.usuarioId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('importacao_system_one'))`);
    const { acoes } = await montarPrevia(tx, o.tabela, o.mapa);
    let criados = 0;
    let atualizados = 0;
    for (const acao of acoes) {
      if (acao.tipo === 'novo') {
        const s = acao.show;
        await inserirEventoImportado(
          tx,
          a,
          {
            nome: s.nome,
            data: s.data,
            inicio: s.inicio,
            cidade: s.cidade,
            uf: s.uf,
            local: s.local,
            contratante: s.contratante,
            cacheCentavos: s.cacheCentavos,
            ajudaCustoCentavos: s.ajudaCustoCentavos ?? 0,
            status: s.status,
            prazoReserva: s.status === 'amarelo' ? s.data : null,
            motivoCancelamento: s.status === 'cinza' ? 'Cancelado no System One.' : null,
          },
          {
            systemOneId: s.codigo,
            semFinanceiro: s.data < CORTE_SYSTEM_ONE,
            ...(s.sinalCentavos != null && s.status === 'verde' && { sinal: { valorCentavos: s.sinalCentavos, hoje } }),
          },
        );
        criados++;
      } else if (acao.tipo === 'atualiza') {
        await atualizarEventoImportado(tx, a, acao.eventoId, acao.dados);
        atualizados++;
      }
    }
    const ignorados = acoes.length - criados - atualizados;
    await tx.insert(importacaoSystemOne).values({ nomeArquivo, criados, atualizados, ignorados, importadoPor: a.usuarioId });
    return { criados, atualizados, ignorados };
  });
}

/** Últimas importações (para a tela). */
export async function importacoesSystemOne(db: Db, a: Acesso, limite = 10) {
  exigirAdministrador(a);
  return db
    .select()
    .from(importacaoSystemOne)
    .orderBy(desc(importacaoSystemOne.importadoEm))
    .limit(limite);
}
