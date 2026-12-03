/**
 * Sicredi Empresas (API direta da conta PJ).
 * O Sicredi libera a API de extrato por contrato com a cooperativa; o endereço e o caminho do
 * extrato vêm no material entregue junto com as credenciais. Por isso tudo é configurável:
 *   SICREDI_CLIENT_ID, SICREDI_CLIENT_SECRET, SICREDI_TOKEN_URL, SICREDI_API_URL,
 *   SICREDI_EXTRATO_PATH (ex.: /extrato/v1/movimentacoes), SICREDI_COOPERATIVA, SICREDI_CONTA,
 *   SICREDI_CERT e SICREDI_KEY (se a cooperativa exigir certificado).
 * Enquanto não estiver configurado, use a importação de OFX.
 */
import type { TransacaoExterna } from '../importacao';
import { pem, requisitar } from './https-mtls';

const OBRIGATORIAS = ['SICREDI_CLIENT_ID', 'SICREDI_CLIENT_SECRET', 'SICREDI_TOKEN_URL', 'SICREDI_API_URL', 'SICREDI_EXTRATO_PATH'];

export function sicrediConfigurado(env: Record<string, string | undefined> = process.env): boolean {
  return OBRIGATORIAS.every((k) => Boolean(env[k]));
}

/** Aceita os nomes de campo mais comuns das APIs de extrato (data/valor/tipo/descrição). */
export function converterTransacaoSicredi(t: Record<string, unknown>): TransacaoExterna | null {
  const texto = (k: string[]) => k.map((x) => t[x]).find((v) => typeof v === 'string' && v.trim()) as string | undefined;
  const data = (texto(['dataLancamento', 'dataMovimento', 'data', 'date']) ?? '').slice(0, 10);
  const bruto = Number(t.valor ?? t.amount ?? t.valorLancamento);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !Number.isFinite(bruto) || bruto === 0) return null;
  const tipo = (texto(['tipo', 'tipoLancamento', 'natureza', 'creditDebitType']) ?? '').toUpperCase();
  const debito = bruto < 0 || tipo.startsWith('D');
  const centavos = Math.abs(Math.round(bruto * 100));
  const descricao = texto(['descricao', 'historico', 'description', 'complemento']) ?? 'Movimento Sicredi';
  return {
    idExterno: texto(['id', 'idLancamento', 'identificador', 'transactionId']) ?? `${data}|${debito ? 'D' : 'C'}|${centavos}|${descricao}`,
    data,
    descricao,
    valorCentavos: debito ? -centavos : centavos,
    ehCartao: false,
  };
}

export class ClienteSicrediPj {
  constructor(private readonly env: Record<string, string | undefined> = process.env) {
    if (!sicrediConfigurado(env)) throw new Error(`Sicredi PJ não configurado: defina ${OBRIGATORIAS.join(', ')}.`);
  }

  private get tls() {
    return { cert: pem(this.env.SICREDI_CERT), key: pem(this.env.SICREDI_KEY) };
  }

  private async token(): Promise<string> {
    const corpo = new URLSearchParams({ grant_type: 'client_credentials' }).toString();
    const basico = Buffer.from(`${this.env.SICREDI_CLIENT_ID}:${this.env.SICREDI_CLIENT_SECRET}`).toString('base64');
    const r = await requisitar(this.env.SICREDI_TOKEN_URL!, {
      metodo: 'POST',
      cabecalhos: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basico}` },
      corpo,
      ...this.tls,
    });
    if (r.status !== 200) throw new Error(`Sicredi recusou a autenticação (${r.status}).`);
    return (JSON.parse(r.texto) as { access_token: string }).access_token;
  }

  async transacoes(de: string, ate: string): Promise<TransacaoExterna[]> {
    const token = await this.token();
    const q = new URLSearchParams({ dataInicio: de, dataFim: ate });
    if (this.env.SICREDI_COOPERATIVA) q.set('cooperativa', this.env.SICREDI_COOPERATIVA);
    if (this.env.SICREDI_CONTA) q.set('conta', this.env.SICREDI_CONTA);
    const r = await requisitar(`${this.env.SICREDI_API_URL}${this.env.SICREDI_EXTRATO_PATH}?${q}`, {
      cabecalhos: { authorization: `Bearer ${token}` },
      ...this.tls,
    });
    if (r.status !== 200) throw new Error(`Sicredi respondeu ${r.status} no extrato.`);
    const corpo = JSON.parse(r.texto) as unknown;
    const lista = (Array.isArray(corpo)
      ? corpo
      : ((corpo as Record<string, unknown>).lancamentos ??
        (corpo as Record<string, unknown>).movimentacoes ??
        (corpo as Record<string, unknown>).items ??
        [])) as Record<string, unknown>[];
    return lista.map(converterTransacaoSicredi).filter((x): x is TransacaoExterna => x !== null);
  }
}
