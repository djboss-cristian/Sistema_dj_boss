/**
 * Pluggy (agregador de Open Finance): Sicredi, Nubank e Inter da pessoa física.
 * Variáveis de ambiente: PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET (e opcional PLUGGY_API_URL).
 * Fluxo: o app pede um "connect token", você autoriza no widget da Pluggy (no site do banco,
 * pelo Open Finance; o app nunca vê sua senha) e o app guarda só o id do item.
 */
import type { TransacaoExterna } from '../importacao';
import { parcelaDaDescricao } from '../ofx';
import { hojeEmSaoPaulo } from '../regras';

const URL_PADRAO = 'https://api.pluggy.ai';

export function pluggyConfigurada(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.PLUGGY_CLIENT_ID && env.PLUGGY_CLIENT_SECRET);
}

interface ContaPluggy {
  id: string;
  type: 'BANK' | 'CREDIT';
  subtype: string;
  name: string;
  number: string | null;
  balance: number;
  creditData?: { balanceCloseDate?: string; balanceDueDate?: string } | null;
}

interface TransacaoPluggy {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: 'DEBIT' | 'CREDIT';
  creditCardMetadata?: { installmentNumber?: number; totalInstallments?: number; cardNumber?: string } | null;
}

export class ClientePluggy {
  private chave: { valor: string; expira: number } | null = null;
  constructor(
    private readonly env: Record<string, string | undefined> = process.env,
    private readonly buscar: typeof fetch = fetch,
  ) {
    if (!pluggyConfigurada(env)) throw new Error('Pluggy não configurada: defina PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET.');
  }

  private get url() {
    return this.env.PLUGGY_API_URL || URL_PADRAO;
  }

  private async apiKey(): Promise<string> {
    if (this.chave && this.chave.expira > Date.now()) return this.chave.valor;
    const r = await this.buscar(`${this.url}/auth`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clientId: this.env.PLUGGY_CLIENT_ID, clientSecret: this.env.PLUGGY_CLIENT_SECRET }),
    });
    if (!r.ok) throw new Error(`Pluggy recusou as credenciais (${r.status}).`);
    const { apiKey } = (await r.json()) as { apiKey: string };
    this.chave = { valor: apiKey, expira: Date.now() + 100 * 60 * 1000 };
    return apiKey;
  }

  private async get<T>(caminho: string): Promise<T> {
    const r = await this.buscar(`${this.url}${caminho}`, { headers: { 'X-API-KEY': await this.apiKey() } });
    if (!r.ok) throw new Error(`Pluggy respondeu ${r.status} em ${caminho.split('?')[0]}.`);
    return (await r.json()) as T;
  }

  /** Token de uso único para abrir o widget de conexão (Pluggy Connect) no navegador. */
  async connectToken(itemId?: string): Promise<string> {
    const r = await this.buscar(`${this.url}/connect_token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-API-KEY': await this.apiKey() },
      body: JSON.stringify(itemId ? { itemId } : {}),
    });
    if (!r.ok) throw new Error(`Pluggy não gerou o token de conexão (${r.status}).`);
    return ((await r.json()) as { accessToken: string }).accessToken;
  }

  /** Dados do item autorizado: validade do consentimento (dia em São Paulo; null se não vence) e banco. */
  async item(itemId: string): Promise<{ id: string; consentimentoExpiraEm: string | null; banco: string | null }> {
    const i = await this.get<{ id: string; consentExpiresAt?: string | null; connector?: { name?: string } | null }>(
      `/items/${encodeURIComponent(itemId)}`,
    );
    return {
      id: i.id,
      consentimentoExpiraEm: i.consentExpiresAt ? hojeEmSaoPaulo(new Date(i.consentExpiresAt)) : null,
      banco: i.connector?.name ?? null,
    };
  }

  /** Revoga a autorização apagando o item na Pluggy. Item que já não existe conta como revogado. */
  async apagarItem(itemId: string): Promise<void> {
    const r = await this.buscar(`${this.url}/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      headers: { 'X-API-KEY': await this.apiKey() },
    });
    if (!r.ok && r.status !== 404) throw new Error(`Pluggy não revogou a autorização (${r.status}). Tente de novo.`);
  }

  async contas(itemId: string): Promise<ContaPluggy[]> {
    return (await this.get<{ results: ContaPluggy[] }>(`/accounts?itemId=${encodeURIComponent(itemId)}`)).results;
  }

  /** Movimentos de uma conta ou cartão no período, já no formato do app. */
  async transacoes(conta: Pick<ContaPluggy, 'id' | 'type' | 'number'>, de: string, ate: string): Promise<TransacaoExterna[]> {
    const r: TransacaoExterna[] = [];
    for (let pagina = 1; pagina <= 50; pagina++) {
      const p = await this.get<{ results: TransacaoPluggy[]; totalPages: number }>(
        `/transactions?accountId=${encodeURIComponent(conta.id)}&from=${de}&to=${ate}&pageSize=500&page=${pagina}`,
      );
      r.push(...p.results.map((t) => converterTransacaoPluggy(t, conta)));
      if (pagina >= p.totalPages) break;
    }
    return r;
  }
}

/** Converte um movimento da Pluggy (exportado para teste). */
export function converterTransacaoPluggy(t: TransacaoPluggy, conta: Pick<ContaPluggy, 'type' | 'number'>): TransacaoExterna {
  const ehCartao = conta.type === 'CREDIT';
  // Na Pluggy, no cartão a compra vem positiva (aumenta a dívida); no app, compra é saída (negativa).
  const centavos = Math.round(t.amount * 100);
  const valorCentavos = ehCartao ? (t.type === 'DEBIT' ? -Math.abs(centavos) : Math.abs(centavos)) : centavos;
  const meta = t.creditCardMetadata;
  const parcela =
    meta?.installmentNumber && meta.totalInstallments && meta.totalInstallments > 1
      ? { numero: meta.installmentNumber, total: meta.totalInstallments }
      : parcelaDaDescricao(t.description);
  const final = (meta?.cardNumber ?? (ehCartao ? conta.number : null))?.replace(/\D/g, '').slice(-4) || null;
  return {
    idExterno: t.id,
    data: t.date.slice(0, 10),
    descricao: t.description,
    valorCentavos,
    ehCartao,
    finalCartao: ehCartao ? final : null,
    parcelaNumero: parcela?.numero ?? null,
    parcelaTotal: parcela?.total ?? null,
  };
}
