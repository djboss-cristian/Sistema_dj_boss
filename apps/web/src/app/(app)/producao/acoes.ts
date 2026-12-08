'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import {
  abrirFicha,
  adicionarContato,
  adicionarItem,
  CAMPOS,
  dadosDasPessoas,
  gerarLinkRoteiro,
  gerarPdfGrupo,
  linkAtivoRoteiro,
  marcarItem,
  paraGrupo,
  registrarAnexo,
  registrarPdfGrupo,
  removerAnexo,
  removerContato,
  removerItem,
  restaurarPadrao,
  revogarLink,
  revogarLinkRoteiro,
  salvarSecao,
  SECOES,
  usarModelo,
  type StatusCampo,
  type TipoSecao,
} from '@djboss/producao';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { enviarArquivoProducao, TAMANHO_MAXIMO_PRODUCAO, TIPOS_ACEITOS } from '@/lib/armazenamento';
import { obterAcesso } from '@/lib/sessao';

const revalidar = () => revalidatePath('/', 'layout');

function tipoDaSecao(f: FormData): TipoSecao {
  const t = texto(f, 'tipo') as TipoSecao;
  if (!SECOES.some((s) => s.tipo === t)) throw new Error('Seção inválida.');
  return t;
}

/** Linhas de uma lista (voos, quartos) vindas do editor da tela, num campo só em JSON. */
function linhasDoFormulario(f: FormData, chave: string): unknown[] {
  try {
    const linhas: unknown = JSON.parse(texto(f, `${chave}_json`));
    return Array.isArray(linhas) ? linhas.slice(0, 500) : [];
  } catch {
    throw new Error('Não deu para ler a lista. Recarregue a página e tente de novo.');
  }
}

export async function salvarSecaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const tipo = tipoDaSecao(f);
    const campos: Record<string, { valor: string | unknown[]; status?: StatusCampo }> = {};
    for (const c of CAMPOS[tipo]) {
      if (c.tipo === 'lista_voos' || c.tipo === 'lista_quartos') {
        if (!f.has(`${c.chave}_json`)) continue;
        campos[c.chave] = { valor: linhasDoFormulario(f, c.chave) };
        continue;
      }
      if (!f.has(`v_${c.chave}`)) continue;
      campos[c.chave] = {
        valor: texto(f, `v_${c.chave}`),
        ...(c.obrigatorio && f.has(`s_${c.chave}`) && { status: texto(f, `s_${c.chave}`) as StatusCampo }),
      };
    }
    await salvarSecao(db(), await obterAcesso(), texto(f, 'eventoId'), tipo, {
      campos,
      ...(f.has('status') && { status: texto(f, 'status') as StatusCampo }),
      ...(f.has('responsavelId') && { responsavelId: texto(f, 'responsavelId') || null }),
      ...(f.has('observacoes') && { observacoes: texto(f, 'observacoes') }),
    });
    revalidar();
    return 'Seção salva.';
  });
}

export async function restaurarPadraoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await restaurarPadrao(db(), await obterAcesso(), texto(f, 'eventoId'), tipoDaSecao(f), texto(f, 'chave'));
    revalidar();
    return 'Texto padrão restaurado.';
  });
}

export async function usarModeloAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await usarModelo(db(), await obterAcesso(), texto(f, 'eventoId'), tipoDaSecao(f), texto(f, 'chave'), texto(f, 'modeloId'));
    revalidar();
    return 'Modelo aplicado. Revise e ajuste o que precisar.';
  });
}

export async function adicionarContatoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const tipo = tipoDaSecao(f);
    if (tipo !== 'contatos' && tipo !== 'emergencia') throw new Error('Seção inválida.');
    await adicionarContato(db(), await obterAcesso(), texto(f, 'eventoId'), tipo, {
      funcao: texto(f, 'funcao'),
      nome: texto(f, 'nome'),
      telefone: texto(f, 'telefone'),
    });
    revalidar();
    return 'Contato adicionado.';
  });
}

export async function removerContatoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerContato(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Contato removido.';
  });
}

