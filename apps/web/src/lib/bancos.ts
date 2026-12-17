import 'server-only';
import type { BuscarMovimentos } from '@djboss/financeiro';
import { adaptadorDaConexao } from '@djboss/financeiro/bancos';

/**
 * Busca os movimentos no banco de cada tipo de conexão (chaves só nas variáveis de ambiente).
 * A tradução de cada provedor fica na camada de adaptadores do domínio; aqui só se escolhe o adaptador
 * da conexão.
 */
export const buscarNoBanco: BuscarMovimentos = async (c, de, ate) => adaptadorDaConexao(c).buscar(c, de, ate);
