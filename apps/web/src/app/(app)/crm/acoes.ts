'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  adicionarContato,
  anotar,
  apagarFiltro,
  aplicarConsultaCnpj,
  corrigirLocalizacao,
  localizarPendentes,
  salvarFiltro,
  criarCliente,
  criarEtiqueta,
  criarHold,
  criarLinkDatasLivres,
  criarNegociacao,
  definirEtiquetas,
  definirProximaAtividade,
  desativarLinkDatasLivres,
  editarCliente,
  editarNegociacao,
  ETAPAS,
  importarClientes,
  lerPlanilha,
  liberarHold,
  listarLinksDatasLivres,
  moverEtapa,
  previaImportacao,
  removerContato,
  transferirCarteira,
  type Etapa,
  type Origem,
  type PreviaImportacao,
} from '@djboss/crm';
import { hojeEmSaoPaulo, paraCentavos } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

const revalidar = () => revalidatePath('/', 'layout');

function contatoDoFormulario(f: FormData) {
  return {
    responsavel: texto(f, 'responsavel'),
    cargo: texto(f, 'cargo'),
    whatsapp: texto(f, 'whatsapp'),
    email: texto(f, 'email'),
    instagram: texto(f, 'instagram'),
    outros: texto(f, 'outros'),
  };
}

export async function criarClienteAcao(_: Resultado, f: FormData): Promise<Resultado> {
  let id = '';
  const contato = contatoDoFormulario(f);
  const temContato = Object.values(contato).some(Boolean);
  const r = await rodar(async () => {
    id = await criarCliente(db(), await obterAcesso(), {
      nome: texto(f, 'nome'),
      cidade: texto(f, 'cidade'),
      uf: texto(f, 'uf'),
      cnpj: texto(f, 'cnpj'),
      tipoPessoa: texto(f, 'cnpj') ? 'pj' : null,
      ...(temContato && { contato }),
    });
    revalidar();
  });
  if (r.erro) return r;
  redirect(`/crm/${id}`);
}

export async function editarClienteAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await editarCliente(db(), await obterAcesso(), texto(f, 'id'), {
      nome: texto(f, 'nome'),
      fantasia: texto(f, 'fantasia'),
      razaoSocial: texto(f, 'razaoSocial'),
      tipoPessoa: texto(f, 'tipoPessoa') as 'pf' | 'pj' | '',
      cnpj: texto(f, 'cnpj'),
      endereco: texto(f, 'endereco'),
      cidade: texto(f, 'cidade'),
      uf: texto(f, 'uf'),
      capacidade: texto(f, 'capacidade'),
      diasFuncionamento: f.getAll('dias').map(String),
      observacoes: texto(f, 'observacoes'),
    });
    revalidar();
    return 'Cadastro salvo.';
  });
}

export async function consultarCnpjAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await aplicarConsultaCnpj(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Dados da Receita atualizados.';
  });
}

export async function adicionarContatoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await adicionarContato(db(), await obterAcesso(), texto(f, 'clienteId'), contatoDoFormulario(f));
    revalidar();
    return 'Contato adicionado.';
  });
}

export async function removerContatoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerContato(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Contato removido (fica guardado no histórico).';
  });
}

export async function definirEtiquetasAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await definirEtiquetas(db(), await obterAcesso(), texto(f, 'clienteId'), f.getAll('etiquetas').map(String));
    revalidar();
    return 'Etiquetas salvas.';
  });
}

export async function criarEtiquetaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await criarEtiqueta(db(), await obterAcesso(), { nome: texto(f, 'nome'), grupo: texto(f, 'grupo'), cor: texto(f, 'cor') });
    revalidar();
    return 'Etiqueta criada.';
  });
}

export async function transferirCarteiraAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await transferirCarteira(db(), await obterAcesso(), texto(f, 'clienteId'), texto(f, 'para'), texto(f, 'motivo'));
    revalidar();
    return 'Cliente transferido.';
  });
}

// ---------------------------------------------------------------------------
// Funil e holds
// ---------------------------------------------------------------------------

function dadosDaNegociacao(f: FormData) {
  const valor = texto(f, 'valor');
  return {
    titulo: texto(f, 'titulo'),
    origem: (texto(f, 'origem') || 'outro') as Origem,
    dataDesejada: texto(f, 'dataDesejada'),
    tipoEvento: texto(f, 'tipoEvento'),
    valorCentavos: valor ? paraCentavos(valor) : null,
    observacoes: texto(f, 'observacoes'),
  };
}

export async function criarNegociacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  let id = '';
  const r = await rodar(async () => {
    id = await criarNegociacao(db(), await obterAcesso(), { clienteId: texto(f, 'clienteId'), ...dadosDaNegociacao(f) });
    revalidar();
  });
  if (r.erro) return r;
  redirect(`/crm/negociacao/${id}`);
}

export async function editarNegociacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await editarNegociacao(db(), await obterAcesso(), texto(f, 'id'), dadosDaNegociacao(f));
    revalidar();
    return 'Negociação salva.';
  });
}

export async function moverEtapaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const etapa = texto(f, 'etapa') as Etapa;
    await moverEtapa(db(), await obterAcesso(), texto(f, 'id'), etapa, texto(f, 'motivo'));
    revalidar();
    return `Movida para ${ETAPAS.find((e) => e.valor === etapa)?.texto ?? etapa}.`;
  });
}

