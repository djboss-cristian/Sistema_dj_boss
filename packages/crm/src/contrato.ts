/**
 * Contrato a partir do modelo .docx do dono. O modelo usa campos entre chaves:
 * {contratante}, {data}, {cidade}, {valor}, {forma_de_pagamento} e {parcelas}.
 * Tudo aqui é puro (bytes entram, bytes saem); guardar o arquivo é com quem chama.
 */
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';

export const CAMPOS_CONTRATO = ['contratante', 'data', 'cidade', 'valor', 'forma_de_pagamento', 'parcelas'] as const;
export type CampoContrato = (typeof CAMPOS_CONTRATO)[number];

export type ValoresContrato = Record<CampoContrato, string> & {
  /** Para modelos que listam as parcelas em tabela: {#lista_parcelas}{numero} {valor} {vencimento}{/lista_parcelas}. */
  lista_parcelas: { numero: string; valor: string; vencimento: string }[];
};

export interface ModeloLido {
  /** Campos encontrados no modelo, na ordem em que aparecem. */
  campos: string[];
  /** Campos do sistema que o modelo não usa (o contrato sai sem eles). */
  faltando: CampoContrato[];
  /** Campos do modelo que o sistema não conhece (saem em branco). */
  desconhecidos: string[];
}

function abrir(bytes: Uint8Array): Docxtemplater {
  let zip: PizZip;
  try {
    zip = new PizZip(bytes);
  } catch {
    throw new Error('O arquivo não é um .docx válido. Salve o modelo no Word como .docx e envie de novo.');
  }
  try {
    return new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
  } catch (e) {
    const erros = (e as { properties?: { errors?: { properties?: { explanation?: string } }[] } }).properties?.errors;
    if (erros?.length) {
      const detalhe = erros.map((x) => x.properties?.explanation).filter(Boolean).join(' ');
      throw new Error(`O modelo tem um campo mal escrito (confira as chaves { }). ${detalhe}`.trim());
    }
    throw new Error('O arquivo não é um .docx válido. Salve o modelo no Word como .docx e envie de novo.');
  }
}

/** Confere o modelo e lista os campos. Recusa arquivo que não é .docx e campo mal escrito. */
export function lerModelo(bytes: Uint8Array): ModeloLido {
  const doc = abrir(bytes);
  const campos: string[] = [];
  for (const m of doc.getFullText().matchAll(/\{([^{}]+)\}/g)) {
    const nome = m[1]!.trim().replace(/^[#/^]/, '');
    if (nome && !campos.includes(nome)) campos.push(nome);
  }
  const conhecidos = new Set<string>([...CAMPOS_CONTRATO, 'lista_parcelas', 'numero', 'vencimento']);
  return {
    campos,
    faltando: CAMPOS_CONTRATO.filter((c) => !campos.includes(c)),
    desconhecidos: campos.filter((c) => !conhecidos.has(c)),
  };
}

/** Preenche o modelo. Campo sem valor sai em branco. */
export function preencherContrato(modelo: Uint8Array, valores: ValoresContrato): Uint8Array {
  const doc = abrir(modelo);
  doc.render(valores);
  return doc.getZip().generate({ type: 'uint8array', compression: 'DEFLATE' }) as Uint8Array;
}

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (iso: string) => iso.split('-').reverse().join('/');

/** Valores do contrato a partir do show e do contratante, já no formato do contrato. */
export function valoresDoContrato(d: {
  contratante: string;
  data: string;
  cidade: string;
  uf: string | null;
  cacheCentavos: number;
  parcelas: { vencimento: string; valorCentavos: number }[];
}): ValoresContrato {
  const lista = d.parcelas.map((p, i) => ({ numero: `${i + 1}ª`, valor: reais(p.valorCentavos), vencimento: dataBr(p.vencimento) }));
  return {
    contratante: d.contratante,
    data: dataBr(d.data),
    cidade: d.uf ? `${d.cidade}/${d.uf}` : d.cidade,
    valor: reais(d.cacheCentavos),
    forma_de_pagamento: lista.length ? `Parcelado em ${lista.length} vezes` : 'À vista',
    parcelas: lista.length
      ? lista.map((p) => `${p.numero} parcela: ${p.valor} em ${p.vencimento}`).join('; ') + '.'
      : `Parcela única de ${reais(d.cacheCentavos)}.`,
    lista_parcelas: lista,
  };
}
