'use server';
import { revalidatePath } from 'next/cache';
import { tem } from '@djboss/core';
import { lerPlanilha } from '@djboss/crm';
import {
  conciliarTransacao,
  criarRegraDoMovimento,
  desfazerJuncao,
  criarConexao,
  desligarConexao,
  hojeEmSaoPaulo,
  ignorarTransacao,
  importarTransacoes,
  juntarTransacao,
  lancarTransacao,
  lerExtratoCsv,
  lerOfx,
  MSG_REGRA_REPETIDA,
  PedidoInvalido,
  ligarComprasAoCartao,
  listarConexoes,
  naoEhNenhumDestes,
  previaExtratoCsv,
  registrarConexaoPluggy,
  sincronizarConexao,
  sugerirColunasExtrato,
  splitTransacao,
  type MapaExtrato,
  type ParteSplit,
  type PreviaExtrato,
} from '@djboss/financeiro';
import { ClientePluggy, pluggyConfigurada } from '@djboss/financeiro/bancos';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { buscarNoBanco } from '@/lib/bancos';
import { escopoAtual } from '@/lib/escopo';
import { obterAcesso } from '@/lib/sessao';

const revalidar = () => revalidatePath('/', 'layout');
const vazio = (v: string) => (v ? v : null);

function resumoImportacao(r: { novas: number; repetidas: number; cartoesNaoIdentificados: string[] }): string {
  const partes = [`${r.novas} movimento${r.novas === 1 ? '' : 's'} novo${r.novas === 1 ? '' : 's'} para conferir`];
  if (r.repetidas) partes.push(`${r.repetidas} já estava${r.repetidas === 1 ? '' : 'm'} importado${r.repetidas === 1 ? '' : 's'}`);
  if (r.cartoesNaoIdentificados.length) partes.push(`cartão final ${r.cartoesNaoIdentificados.join(', ')} ainda não cadastrado`);
  return partes.join(' · ') + '.';
}

/** Arquivo OFX do internet banking (Viacredi ou qualquer banco que não conecte). */
export async function importarOfxAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const arquivo = f.get('arquivo');
    if (!(arquivo instanceof File) || arquivo.size === 0) throw new Error('Escolha o arquivo OFX exportado do banco.');
    if (arquivo.size > 10 * 1024 * 1024) throw new Error('Arquivo grande demais (máximo 10 MB). Exporte um período menor.');
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    // OFX de banco brasileiro costuma vir em Latin-1; se não for UTF-8 válido, lê como Latin-1.
    let conteudo: string;
    try {
      conteudo = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      conteudo = new TextDecoder('latin1').decode(bytes);
    }
    const extrato = lerOfx(conteudo);
    if (!extrato.transacoes.length) throw new Error('Nenhum movimento encontrado no arquivo. Confira se é um OFX de extrato ou de fatura.');
    const r = await importarTransacoes(db(), acesso, {
      provedor: 'ofx',
      escopo: await escopoAtual(),
      contaId: vazio(texto(f, 'contaId')),
      cartaoId: vazio(texto(f, 'cartaoId')),
      transacoes: extrato.transacoes,
    });
    revalidar();
    return `Arquivo lido (${extrato.tipo === 'cartao' ? 'fatura de cartão' : 'extrato de conta'}): ${resumoImportacao(r)}`;
  });
}

/** Registra uma conexão das APIs PJ (a conta do app que recebe os movimentos). Open Finance vai pelo widget. */
export async function criarConexaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const provedor = texto(f, 'provedor');
    if (provedor !== 'sicredi_pj' && provedor !== 'inter_pj') throw new Error('Para Open Finance, use o botão "Autorizar banco".');
    await criarConexao(db(), acesso, {
      provedor,
      escopo: await escopoAtual(),
      nome: texto(f, 'nome'),
      contaId: vazio(texto(f, 'contaId')),
    });
    revalidar();
    return 'Conexão salva. Use "Buscar movimentos agora" para trazer os últimos 90 dias.';
  });
}

/** "Buscar movimentos agora": desde a última busca (com folga); autorização vencida pausa a busca. */
export async function sincronizarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  const r = await rodar(async () => {
    const res = await sincronizarConexao(db(), await obterAcesso(), texto(f, 'id'), hojeEmSaoPaulo(), buscarNoBanco);
    return resumoImportacao(res);
  });
  revalidar();
  return r;
}

