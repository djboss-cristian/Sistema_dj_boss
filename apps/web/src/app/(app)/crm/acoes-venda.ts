'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { fecharVenda, lerModelo, marcarParceria, modeloDeContratoAtivo, registrarModeloContrato, registrarPosVenda, SEM_MODELO } from '@djboss/crm';
import { hojeEmSaoPaulo, paraCentavos } from '@djboss/financeiro';
import { enviarArquivoContrato, TAMANHO_MAXIMO_CONTRATO } from '@/lib/armazenamento';
import { gerarContratoDoShow } from '@/lib/contratos';
import { db } from '@/lib/db';
import { parcelasDoFormulario } from '@/lib/parcelas';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

const revalidar = () => revalidatePath('/', 'layout');

export async function fecharVendaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const r = await fecharVenda(db(), acesso, texto(f, 'negociacaoId'), {
      nome: texto(f, 'nome'),
      data: texto(f, 'data'),
      inicio: texto(f, 'inicio'),
      fim: texto(f, 'fim'),
      cidade: texto(f, 'cidade'),
      uf: texto(f, 'uf'),
      local: texto(f, 'local'),
      cacheCentavos: paraCentavos(texto(f, 'cache')),
      ajudaCustoCentavos: texto(f, 'ajuda') ? paraCentavos(texto(f, 'ajuda')) : 0,
      parcelas: parcelasDoFormulario(f),
    });
    revalidar();
    if (!r.criado) return 'Esta venda já estava fechada. Nada foi criado de novo.';
    // O show já existe; o contrato é um passo à parte e pode ser gerado depois.
    if (!(await modeloDeContratoAtivo(db()))) return `Venda fechada e show criado na agenda. ${SEM_MODELO}`;
    try {
      const c = await gerarContratoDoShow(acesso, r.eventoId);
      revalidar();
      return `Venda fechada, show criado e contrato gerado (versão ${c.versao}).`;
    } catch (e) {
      return `Venda fechada e show criado. O contrato não foi gerado: ${e instanceof Error ? e.message : 'tente de novo pelo botão "Gerar contrato".'}`;
    }
  });
}

export async function gerarContratoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const c = await gerarContratoDoShow(await obterAcesso(), texto(f, 'eventoId'));
    revalidar();
    return `Contrato gerado (versão ${c.versao}).`;
  });
}

export async function registrarPosVendaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const nota = texto(f, 'nota');
    const r = await registrarPosVenda(
      db(),
      await obterAcesso(),
      texto(f, 'eventoId'),
      { nota: nota ? Number(nota) : null, feedback: texto(f, 'feedback') },
      hojeEmSaoPaulo(),
    );
    revalidar();
    return r.proximaDataSugerida
      ? `Pós-venda registrado. Próxima data sugerida: ${r.proximaDataSugerida.split('-').reverse().join('/')}.`
      : 'Pós-venda registrado.';
  });
}

export async function marcarParceriaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const valor = texto(f, 'parceria') === 'sim';
    await marcarParceria(db(), await obterAcesso(), texto(f, 'clienteId'), valor);
    revalidar();
    return valor ? 'Marcada como parceria.' : 'Deixou de ser parceria.';
  });
}

export async function enviarModeloContratoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const arquivo = f.get('modelo');
    if (!(arquivo instanceof File) || arquivo.size === 0) throw new Error('Escolha o arquivo .docx do modelo.');
    if (!/\.docx$/i.test(arquivo.name)) throw new Error('O modelo precisa ser um arquivo .docx (Word).');
    if (arquivo.size > TAMANHO_MAXIMO_CONTRATO) throw new Error('O modelo pode ter no máximo 5 MB.');
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const lido = lerModelo(bytes); // recusa arquivo inválido ou campo mal escrito antes de guardar
    const caminho = `modelos/${randomUUID()}.docx`;
    await enviarArquivoContrato(caminho, bytes);
    await registrarModeloContrato(db(), acesso, { nomeArquivo: arquivo.name, caminho, tamanhoBytes: arquivo.size });
    revalidar();
    const avisos = [
      lido.faltando.length ? `O modelo não usa: ${lido.faltando.map((c) => `{${c}}`).join(', ')}.` : '',
      lido.desconhecidos.length ? `Campos que o sistema não preenche (saem em branco): ${lido.desconhecidos.map((c) => `{${c}}`).join(', ')}.` : '',
    ].filter(Boolean);
    return ['Modelo de contrato salvo.', ...avisos].join(' ');
  });
}
