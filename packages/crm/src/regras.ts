/** Regras puras do CRM: CNPJ, completude do cadastro, faixas de capacidade e importação de planilha. */
import { normalizarTelefone } from '@djboss/core';

// ---------------------------------------------------------------------------
// CNPJ
// ---------------------------------------------------------------------------

const ERRO_CNPJ = 'CNPJ inválido: confira os 14 números.';

function digitoCnpj(base: string): number {
  const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const soma = [...base].reduce((s, d, i) => s + Number(d) * pesos[i]!, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Só os 14 números, com o dígito verificador conferido. Vazio: null. */
export function limparCnpj(texto: string | null | undefined): string | null {
  const d = (texto ?? '').replace(/\D/g, '');
  if (!d) return null;
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) throw new Error(ERRO_CNPJ);
  if (digitoCnpj(d.slice(0, 12)) !== Number(d[12]) || digitoCnpj(d.slice(0, 13)) !== Number(d[13])) throw new Error(ERRO_CNPJ);
  return d;
}

export const formatarCnpj = (d: string) => `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;

// ---------------------------------------------------------------------------
// Cadastro
// ---------------------------------------------------------------------------

export const DIAS_SEMANA = [
  { valor: 'seg', texto: 'Segunda' },
  { valor: 'ter', texto: 'Terça' },
  { valor: 'qua', texto: 'Quarta' },
  { valor: 'qui', texto: 'Quinta' },
  { valor: 'sex', texto: 'Sexta' },
  { valor: 'sab', texto: 'Sábado' },
  { valor: 'dom', texto: 'Domingo' },
] as const;
export type DiaSemana = (typeof DIAS_SEMANA)[number]['valor'];

/** Grupos de etiquetas do CRM (crm.md). Etiquetas sem grupo são do financeiro ou livres. */
export const GRUPOS_ETIQUETA = [
  { valor: 'tipo_evento', texto: 'Tipo de evento' },
  { valor: 'regiao', texto: 'Região e grupo de rota' },
  { valor: 'pagamento', texto: 'Pagamento' },
  { valor: 'origem', texto: 'Origem' },
  { valor: 'temperatura', texto: 'Temperatura' },
  { valor: 'estagio', texto: 'Estágio' },
  { valor: 'livre', texto: 'Outras' },
] as const;
export type GrupoEtiqueta = (typeof GRUPOS_ETIQUETA)[number]['valor'];

/** Faixas de capacidade da especificação. */
export function faixaDeCapacidade(capacidade: number | null | undefined): string | null {
  if (!capacidade) return null;
  if (capacidade <= 300) return 'Até 300';
  if (capacidade <= 800) return '300 a 800';
  if (capacidade <= 2000) return '800 a 2.000';
  return 'Acima de 2.000';
}

export interface DadosCompletude {
  nome: string;
  tipoPessoa: string | null;
  cnpj: string | null;
  endereco: string | null;
  cidade: string | null;
  uf: string | null;
  capacidade: number | null;
  diasFuncionamento: string[];
}

/**
 * "60% do cadastro": cada item conta igual. CNPJ só vale para pessoa jurídica
 * (ou tipo ainda não informado).
 */
export function completude(
  c: DadosCompletude,
  contatos: { responsavel: string | null; whatsapp: string | null; email: string | null }[],
  gruposDeEtiqueta: string[],
): { percentual: number; faltam: string[] } {
  const itens: [string, boolean][] = [
    ['Nome', !!c.nome.trim()],
    ['Tipo (pessoa física ou jurídica)', !!c.tipoPessoa],
    ...(c.tipoPessoa === 'pf' ? [] : ([['CNPJ', !!c.cnpj]] as [string, boolean][])),
    ['Endereço', !!c.endereco?.trim()],
    ['Cidade e UF', !!c.cidade?.trim() && !!c.uf],
    ['Capacidade', !!c.capacidade],
    ['Dias de funcionamento', c.diasFuncionamento.length > 0],
    ['Responsável', contatos.some((x) => !!x.responsavel?.trim())],
    ['WhatsApp de um contato', contatos.some((x) => !!x.whatsapp)],
    ['Etiqueta de tipo de evento', gruposDeEtiqueta.includes('tipo_evento')],
  ];
  const feitos = itens.filter(([, ok]) => ok).length;
  return { percentual: Math.floor((feitos * 100) / itens.length), faltam: itens.filter(([, ok]) => !ok).map(([n]) => n) };
}

// ---------------------------------------------------------------------------
// Importação de planilha
// ---------------------------------------------------------------------------

/** CSV simples: separador ";" ou "," (o que aparecer primeiro no cabeçalho), aspas duplas e quebra CRLF. */
export function lerCsv(texto: string): string[][] {
  const limpo = texto.replace(/^﻿/, '');
  const primeira = limpo.split(/\r?\n/, 1)[0] ?? '';
  const sep = primeira.includes(';') ? ';' : ',';
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < limpo.length; i++) {
    const ch = limpo[i]!;
    if (aspas) {
      if (ch === '"' && limpo[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) {
      linha.push(campo);
      campo = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && limpo[i + 1] === '\n') i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += ch;
  }
  if (campo || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((c) => c.trim()));
}

const normalizarCabecalho = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

export interface LinhaImportacao {
  /** Número da linha na planilha (1 = cabeçalho). */
  linha: number;
  nome: string;
  telefone: string | null;
  cnpj: string | null;
  situacao: 'novo' | 'duplicado' | 'erro';
  motivo?: string;
}

export interface PreviaImportacao {
  colunas: { nome: number; telefone: number | null; cnpj: number | null };
  linhas: LinhaImportacao[];
}

/**
 * Prévia da importação: acha as colunas pelo cabeçalho, normaliza telefone e CNPJ e marca
 * duplicados (já cadastrados ou repetidos na própria planilha) e linhas com erro.
 */
export function prepararImportacao(
  tabela: string[][],
  existentes: { telefones: Set<string>; cnpjs: Set<string> },
): PreviaImportacao {
  const [cabecalho, ...dados] = tabela;
  const cab = (cabecalho ?? []).map(normalizarCabecalho);
  const achar = (re: RegExp) => {
    const i = cab.findIndex((c) => re.test(c));
    return i < 0 ? null : i;
  };
  const nome = achar(/^(nome|razao|casa|cliente|contratante)/);
  if (nome == null) throw new Error('A planilha precisa de uma coluna "Nome" na primeira linha.');
  const colunas = { nome, telefone: achar(/(telefone|whats|celular|fone)/), cnpj: achar(/cnpj/) };

  const telefones = new Set(existentes.telefones);
  const cnpjs = new Set(existentes.cnpjs);
  const linhas = dados.map((l, i): LinhaImportacao => {
    const base: LinhaImportacao = { linha: i + 2, nome: (l[colunas.nome] ?? '').trim(), telefone: null, cnpj: null, situacao: 'novo' };
    if (!base.nome) return { ...base, situacao: 'erro', motivo: 'Linha sem nome.' };
    try {
      base.telefone = colunas.telefone == null ? null : normalizarTelefone(l[colunas.telefone]);
      base.cnpj = colunas.cnpj == null ? null : limparCnpj(l[colunas.cnpj]);
    } catch (e) {
      return { ...base, situacao: 'erro', motivo: (e as Error).message };
    }
    const dupTel = base.telefone && telefones.has(base.telefone);
    const dupCnpj = base.cnpj && cnpjs.has(base.cnpj);
    if (dupTel || dupCnpj) {
      const jaExistia = (base.telefone && existentes.telefones.has(base.telefone)) || (base.cnpj && existentes.cnpjs.has(base.cnpj));
      return {
        ...base,
        situacao: 'duplicado',
        motivo: `${dupTel ? 'Telefone' : 'CNPJ'} ${jaExistia ? 'já cadastrado no sistema' : 'repetido na planilha'}.`,
      };
    }
    if (base.telefone) telefones.add(base.telefone);
    if (base.cnpj) cnpjs.add(base.cnpj);
    return base;
  });
  return { colunas, linhas };
}
