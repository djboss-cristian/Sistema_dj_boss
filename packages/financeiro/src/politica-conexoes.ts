/**
 * Política de conexões bancárias por TITULAR (comando mestre, seção 13 aprovada):
 * - cada titular tem como padrão 1 conexão PF e 1 conexão PJ (duas no total);
 * - conexões adicionais só com solicitação e aprovação do administrador (fase seguinte);
 * - conexões já existentes sem titular não entram na conta.
 *
 * Regras puras (testáveis sem banco) ficam aqui; a consulta ao banco fica em conexoes.ts.
 */
export const LIMITE_PADRAO_POR_ESCOPO = 1;
export const LIMITE_PADRAO_TOTAL = 2;

export type EscopoConexao = 'pj' | 'pf';

export interface UsoDoTitular {
  pf: number;
  pj: number;
}

export interface LimitesDoTitular {
  /** Quantas conexões extras o administrador liberou (por escopo). */
  extrasPf?: number;
  extrasPj?: number;
}

export function limiteDoEscopo(escopo: EscopoConexao, limites: LimitesDoTitular = {}): number {
  const extras = escopo === 'pf' ? limites.extrasPf : limites.extrasPj;
  return LIMITE_PADRAO_POR_ESCOPO + Math.max(0, Math.floor(extras ?? 0));
}

export function usoDoTitular(conexoes: readonly { titularId: string | null; escopo: EscopoConexao; ativo: boolean }[], titularId: string): UsoDoTitular {
  let pf = 0;
  let pj = 0;
  for (const c of conexoes) {
    if (!c.ativo || c.titularId !== titularId) continue;
    if (c.escopo === 'pf') pf++;
    else pj++;
  }
  return { pf, pj };
}

/**
 * A decisão de abrir mais uma conexão:
 * - `erro`: mensagem a mostrar (limite atingido, duplicidade);
 * - `exigeSolicitacao`: chegou no limite padrão, precisa da aprovação do administrador.
 */
export function podeAbrirConexao(
  uso: UsoDoTitular,
  escopo: EscopoConexao,
  limites: LimitesDoTitular = {},
  jaExisteIdExterno = false,
): { ok: boolean; exigeSolicitacao: boolean; erro?: string } {
  if (jaExisteIdExterno) return { ok: false, exigeSolicitacao: false, erro: 'Esta conexão já está autorizada.' };
  const usado = escopo === 'pf' ? uso.pf : uso.pj;
  const limite = limiteDoEscopo(escopo, limites);
  if (usado >= limite) {
    return {
      ok: false,
      exigeSolicitacao: true,
      erro:
        escopo === 'pf'
          ? 'Você já tem uma conexão PF autorizada. Para conectar outro banco, solicite uma conexão adicional ao administrador.'
          : 'Você já tem uma conexão PJ autorizada. Para conectar outro banco, solicite uma conexão adicional ao administrador.',
    };
  }
  return { ok: true, exigeSolicitacao: false };
}

/** Texto da política para a tela de Bancos. */
export function resumoDaPolitica(uso: UsoDoTitular, limites: LimitesDoTitular = {}): { pf: string; pj: string } {
  const t = (escopo: EscopoConexao) => {
    const usado = escopo === 'pf' ? uso.pf : uso.pj;
    const limite = limiteDoEscopo(escopo, limites);
    return `${usado} de ${limite} conexão${limite > 1 ? 'ões' : ''} ${escopo.toUpperCase()}`;
  };
  return { pf: t('pf'), pj: t('pj') };
}
