'use client';
import { enviarCupomAcao, type RespostaCupom } from './acoes';

/**
 * Fila de fotos de cupom tiradas sem internet. Fica só neste aparelho (IndexedDB, que guarda a foto),
 * marcada com o usuário que tirou. Cada foto tem uma chave offline e o hash do original:
 * reenviar não duplica no servidor.
 */
const BANCO = 'djb_fila_cupons_v1';
const LOJA = 'cupons';
export const EVENTO_FILA_CUPONS = 'djb-fila-cupons-mudou';

export interface CupomGuardado {
  chaveOffline: string;
  usuarioId: string;
  hashOriginal: string;
  blob: Blob;
  guardadoEm: string;
  erro?: string;
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => {
      if (!pedido.result.objectStoreNames.contains(LOJA)) pedido.result.createObjectStore(LOJA, { keyPath: 'chaveOffline' });
    };
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => falha(pedido.error);
  });
}

async function naLoja<T>(modo: IDBTransactionMode, fn: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const banco = await abrir();
  try {
    return await new Promise<T>((ok, falha) => {
      const tx = banco.transaction(LOJA, modo);
      const pedido = fn(tx.objectStore(LOJA));
      tx.oncomplete = () => ok(pedido.result);
      tx.onerror = () => falha(tx.error);
      tx.onabort = () => falha(tx.error);
    });
  } finally {
    banco.close();
  }
}

const avisarMudanca = () => window.dispatchEvent(new Event(EVENTO_FILA_CUPONS));

export async function lerFilaCupons(usuarioId: string): Promise<CupomGuardado[]> {
  try {
    const todos = await naLoja<CupomGuardado[]>('readonly', (l) => l.getAll() as IDBRequest<CupomGuardado[]>);
    return todos.filter((c) => c.usuarioId === usuarioId).sort((a, b) => a.guardadoEm.localeCompare(b.guardadoEm));
  } catch {
    return [];
  }
}

export async function guardarCupom(c: Omit<CupomGuardado, 'guardadoEm'>): Promise<void> {
  await naLoja('readwrite', (l) => l.put({ ...c, guardadoEm: new Date().toISOString() }));
  avisarMudanca();
}

export async function descartarCupomGuardado(chaveOffline: string): Promise<void> {
  await naLoja('readwrite', (l) => l.delete(chaveOffline));
  avisarMudanca();
}

async function marcarErro(c: CupomGuardado, erro: string): Promise<void> {
  await naLoja('readwrite', (l) => l.put({ ...c, erro }));
  avisarMudanca();
}

/** Erro de rede (sem internet, servidor fora): a foto continua guardada para tentar de novo. */
export const ehFalhaDeRede = (e: unknown) =>
  !navigator.onLine || e instanceof TypeError || (e instanceof Error && /fetch|network|failed/i.test(e.message));

/** Envia uma foto. Lança o erro de rede para quem chama decidir guardar. */
export function enviarFoto(d: { blob: Blob; hashOriginal: string; chaveOffline: string }): Promise<RespostaCupom> {
  const dados = new FormData();
  const tipo = d.blob.type || 'image/jpeg';
  const extensao = tipo === 'image/jpeg' ? 'jpg' : (tipo.split('/')[1] ?? 'jpg');
  dados.set('arquivo', new File([d.blob], `cupom.${extensao}`, { type: tipo }));
  dados.set('hashOriginal', d.hashOriginal);
  dados.set('chaveOffline', d.chaveOffline);
  return enviarCupomAcao(dados);
}

let enviando = false;

/** Envia as fotos guardadas. Devolve quantas o servidor aceitou. */
export async function enviarFilaCupons(usuarioId: string): Promise<number> {
  if (enviando || !navigator.onLine) return 0;
  enviando = true;
  let enviados = 0;
  try {
    for (const c of await lerFilaCupons(usuarioId)) {
      try {
        const r = await enviarFoto(c);
        if (r.erro) {
          // O servidor recusou: fica guardada com o motivo, para a pessoa descartar ou tentar de novo.
          await marcarErro(c, r.erro);
        } else {
          await descartarCupomGuardado(c.chaveOffline);
          enviados++;
        }
      } catch (e) {
        if (ehFalhaDeRede(e)) break;
        // Outra falha: a foto continua guardada, com o motivo.
        await marcarErro(c, 'Não foi possível enviar.');
      }
    }
  } finally {
    enviando = false;
  }
  return enviados;
}
