/**
 * Inter Empresas (API Banking v2, extrato da conta PJ).
 * Variáveis de ambiente: INTER_CLIENT_ID, INTER_CLIENT_SECRET, INTER_CERT e INTER_KEY
 * (certificado e chave gerados no Internet Banking PJ, em PEM ou base64), INTER_CONTA (opcional)
 * e INTER_API_URL (opcional; padrão: produção).
 */
import type { TransacaoExterna } from '../importacao';
import { pem, requisitar } from './https-mtls';

const URL_PADRAO = 'https://cdpj.partners.bancointer.com.br';

export function interConfigurado(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.INTER_CLIENT_ID && env.INTER_CLIENT_SECRET && env.INTER_CERT && env.INTER_KEY);
}

interface TransacaoInter {
  idTransacao?: string;
  dataTransacao?: string;
  dataEntrada?: string;
  tipoOperacao: 'C' | 'D';
  tipoTransacao?: string;
  valor: string | number;
  titulo?: string;
  descricao?: string;
}

export function converterTransacaoInter(t: TransacaoInter): TransacaoExterna | null {
  const data = (t.dataTransacao ?? t.dataEntrada ?? '').slice(0, 10);
  const centavos = Math.round(Number(t.valor) * 100);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !centavos) return null;
  const descricao = [t.titulo, t.descricao].filter(Boolean).join(' · ') || t.tipoTransacao || 'Movimento Inter';
  return {
    idExterno: t.idTransacao ?? `${data}|${t.tipoOperacao}|${centavos}|${descricao}`,
    data,
    descricao,
    valorCentavos: t.tipoOperacao === 'D' ? -Math.abs(centavos) : Math.abs(centavos),
    ehCartao: false,
  };
}

export class ClienteInterPj {
  constructor(private readonly env: Record<string, string | undefined> = process.env) {
    if (!interConfigurado(env)) {
      throw new Error('Inter Empresas não configurado: defina INTER_CLIENT_ID, INTER_CLIENT_SECRET, INTER_CERT e INTER_KEY.');
    }
  }

  private get url() {
    return this.env.INTER_API_URL || URL_PADRAO;
  }
  private get tls() {
    return { cert: pem(this.env.INTER_CERT), key: pem(this.env.INTER_KEY) };
  }

  private async token(): Promise<string> {
    const corpo = new URLSearchParams({
      client_id: this.env.INTER_CLIENT_ID!,
      client_secret: this.env.INTER_CLIENT_SECRET!,
      grant_type: 'client_credentials',
      scope: 'extrato.read',
    }).toString();
    const r = await requisitar(`${this.url}/oauth/v2/token`, {
      metodo: 'POST',
      cabecalhos: { 'content-type': 'application/x-www-form-urlencoded' },
      corpo,
      ...this.tls,
    });
    if (r.status !== 200) throw new Error(`Inter recusou a autenticação (${r.status}).`);
    return (JSON.parse(r.texto) as { access_token: string }).access_token;
  }

  async transacoes(de: string, ate: string): Promise<TransacaoExterna[]> {
    const token = await this.token();
    const cabecalhos: Record<string, string> = { authorization: `Bearer ${token}` };
    if (this.env.INTER_CONTA) cabecalhos['x-conta-corrente'] = this.env.INTER_CONTA;
    const r: TransacaoExterna[] = [];
    for (let pagina = 0; pagina < 100; pagina++) {
      const resp = await requisitar(
        `${this.url}/banking/v2/extrato/completo?dataInicio=${de}&dataFim=${ate}&pagina=${pagina}&tamanhoPagina=500`,
        { cabecalhos, ...this.tls },
      );
      if (resp.status !== 200) throw new Error(`Inter respondeu ${resp.status} no extrato.`);
      const p = JSON.parse(resp.texto) as { transacoes: TransacaoInter[]; totalPaginas?: number };
      for (const t of p.transacoes ?? []) {
        const c = converterTransacaoInter(t);
        if (c) r.push(c);
      }
      if (!p.totalPaginas || pagina + 1 >= p.totalPaginas) break;
    }
    return r;
  }
}