/** Desliga a conexão; na Pluggy, revoga a autorização antes. */
export async function desligarConexaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desligarConexao(db(), await obterAcesso(), texto(f, 'id'), async (c) => {
      if (!pluggyConfigurada()) throw new Error('Pluggy sem chaves configuradas: não dá para revogar a autorização agora.');
      await new ClientePluggy().apagarItem(c.idExterno!);
    });
    revalidar();
    return 'Conexão desligada e autorização revogada. Os movimentos já importados continuam aqui.';
  });
}

// ---------------------------------------------------------------------------
// Pluggy Connect (widget de autorização)
// ---------------------------------------------------------------------------

/** Token de uso único (30 min) para abrir o widget. As chaves da Pluggy nunca saem do servidor. */
export async function tokenPluggyAcao(itemId: string | null): Promise<{ token?: string; erro?: string }> {
  try {
    const acesso = await obterAcesso();
    if (!tem(acesso, 'financeiro', 'editar')) return { erro: 'Você não tem permissão para conectar bancos.' };
    if (!pluggyConfigurada()) return { erro: 'Faltam as chaves da Pluggy no servidor (PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET).' };
    if (itemId) await exigirConexaoPluggy(acesso, itemId);
    return { token: await new ClientePluggy().connectToken(itemId ?? undefined) };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Não foi possível falar com a Pluggy.' };
  }
}

async function exigirConexaoPluggy(acesso: Awaited<ReturnType<typeof obterAcesso>>, itemId: string) {
  const conexoes = await listarConexoes(db(), acesso);
  if (!conexoes.some((c) => c.provedor === 'pluggy' && c.idExterno === itemId)) throw new Error('Conexão não encontrada.');
}

/** Depois do widget: guarda só o id do item e a validade do consentimento (lida na própria Pluggy). */
export async function salvarAutorizacaoPluggyAcao(itemId: string, nome: string): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    if (!pluggyConfigurada()) throw new Error('Faltam as chaves da Pluggy no servidor.');
    const item = await new ClientePluggy().item(itemId);
    const r = await registrarConexaoPluggy(db(), acesso, {
      escopo: await escopoAtual(),
      nome: nome.trim() || item.banco || 'Banco (Open Finance)',
      itemId: item.id,
      consentimentoExpiraEm: item.consentimentoExpiraEm,
    });
    revalidar();
    return r.renovada ? 'Autorização renovada. A busca de movimentos voltou a funcionar.' : 'Banco autorizado. Use "Buscar movimentos agora".';
  });
}

// ---------------------------------------------------------------------------
// Extrato em CSV (contingência)
// ---------------------------------------------------------------------------

export interface EstadoCsv extends Resultado {
  tabela?: string;
  colunas?: string[];
  mapa?: MapaExtrato;
  nomeArquivo?: string;
  previa?: PreviaExtrato;
}

const CAMPOS_MAPA = ['data', 'descricao', 'valor', 'entrada', 'saida'] as const;

function mapaDoFormulario(f: FormData): MapaExtrato {
  const m = {} as MapaExtrato;
  for (const k of CAMPOS_MAPA) {
    const v = texto(f, `coluna_${k}`);
    m[k] = v === '' ? null : Number(v);
  }
  return m;
}

export async function previaCsvAcao(anterior: EstadoCsv, f: FormData): Promise<EstadoCsv> {
  try {
    const acesso = await obterAcesso();
    const arquivo = f.get('arquivo');
    let tabela: string[][];
    let mapa: MapaExtrato;
    let nomeArquivo: string;
    if (arquivo instanceof File && arquivo.size > 0) {
      if (arquivo.size > 5 * 1024 * 1024) throw new Error('Arquivo grande demais (máximo 5 MB). Exporte um período menor.');
      tabela = await lerPlanilha(arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
      if (tabela.length < 2) throw new Error('O arquivo não tem movimentos.');
      mapa = sugerirColunasExtrato(tabela[0]!);
      nomeArquivo = arquivo.name;
    } else {
      tabela = JSON.parse(texto(f, 'tabela') || '[]') as string[][];
      if (!tabela.length) throw new Error('Escolha o arquivo do extrato.');
      mapa = mapaDoFormulario(f);
      nomeArquivo = texto(f, 'nomeArquivo') || anterior.nomeArquivo || 'extrato.csv';
    }
    const base: EstadoCsv = { tabela: JSON.stringify(tabela), colunas: tabela[0], mapa, nomeArquivo };
    try {
      return { ...base, previa: await previaExtratoCsv(db(), acesso, tabela, mapa) };
    } catch (e) {
      return { ...base, erro: e instanceof Error ? e.message : 'Não foi possível ler o extrato.' };
    }
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Não foi possível ler o arquivo.' };
  }
}

export async function importarCsvAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const tabela = JSON.parse(texto(f, 'tabela') || '[]') as string[][];
    const { transacoes } = lerExtratoCsv(tabela, mapaDoFormulario(f));
    if (!transacoes.length) throw new Error('Nenhum movimento válido no arquivo.');
    const r = await importarTransacoes(db(), acesso, {
      provedor: 'csv',
      escopo: await escopoAtual(),
      contaId: vazio(texto(f, 'contaId')),
      transacoes,
    });
    revalidar();
    return `Extrato importado: ${resumoImportacao(r)}`;
  });
}

