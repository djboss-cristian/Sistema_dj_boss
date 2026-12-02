'use client';
import { salvarLancamento } from '../acoes';
import type { PayloadLancamento } from './tipos';

/**
 * Fila de lançamentos feitos sem conexão. Fica só neste aparelho (localStorage), marcada com o
 * usuário que lançou. Cada item tem uma chave única: reenviar não duplica no servidor.
 */
const CHAVE = 'djb_fila_lancamentos_v1';
export const EVENTO_FILA = 'djb-fila-mudou';

export interface ItemFila {
  usuarioId: string;
  guardadoEm: string;
  payload: PayloadLancamento;
  erro?: string;
}

function lerTudo(): ItemFila[] {
  try {
    const bruto = localStorage.getItem(CHAVE);
    return bruto ? (JSON.parse(bruto) as ItemFila[]) : [];
  } catch {
    return [];
  }
}

function gravar(itens: ItemFila[]) {
  try {
    if (itens.length) localStorage.setItem(CHAVE, JSON.stringify(itens));
    else localStorage.removeItem(CHAVE);
  } catch {
    /* armazenamento indisponível: nada a fazer */
  }
  window.dispatchEvent(new Event(EVENTO_FILA));
}

export const lerFila = (usuarioId: string) => lerTudo().filter((i) => i.usuarioId === usuarioId);

export function guardarNaFila(usuarioId: string, payload: PayloadLancamento) {
  const outros = lerTudo().filter((i) => i.payload.chaveOffline !== payload.chaveOffline);
  gravar([...outros, { usuarioId, guardadoEm: new Date().toISOString(), payload }]);
}

export function descartarDaFila(chaveOffline: string) {
  gravar(lerTudo().filter((i) => i.payload.chaveOffline !== chaveOffline));
}

/** Erro de rede (sem internet, servidor fora): o item continua na fila para tentar de novo. */
export const ehFalhaDeRede = (e: unknown) =>
  !navigator.onLine || e instanceof TypeError || (e instanceof Error && /fetch|network|failed/i.test(e.message));

let enviando = false;

/** Envia o que está na fila. Devolve quantos foram salvos. */
export async function enviarFila(usuarioId: string): Promise<number> {
  if (enviando || !navigator.onLine) return 0;
  enviando = true;
  let salvos = 0;
  try {
    for (const item of lerFila(usuarioId)) {
      try {
        const r = await salvarLancamento(item.payload);
        if (r.erro) {
          // O servidor recusou (dado inválido): fica na fila com o motivo, para a pessoa corrigir ou descartar.
          gravar(lerTudo().map((i) => (i.payload.chaveOffline === item.payload.chaveOffline ? { ...i, erro: r.erro } : i)));
        } else {
          descartarDaFila(item.payload.chaveOffline);
          salvos++;
        }
      } catch (e) {
        if (ehFalhaDeRede(e)) break;
        throw e;
      }
    }
  } finally {
    enviando = false;
  }
  return salvos;
}
