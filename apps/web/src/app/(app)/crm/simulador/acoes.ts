'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { paraCentavos } from '@djboss/financeiro';
import { desativarModelo, desativarRota, salvarModelo, salvarRota, salvarSimulacao, validarEntrada } from '@djboss/simulador';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';
import { LINHAS_OUTROS, LINHAS_PEDAGIO } from './linhas';

const revalidar = () => revalidatePath('/', 'layout');

/** Valor em reais opcional: vazio vira null. */
const dinheiro = (f: FormData, campo: string) => {
  const t = texto(f, campo);
  return t ? paraCentavos(t) : null;
};
/** Número inteiro opcional: vazio vira undefined (o validador diz o que falta). */
const inteiro = (f: FormData, campo: string) => {
  const t = texto(f, campo).replace(/\./g, '');
  return t === '' ? undefined : Number(t);
};

function comissaoBp(f: FormData) {
  const t = texto(f, 'comissao').replace(',', '.');
  if (t === '') return undefined;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error('Comissão: de 0% a 100%.');
  return Math.round(n * 100);
}

function pedagiosDoFormulario(f: FormData) {
  const lista: { nome: string; valorCentavos: number }[] = [];
  for (let i = 0; i < LINHAS_PEDAGIO; i++) {
    const nome = texto(f, `ped_${i}_nome`);
    const valor = texto(f, `ped_${i}_valor`);
    if (!nome && !valor) continue;
    if (!nome) throw new Error(`Pedágio ${i + 1}: informe o nome da praça.`);
    if (!valor) throw new Error(`Pedágio "${nome}": informe o valor.`);
    lista.push({ nome, valorCentavos: paraCentavos(valor) });
  }
  return lista;
}

function outrosDoFormulario(f: FormData) {
  const lista: { nome: string; valorCentavos: number; pessoas: number | null; observacao: string | null }[] = [];
  for (let i = 0; i < LINHAS_OUTROS; i++) {
    const nome = texto(f, `out_${i}_nome`);
    const valor = texto(f, `out_${i}_valor`);
    const pessoas = texto(f, `out_${i}_pessoas`);
    const observacao = texto(f, `out_${i}_obs`);
    if (!nome && !valor && !pessoas && !observacao) continue;
    if (!nome) throw new Error(`Outros, linha ${i + 1}: informe o nome do custo.`);
    if (!valor) throw new Error(`Outros, "${nome}": informe o valor.`);
    lista.push({ nome, valorCentavos: paraCentavos(valor), pessoas: pessoas ? Number(pessoas) : null, observacao: observacao || null });
  }
  return lista;
}

function entradaDoFormulario(f: FormData) {
  const transporte = texto(f, 'transporte');
  const carro = transporte === 'carro';
  return {
    origem: texto(f, 'origem'),
    destino: texto(f, 'destino'),
    segundaCidade: texto(f, 'segundaCidade'),
    distanciaKm: inteiro(f, 'distanciaKm'),
    transporte,
    kmPorLitro: carro ? texto(f, 'kmPorLitro') : null,
    precoLitroCentavos: carro ? dinheiro(f, 'precoLitro') : null,
    precoLitroData: carro ? texto(f, 'precoLitroData') : null,
    pedagios: carro ? pedagiosDoFormulario(f) : [],
    passagemPorPessoaCentavos: carro ? null : dinheiro(f, 'passagem'),
    passagemData: carro ? null : texto(f, 'passagemData'),
    pessoas: inteiro(f, 'pessoas'),
    alimentacaoPorPessoaCentavos: dinheiro(f, 'alimentacao') ?? 0,
    alimentacaoCoberta: texto(f, 'alimentacaoCoberta') === '1',
    outros: outrosDoFormulario(f),
    cacheCentavos: dinheiro(f, 'cache') ?? undefined,
    ajudaCustoCentavos: /^(R\$)?[\s0.,]*$/i.test(texto(f, 'ajuda')) ? 0 : paraCentavos(texto(f, 'ajuda')),
    comissaoBp: comissaoBp(f),
    data: texto(f, 'data'),
    incluso: texto(f, 'incluso'),
  };
}

export async function salvarSimulacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  const idAtual = texto(f, 'id');
  let id = idAtual;
  const avisos: string[] = [];
  const r = await rodar(async () => {
    const a = await obterAcesso();
    const dados = entradaDoFormulario(f);
    // Valida antes de qualquer gravação: rota e modelo só são salvos se a simulação também for.
    const entrada = validarEntrada(dados);
    const nomeRota = texto(f, 'salvarRotaNome');
    const nomeModelo = texto(f, 'salvarModeloNome');
    if (nomeModelo && entrada.outros.length === 0) throw new Error('Para salvar um modelo da aba Outros, preencha pelo menos um custo.');

    id = await salvarSimulacao(db(), a, { id: idAtual || undefined, titulo: texto(f, 'titulo'), clienteId: texto(f, 'clienteId'), entrada: dados });
    if (nomeRota) {
      await salvarRota(db(), a, {
        nome: nomeRota,
        origem: entrada.origem,
        destino: entrada.destino,
        segundaCidade: entrada.segundaCidade,
        distanciaKm: entrada.distanciaKm,
        pedagios: entrada.pedagios,
      });
      avisos.push(`Rota "${nomeRota}" salva.`);
    }
    if (nomeModelo) {
      await salvarModelo(db(), a, { nome: nomeModelo, itens: entrada.outros });
      avisos.push(`Modelo "${nomeModelo}" salvo.`);
    }
    revalidar();
    return ['Simulação salva.', ...avisos].join(' ');
  });
  if (r.erro || idAtual) return r;
  redirect(`/crm/simulador/${id}`);
}

export async function desativarRotaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desativarRota(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Rota retirada da lista (continua guardada no histórico).';
  });
}

export async function desativarModeloAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desativarModelo(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Modelo retirado da lista (continua guardado no histórico).';
  });
}