export async function adicionarItemAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await adicionarItem(db(), await obterAcesso(), texto(f, 'eventoId'), tipoDaSecao(f), texto(f, 'texto'));
    revalidar();
    return 'Item adicionado.';
  });
}

export async function marcarItemAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const feito = texto(f, 'feito') === 'sim';
    await marcarItem(db(), await obterAcesso(), texto(f, 'id'), feito);
    revalidar();
    return feito ? 'Marcado como feito.' : 'Desmarcado.';
  });
}

export async function removerItemAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerItem(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Item removido.';
  });
}

export async function anexarArquivoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const eventoId = texto(f, 'eventoId');
    const tipo = tipoDaSecao(f);
    const arquivo = f.get('arquivo');
    if (!(arquivo instanceof File) || arquivo.size === 0) throw new Error('Escolha a foto ou o PDF.');
    if (!TIPOS_ACEITOS.includes(arquivo.type)) throw new Error('Envie uma foto (JPG, PNG, WEBP ou HEIC) ou um PDF.');
    if (arquivo.size > TAMANHO_MAXIMO_PRODUCAO) throw new Error('Arquivo maior que 10 MB. Reduza a foto ou o PDF.');
    // Confere a permissão antes de enviar o arquivo.
    const ficha = await abrirFicha(db(), acesso, eventoId);
    if (!ficha.podeEditar) throw new Error('Você não pode alterar esta ficha.');
    const extensao = arquivo.type === 'application/pdf' ? 'pdf' : (arquivo.type.split('/')[1] ?? 'jpg');
    const caminho = `fichas/${eventoId}/anexos/${randomUUID()}.${extensao}`;
    await enviarArquivoProducao(caminho, arquivo, arquivo.type);
    await registrarAnexo(db(), acesso, eventoId, tipo, {
      caminho,
      nomeArquivo: arquivo.name.slice(0, 200) || `anexo.${extensao}`,
      tipoMime: arquivo.type,
      tamanhoBytes: arquivo.size,
    });
    revalidar();
    return 'Arquivo anexado.';
  });
}

export async function removerAnexoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerAnexo(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Anexo removido.';
  });
}

/** Marca como pronta: gera o PDF da versão do grupo (sem cachê), guarda e troca o link. */
export async function marcarProntaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const eventoId = texto(f, 'eventoId');
    const ficha = await abrirFicha(db(), acesso, eventoId);
    if (!ficha.podeEditar) throw new Error('Você não pode alterar esta ficha.');
    const pdf = await gerarPdfGrupo(paraGrupo(ficha), await dadosDasPessoas(db(), acesso, ficha));
    const caminho = `fichas/${eventoId}/grupo/${randomUUID()}.pdf`;
    await enviarArquivoProducao(caminho, new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), 'application/pdf');
    const r = await registrarPdfGrupo(db(), acesso, eventoId, caminho);
    revalidar();
    return r.versao === 1
      ? 'Ficha pronta. PDF do grupo gerado; copie o link e envie no grupo.'
      : `Ficha pronta. PDF do grupo versão ${r.versao} gerado; o link anterior parou de funcionar.`;
  });
}

export async function revogarLinkAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await revogarLink(db(), await obterAcesso(), texto(f, 'eventoId'));
    revalidar();
    return 'Link do grupo desligado.';
  });
}

/** Link do roteiro do dia: reaproveita o que está em vigor; sem ele, gera um novo (o caminho vai para a tela copiar). */
export async function linkDoRoteiroAcao(eventoId: string): Promise<{ erro?: string; caminho?: string }> {
  const r = await rodar(async () => {
    const acesso = await obterAcesso();
    const l = (await linkAtivoRoteiro(db(), acesso, eventoId)) ?? (await gerarLinkRoteiro(db(), acesso, eventoId));
    return `/roteiro/${l.token}`;
  });
  return r.erro ? { erro: r.erro } : { caminho: r.ok };
}

export async function revogarLinkRoteiroAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await revogarLinkRoteiro(db(), await obterAcesso(), texto(f, 'eventoId'));
    revalidar();
    return 'Link do roteiro desligado.';
  });
}
