import 'server-only';
import type { BuscarMovimentos, TransacaoExterna } from '@djboss/financeiro';
import { ClienteInterPj, ClientePluggy, ClienteSicrediPj } from '@djboss/financeiro/bancos';

/** Busca os movimentos no banco de cada tipo de conexão (chaves só nas variáveis de ambiente). */
export const buscarNoBanco: BuscarMovimentos = async (c, de, ate) => {
  if (c.provedor === 'pluggy') {
    if (!c.idExterno) throw new Error('Conexão sem a autorização da Pluggy.');
    const cliente = new ClientePluggy();
    const r: TransacaoExterna[] = [];
    for (const conta of await cliente.contas(c.idExterno)) r.push(...(await cliente.transacoes(conta, de, ate)));
    return r;
  }
  if (c.provedor === 'inter_pj') return new ClienteInterPj().transacoes(de, ate);
  if (c.provedor === 'sicredi_pj') return new ClienteSicrediPj().transacoes(de, ate);
  throw new Error('Esta conexão é por arquivo: use a importação de arquivo.');
};