export async function lancarTransacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const categoriaId = texto(f, 'categoriaId');
    if (!categoriaId) throw new Error('Escolha a categoria.');
    // A subcategoria da regra só vale se a pessoa manteve a categoria da regra.
    const subcategoriaId = categoriaId === texto(f, 'regraCategoriaId') ? vazio(texto(f, 'regraSubcategoriaId')) : null;
    const acesso = await obterAcesso();
    const id = texto(f, 'id');
    await lancarTransacao(db(), acesso, id, {
      categoriaId,
      subcategoriaId,
      cartaoId: vazio(texto(f, 'cartaoId')),
      descricao: texto(f, 'descricao'),
    });
    revalidar();
    if (texto(f, 'sempreUsar') !== 'on') return 'Lançado.';
    // O lançamento já foi feito: um problema na regra não o desfaz, só é avisado.
    try {
      await criarRegraDoMovimento(db(), acesso, id, texto(f, 'textoRegra'));
      revalidar();
      return 'Lançado. Regra criada: os próximos movimentos com esse texto já vêm com esta categoria.';
    } catch (e) {
      if (e instanceof PedidoInvalido && e.message === MSG_REGRA_REPETIDA) return 'Lançado. Já existia uma regra para esse texto.';
      if (e instanceof PedidoInvalido) return `Lançado, mas a regra não foi criada: ${e.message}`;
      console.error(e);
      return 'Lançado, mas não foi possível criar a regra.';
    }
  });
}

export async function conciliarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await conciliarTransacao(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'lancamentoId'));
    revalidar();
    return 'Ligado ao lançamento que já existia.';
  });
}

/** Depois de cadastrar um cartão, liga a ele as compras importadas com o mesmo final. */
export async function ligarCartoesAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    let total = 0;
    for (const id of f.getAll('cartaoId').map(String)) total += await ligarComprasAoCartao(db(), acesso, id);
    revalidar();
    return total ? `${total} compra${total === 1 ? '' : 's'} ligada${total === 1 ? '' : 's'} ao cartão.` : 'Nenhuma compra com o final de um cartão cadastrado.';
  });
}

export async function ignorarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await ignorarTransacao(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Ignorado.';
  });
}

/** Resolve uma dúvida: junta o movimento com o candidato escolhido (um lançamento ou o grupo de um cupom). */
export async function juntarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await juntarTransacao(db(), await obterAcesso(), texto(f, 'id'), f.getAll('lancamentoId').map(String).filter(Boolean));
    revalidar();
    return 'Juntado.';
  });
}

/** "Não é nenhum destes": o movimento sai das dúvidas e segue em "No banco, sem lançamento". */
export async function naoEhNenhumDestesAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await naoEhNenhumDestes(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Certo. O movimento segue em "No banco, sem lançamento".';
  });
}

export async function desfazerJuncaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desfazerJuncao(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Junção desfeita.';
  });
}

export async function splitTransacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const id = texto(f, 'id');
    const valores = f.getAll('valor').map((v) => Number(v));
    const categorias = f.getAll('categoriaId').map(String);
    const subcategorias = f.getAll('subcategoriaId').map(String);
    const descricoes = f.getAll('descricao').map(String);
    if (valores.length < 2) throw new Error('Informe ao menos duas partes.');
    const partes: ParteSplit[] = valores.map((v, i) => ({
      valorCentavos: Math.round(v * 100),
      categoriaId: categorias[i]!,
      subcategoriaId: subcategorias[i] || null,
      descricao: descricoes[i] || undefined,
    }));
    const ids = await splitTransacao(db(), acesso, id, partes);
    revalidar();
    return `Dividido em ${ids.length} lançamentos.`;
  });
}

/** "Sempre usar esta categoria": cria a regra com a categoria do lançamento que saiu deste movimento. */
export async function sempreUsarCategoriaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await criarRegraDoMovimento(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'texto'));
    revalidar();
    return 'Regra criada. Os próximos movimentos com esse texto já vêm com esta categoria.';
  });
}
