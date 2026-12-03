/**
 * Leitura de extrato OFX (conta corrente ou cartão de crédito), no formato SGML (OFX 1.x)
 * ou XML (OFX 2.x). Alternativa para banco que não conecta pelo Open Finance (ex.: Viacredi).
 */
import type { TransacaoExterna } from './importacao';

export interface ExtratoOfx {
  tipo: 'conta' | 'cartao';
  /** Número da conta ou do cartão como o banco informa (pode vir mascarado). */
  identificacao: string | null;
  banco: string | null;
  transacoes: TransacaoExterna[];
}

const campo = (bloco: string, nome: string): string | null => {
  // SGML: <TAG>valor (sem fechamento) ou XML: <TAG>valor</TAG>
  const m = new RegExp(`<${nome}>\\s*([^<\\r\\n]*)`, 'i').exec(bloco);
  const v = m?.[1]?.trim();
  return v ? v : null;
};

/** 20260315120000[-3:BRT] → 2026-03-15 */
export function dataOfx(v: string | null): string | null {
  const m = v ? /^(\d{4})(\d{2})(\d{2})/.exec(v) : null;
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** "-1.234,56", "-1234.56", "1234" → centavos inteiros (com sinal). */
export function valorOfx(v: string | null): number | null {
  if (!v) return null;
  let t = v.replace(/\s/g, '');
  if (t.includes(',') && t.includes('.')) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (t.includes(',')) {
    t = t.replace(',', '.');
  }
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** "PARC 02/10", "2/10", "Parcela 3 de 12" → { numero, total } */
export function parcelaDaDescricao(descricao: string): { numero: number; total: number } | null {
  const m = /(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i.exec(descricao);
  if (!m) return null;
  const numero = Number(m[1]);
  const total = Number(m[2]);
  return numero >= 1 && total >= 2 && numero <= total && total <= 48 ? { numero, total } : null;
}

export function lerOfx(conteudo: string): ExtratoOfx {
  if (!/<OFX>/i.test(conteudo)) throw new Error('Este arquivo não parece um extrato OFX.');
  const tipo = /<CCSTMTRS>/i.test(conteudo) ? 'cartao' : 'conta';
  const identificacao = campo(conteudo, 'ACCTID');
  const banco = campo(conteudo, 'ORG') ?? campo(conteudo, 'BANKID');
  const blocos = conteudo.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]!);
  const transacoes: TransacaoExterna[] = [];
  for (const b of blocos) {
    const data = dataOfx(campo(b, 'DTPOSTED'));
    const valor = valorOfx(campo(b, 'TRNAMT'));
    if (!data || valor == null || valor === 0) continue;
    const descricao = [campo(b, 'NAME'), campo(b, 'MEMO')].filter(Boolean).join(' · ') || 'Movimento do banco';
    const fitid = campo(b, 'FITID') ?? `${data}|${valor}|${descricao}`;
    const parcela = parcelaDaDescricao(descricao);
    transacoes.push({
      idExterno: fitid,
      data,
      descricao,
      valorCentavos: valor,
      ehCartao: tipo === 'cartao',
      finalCartao: tipo === 'cartao' && identificacao ? identificacao.replace(/\D/g, '').slice(-4) || null : null,
      parcelaNumero: parcela?.numero ?? null,
      parcelaTotal: parcela?.total ?? null,
    });
  }
  return { tipo, identificacao, banco, transacoes };
}
