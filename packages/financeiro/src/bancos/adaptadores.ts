/**
 * Camada de adaptadores dos provedores bancários (comando mestre, seção 17).
 *
 * O financeiro usa só o modelo interno: uma conexão e um período entram, `TransacaoExterna[]` sai.
 * Cada provedor (Pluggy, Inter PJ, Sicredi PJ, OFX, CSV) tem seu adaptador, que traduz as
 * particularidades do fornecedor para esse modelo. Trocar de provedor = trocar o adaptador,
 * sem mexer nas regras financeiras.
 *
 * Regras:
 * - o adaptador nunca decide permissão (isso é do serviço, que já exigiu Financeiro);
 * - o adaptador nunca lê nem mostra chaves (cliente recebido de fora, com chaves do ambiente);
 * - provedor sem chave configurada responde `disponivel: false`, e a busca explica o que falta;
 * - provedor desconhecido falha alto, em vez de adivinhar.
 */
import type { TransacaoExterna } from '../importacao';
import { ClientePluggy, pluggyConfigurada } from './pluggy';
import { ClienteInterPj, interConfigurado } from './inter-pj';
import { ClienteSicrediPj, sicrediConfigurado } from './sicredi-pj';

export type ProvedorBancario = 'pluggy' | 'inter_pj' | 'sicredi_pj' | 'ofx' | 'csv';

/** O mínimo de uma conexão que o adaptador precisa (sem importar o tipo do banco aqui). */
export interface ConexaoParaAdaptador {
  provedor: ProvedorBancario;
  idExterno: string | null;
}

export interface AdaptadorBancario {
  provedor: ProvedorBancario;
  nome: string;
  /** Tem as chaves no ambiente (ou não precisa de chave, como OFX/CSV). */
  disponivel(env?: Record<string, string | undefined>): boolean;
  /** Busca os movimentos do período no modelo interno. Só para provedores online. */
  buscar(c: ConexaoParaAdaptador, de: string, ate: string): Promise<TransacaoExterna[]>;
}

export interface DependenciasAdaptadores {
  pluggy?: (c: ConexaoParaAdaptador, de: string, ate: string) => Promise<TransacaoExterna[]>;
  inter?: (de: string, ate: string) => Promise<TransacaoExterna[]>;
  sicredi?: (de: string, ate: string) => Promise<TransacaoExterna[]>;
}

/** Busca pela Pluggy: todas as contas e cartões do item autorizado. */
export async function buscarNaPluggy(c: ConexaoParaAdaptador, de: string, ate: string): Promise<TransacaoExterna[]> {
  if (!c.idExterno) throw new Error('Conexão sem a autorização da Pluggy.');
  const cliente = new ClientePluggy();
  const r: TransacaoExterna[] = [];
  for (const conta of await cliente.contas(c.idExterno)) r.push(...(await cliente.transacoes(conta, de, ate)));
  return r;
}

export function criarAdaptador(provedor: ProvedorBancario, deps: DependenciasAdaptadores = {}): AdaptadorBancario {
  switch (provedor) {
    case 'pluggy':
      return {
        provedor,
        nome: 'Open Finance (Pluggy)',
        disponivel: (env = process.env) => pluggyConfigurada(env),
        buscar: deps.pluggy ?? buscarNaPluggy,
      };
    case 'inter_pj':
      return {
        provedor,
        nome: 'API Inter Empresas',
        disponivel: (env = process.env) => interConfigurado(env),
        buscar: async (_c, de, ate) => (deps.inter ?? ((d, a) => new ClienteInterPj().transacoes(d, a)))(de, ate),
      };
    case 'sicredi_pj':
      return {
        provedor,
        nome: 'API Sicredi PJ',
        disponivel: (env = process.env) => sicrediConfigurado(env),
        buscar: async (_c, de, ate) => (deps.sicredi ?? ((d, a) => new ClienteSicrediPj().transacoes(d, a)))(de, ate),
      };
    case 'ofx':
      return {
        provedor,
        nome: 'Arquivo OFX',
        disponivel: () => true,
        buscar: async () => {
          throw new Error('Esta conexão é por arquivo: use a importação de arquivo.');
        },
      };
    case 'csv':
      return {
        provedor,
        nome: 'Arquivo CSV',
        disponivel: () => true,
        buscar: async () => {
          throw new Error('Esta conexão é por arquivo: use a importação de arquivo.');
        },
      };
    default: {
      const nunca: never = provedor;
      throw new Error(`Provedor bancário desconhecido: ${String(nunca)}`);
    }
  }
}

/** Adaptador de uma conexão (o provedor vem dela). */
export function adaptadorDaConexao(c: ConexaoParaAdaptador, deps: DependenciasAdaptadores = {}): AdaptadorBancario {
  return criarAdaptador(c.provedor, deps);
}

/** Quais provedores têm chaves no ambiente agora (para a tela). */
export function provedoresDisponiveis(env: Record<string, string | undefined> = process.env): Record<ProvedorBancario, boolean> {
  const lista: ProvedorBancario[] = ['pluggy', 'inter_pj', 'sicredi_pj', 'ofx', 'csv'];
  return Object.fromEntries(lista.map((p) => [p, criarAdaptador(p).disponivel(env)])) as Record<ProvedorBancario, boolean>;
}
