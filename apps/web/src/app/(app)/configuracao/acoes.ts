'use server';
import { revalidatePath } from 'next/cache';
import { bpDePercentual } from '@djboss/eventos';
import { arquivarModelo, criarModelo, editarModelo, marcarPadrao, TIPOS_MODELO, type TipoModelo } from '@djboss/producao';
import { ITENS_CONFIGURACAO, paraCentavos, salvarConfiguracao } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';
import { zerarDados } from '@djboss/core';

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
    } else if (item.tipo === 'chances') {
      const bp = (nome: string) => {
        const n = Number(texto(f, nome).replace(',', '.'));
        if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error('Chance: informe um percentual entre 0 e 100.');
        return Math.round(n * 100);
      };
      valor = {
        lead: bp('chance_lead'),
        qualificado: bp('chance_qualificado'),
        proposta: bp('chance_proposta'),
        negociacao: bp('chance_negociacao'),
      };
    } else if (item.tipo === 'dinheiro_opcional') {
      const v = texto(f, 'valor');
      valor = v ? paraCentavos(v) : null;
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

// Modelos de documento (riders, room list, flight list, checklist) -------------------------------

/** Conteúdo vindo do formulário: texto (riders), um item por linha (checklist) ou linhas "m_<n>_<coluna>" (room list e flight list). */
function conteudoDoModelo(f: FormData, tipo: TipoModelo): unknown {
  if (tipo === 'room_list' || tipo === 'flight_list') {
    const colunas = tipo === 'room_list' ? ['tipo', 'hospedes'] : ['nome', 'origem'];
    const n = Math.min(Number(texto(f, 'linhas')) || 0, 100);
    return Array.from({ length: n }, (_, i) => Object.fromEntries(colunas.map((c) => [c, texto(f, `m_${i}_${c}`)])));
  }
  if (tipo === 'checklist') return texto(f, 'conteudo').split('\n');
  return texto(f, 'conteudo');
}

function tipoDoModelo(f: FormData): TipoModelo {
  const t = texto(f, 'tipo') as TipoModelo;
  if (!TIPOS_MODELO.includes(t)) throw new Error('Tipo de modelo inválido.');
  return t;
}

export async function criarModeloAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const tipo = tipoDoModelo(f);
    await criarModelo(db(), await obterAcesso(), { tipo, nome: texto(f, 'nome'), conteudo: conteudoDoModelo(f, tipo), padrao: f.has('padrao') });
    revalidatePath('/', 'layout');
    return 'Modelo criado.';
  });
}

export async function editarModeloAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const tipo = tipoDoModelo(f);
    await editarModelo(db(), await obterAcesso(), texto(f, 'id'), { nome: texto(f, 'nome'), conteudo: conteudoDoModelo(f, tipo) });
    revalidatePath('/', 'layout');
    return 'Modelo salvo.';
  });
}

export async function marcarPadraoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await marcarPadrao(db(), await obterAcesso(), texto(f, 'id'));
    revalidatePath('/', 'layout');
    return 'Modelo padrão atualizado.';
  });
}

export async function arquivarModeloAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await arquivarModelo(db(), await obterAcesso(), texto(f, 'id'));
    revalidatePath('/', 'layout');
    return 'Modelo arquivado.';
  });
}

/** "Zerar dados" (admin): apaga o movimento e mantém os cadastros. Exige a confirmação digitada. */
export async function zerarDadosAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const r = await zerarDados(db(), await obterAcesso(), { confirmacao: texto(f, 'confirmacao') });
    revalidatePath('/', 'layout');
    return r.total === 0 ? 'Nada para zerar.' : `Dados zerados: ${r.total} registros apagados.`;
  });
}
