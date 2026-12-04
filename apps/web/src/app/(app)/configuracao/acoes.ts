'use server';
import { revalidatePath } from 'next/cache';
import { bpDePercentual } from '@djboss/eventos';
import { ITENS_CONFIGURACAO, paraCentavos, salvarConfiguracao } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

const percentualParaBp = (v: string) => {
  const n = Number(v.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 100) throw new Error('Informe um percentual entre 1 e 100.');
  return Math.round(n * 100);
};

export async function salvarConfiguracaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const chave = texto(f, 'chave');
    const item = ITENS_CONFIGURACAO.find((i) => i.chave === chave);
    if (!item) throw new Error('Item de configuração desconhecido.');
    let valor: unknown;
    if (item.tipo === 'valor_mensal') {
      const v = texto(f, 'valor');
      valor = { valorCentavos: v ? paraCentavos(v) : null, dia: Number(texto(f, 'dia')) };
    } else if (item.tipo === 'marcador') {
      valor = { boaBp: percentualParaBp(texto(f, 'boa')), ressalvaBp: percentualParaBp(texto(f, 'ressalva')) };
    } else if (item.tipo === 'lista') {
      const n = Math.min(Number(texto(f, 'linhas')) || 0, 100);
      valor = Array.from({ length: n }, (_, i) => Object.fromEntries(item.colunas.map((c) => [c.chave, texto(f, `l_${i}_${c.chave}`)])));
    } else if (item.tipo === 'numero') {
      valor = Number(texto(f, 'valor').replace(',', '.'));
    } else if (item.tipo === 'bp') {
      const n = Number(texto(f, 'valor').replace(',', '.'));
      if (!Number.isFinite(n)) throw new Error('Informe um percentual.');
      valor = Math.round(n * 100);
    } else if (item.tipo === 'percentual') {
      valor = { aliquotaBp: bpDePercentual(texto(f, 'valor')) };
    } else {
      valor = texto(f, 'valor');
    }
    await salvarConfiguracao(db(), await obterAcesso(), chave, valor);
    revalidatePath('/', 'layout');
    return `${item.rotulo}: salvo.`;
  });
}
