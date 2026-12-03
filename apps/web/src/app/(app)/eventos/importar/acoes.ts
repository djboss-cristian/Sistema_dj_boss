'use server';
import { revalidatePath } from 'next/cache';
import { lerPlanilha } from '@djboss/crm';
import {
  CAMPOS_SYSTEM_ONE,
  colunasIgnoradas,
  importarSystemOne,
  nomesDasColunas,
  previaSystemOne,
  reduzirTabela,
  sugerirColunas,
  type CampoSystemOne,
  type MapaColunas,
  type PreviaSystemOne,
} from '@djboss/eventos';
import { lerPreferencia, salvarPreferencia } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

const CHAVE_COLUNAS = 'system_one.colunas';
const TAMANHO_MAXIMO = 5 * 1024 * 1024;

export type EstadoSystemOne = Resultado & {
  previa?: PreviaSystemOne;
  /** Tabela já sem as colunas de contato (nunca volta ao navegador com elas). */
  tabela?: string;
  colunas?: string[];
  mapa?: MapaColunas;
  nomeArquivo?: string;
  ignoradas?: string[];
};

function lerTabela(f: FormData): string[][] {
  let t: unknown;
  try {
    t = JSON.parse(texto(f, 'tabela'));
  } catch {
    t = null;
  }
  if (!Array.isArray(t) || !t.every((l) => Array.isArray(l) && l.every((c) => typeof c === 'string'))) {
    throw new Error('Envie o arquivo de novo para ver a prévia.');
  }
  return t as string[][];
}

function lerMapa(f: FormData): MapaColunas {
  const mapa = {} as MapaColunas;
  for (const { campo } of CAMPOS_SYSTEM_ONE) {
    const v = texto(f, `coluna_${campo}`);
    mapa[campo] = v === '' ? null : Number(v);
  }
  return mapa;
}

/**
 * Prévia: com arquivo novo, lê o arquivo, tira as colunas de contato e sugere as colunas;
 * sem arquivo, refaz a prévia com as colunas escolhidas na tela. Não grava nada.
 */
export async function previaSystemOneAcao(anterior: EstadoSystemOne, f: FormData): Promise<EstadoSystemOne> {
  let tabela: string[][] = [];
  let mapa = {} as MapaColunas;
  let ignoradas = anterior.ignoradas ?? [];
  let nomeArquivo = anterior.nomeArquivo ?? '';
  let previa: PreviaSystemOne | undefined;
  const r = await rodar(async () => {
    const acesso = await obterAcesso();
    const arquivo = f.get('arquivo');
    if (arquivo instanceof File && arquivo.size > 0) {
      if (arquivo.size > TAMANHO_MAXIMO) throw new Error('Arquivo grande demais: no máximo 5 MB.');
      const bruta = await lerPlanilha(arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
      ignoradas = colunasIgnoradas(bruta);
      tabela = reduzirTabela(bruta);
      nomeArquivo = arquivo.name;
      const salvas = await lerPreferencia<Partial<Record<CampoSystemOne, string>>>(db(), acesso.usuarioId, CHAVE_COLUNAS, {});
      mapa = sugerirColunas(tabela[0] ?? [], salvas);
    } else {
      tabela = lerTabela(f);
      mapa = lerMapa(f);
    }
    const faltando = CAMPOS_SYSTEM_ONE.filter((c) => c.obrigatorio && mapa[c.campo] == null);
    if (faltando.length) {
      throw new Error(`Escolha abaixo a coluna de: ${faltando.map((c) => c.rotulo).join(', ')}.`);
    }
    previa = await previaSystemOne(db(), acesso, tabela, mapa);
    return 'Confira a prévia antes de importar. Nada foi gravado.';
  });
  return { ...r, previa, tabela: JSON.stringify(tabela), colunas: tabela[0] ?? [], mapa, nomeArquivo, ignoradas };
}

export async function importarSystemOneAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const tabela = lerTabela(f);
    const mapa = lerMapa(f);
    const r = await importarSystemOne(db(), acesso, { nomeArquivo: texto(f, 'nomeArquivo'), tabela, mapa });
    await salvarPreferencia(db(), acesso.usuarioId, CHAVE_COLUNAS, nomesDasColunas(tabela[0] ?? [], mapa));
    revalidatePath('/', 'layout');
    const partes = [
      `${r.criados} ${r.criados === 1 ? 'show criado' : 'shows criados'}`,
      `${r.atualizados} ${r.atualizados === 1 ? 'atualizado' : 'atualizados'}`,
    ];
    if (r.ignorados) partes.push(`${r.ignorados} sem mudança ou com erro (pulados)`);
    return `Importação concluída: ${partes.join(', ')}.`;
  });
}
