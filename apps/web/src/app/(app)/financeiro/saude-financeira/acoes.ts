'use server';
import { revalidatePath } from 'next/cache';
import { decidirAcaoPlano, lerPontuacao, registrarScore } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

const revalidar = () => revalidatePath('/', 'layout');

export async function registrarScoreAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const escopo = texto(f, 'escopo') === 'pj' ? 'pj' : 'pf';
    const r = await registrarScore(db(), await obterAcesso(), {
      escopo,
      documento: texto(f, 'documento'),
      pontuacao: lerPontuacao(texto(f, 'pontuacao')),
      escalaMinima: texto(f, 'escalaMinima') ? Number(texto(f, 'escalaMinima')) : undefined,
      escalaMaxima: texto(f, 'escalaMaxima') ? Number(texto(f, 'escalaMaxima')) : undefined,
      informacoesOficiais: texto(f, 'informacoesOficiais') || undefined,
      dataConsulta: texto(f, 'dataConsulta'),
      fonte: texto(f, 'fonte') === 'integracao_oficial' ? 'integracao_oficial' : texto(f, 'fonte') === 'documento' ? 'documento' : 'manual',
      fonteDetalhe: texto(f, 'fonteDetalhe') || undefined,
      observacoes: texto(f, 'observacoes') || undefined,
    });
    revalidar();
    return `Score ${escopo.toUpperCase()} de ${r.pontuacao} registrado em ${r.dataConsulta.slice(8, 10)}/${r.dataConsulta.slice(5, 7)}/${r.dataConsulta.slice(0, 4)}.`;
  });
}

/** Versão para `<form action>` direto (botão de marcar feita / descartar). */
export async function decidirAcaoSimples(f: FormData): Promise<void> {
  await decidirAcaoAcao({}, f);
}

export async function decidirAcaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const decisao = texto(f, 'decisao');
    if (decisao !== 'feita' && decisao !== 'descartada' && decisao !== 'pendente') throw new Error('Decisão inválida.');
    await decidirAcaoPlano(db(), await obterAcesso(), texto(f, 'id'), decisao);
    revalidar();
    return decisao === 'feita' ? 'Ação marcada como feita.' : decisao === 'descartada' ? 'Ação descartada (fica guardada).' : 'Ação reaberta.';
  });
}