export async function definirProximaAtividadeAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await definirProximaAtividade(db(), await obterAcesso(), texto(f, 'id'), {
      texto: texto(f, 'texto') || null,
      data: texto(f, 'data') || null,
    });
    revalidar();
    return 'Próxima atividade salva.';
  });
}

export async function anotarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await anotar(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'texto'));
    revalidar();
    return 'Anotação registrada.';
  });
}

export async function criarHoldAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await criarHold(db(), await obterAcesso(), texto(f, 'negociacaoId'), { data: texto(f, 'data'), validade: texto(f, 'validade') }, hojeEmSaoPaulo());
    revalidar();
    return 'Data segurada (hold).';
  });
}

export async function liberarHoldAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await liberarHold(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'motivo'));
    revalidar();
    return 'Data liberada.';
  });
}

// ---------------------------------------------------------------------------
// Filtros salvos e localização das cidades (busca de dobra)
// ---------------------------------------------------------------------------

export async function salvarFiltroAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const semShow = texto(f, 'semShow');
    await salvarFiltro(db(), await obterAcesso(), texto(f, 'nome'), {
      termo: texto(f, 'busca'),
      cidade: texto(f, 'cidade'),
      uf: texto(f, 'uf'),
      etiquetaId: texto(f, 'etiqueta'),
      estagioId: texto(f, 'estagio'),
      dia: texto(f, 'dia'),
      semShowMeses: semShow ? Number(semShow) : undefined,
      incompletos: texto(f, 'incompletos') === '1' || undefined,
    });
    revalidar();
    return 'Filtro salvo. Ele aparece em "Meus filtros".';
  });
}

export async function apagarFiltroAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await apagarFiltro(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Filtro apagado.';
  });
}

export async function localizarCidadesAcao(_: Resultado): Promise<Resultado> {
  return rodar(async () => {
    const r = await localizarPendentes(db(), await obterAcesso());
    revalidar();
    const partes = [`${r.localizadas} ${r.localizadas === 1 ? 'cidade localizada' : 'cidades localizadas'}`];
    if (r.naoAchadas.length) partes.push(`não achadas: ${r.naoAchadas.join(', ')} (corrija à mão)`);
    if (r.restantes) partes.push(`faltam ${r.restantes}: clique de novo para continuar`);
    return `${partes.join('; ')}.`;
  });
}

export async function corrigirLocalizacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await corrigirLocalizacao(db(), await obterAcesso(), texto(f, 'cidade'), texto(f, 'uf') || null, texto(f, 'coordenadas'));
    revalidar();
    return 'Localização corrigida.';
  });
}

// ---------------------------------------------------------------------------
// Importação: prévia (não grava) e confirmação
// ---------------------------------------------------------------------------

export type EstadoImportacao = Resultado & { previa?: PreviaImportacao; tabela?: string };

export async function previaImportacaoAcao(_: EstadoImportacao, f: FormData): Promise<EstadoImportacao> {
  let previa: PreviaImportacao | undefined;
  let tabela: string[][] = [];
  const r = await rodar(async () => {
    const arquivo = f.get('planilha');
    if (!(arquivo instanceof File) || arquivo.size === 0) throw new Error('Escolha a planilha (.xlsx ou .csv).');
    if (arquivo.size > 5 * 1024 * 1024) throw new Error('Planilha grande demais: no máximo 5 MB.');
    tabela = await lerPlanilha(arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
    previa = await previaImportacao(db(), await obterAcesso(), tabela);
    return 'Confira a prévia antes de importar.';
  });
  return r.erro ? r : { ...r, previa, tabela: JSON.stringify(tabela) };
}

export async function importarClientesAcao(_: EstadoImportacao, f: FormData): Promise<EstadoImportacao> {
  return rodar(async () => {
    let tabela: unknown;
    try {
      tabela = JSON.parse(texto(f, 'tabela'));
    } catch {
      tabela = null;
    }
    if (!Array.isArray(tabela) || !tabela.every((l) => Array.isArray(l) && l.every((c) => typeof c === 'string'))) {
      throw new Error('Envie a planilha de novo para ver a prévia.');
    }
    const r = await importarClientes(db(), await obterAcesso(), tabela as string[][]);
    revalidar();
    const partes = [`${r.importados} ${r.importados === 1 ? 'cliente importado' : 'clientes importados'}`];
    if (r.duplicados) partes.push(`${r.duplicados} já cadastrados (pulados)`);
    if (r.erros) partes.push(`${r.erros} com erro (pulados)`);
    return `${partes.join(', ')}.`;
  });
}

/** Cria um link público de datas livres (1 a 12 meses). */
export async function criarLinkDatasLivresAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const meses = f.getAll('meses').map(String);
    const expiraEm = texto(f, 'expiraEm');
    const id = await criarLinkDatasLivres(db(), await obterAcesso(), meses, expiraEm);
    revalidar();
    return `Link criado: ${id}`;
  });
}

/** Desativa um link público de datas livres. */
export async function desativarLinkDatasLivresAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desativarLinkDatasLivres(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Link desativado.';
  });
}

/** Lista os links públicos de datas livres. */
export async function linksDatasLivresAcao(): Promise<{ id: string; token: string; meses: string[]; expiraEm: string; desativadoEm: string | null; criadoEm: string }[]> {
  return listarLinksDatasLivres(db(), await obterAcesso());
}
