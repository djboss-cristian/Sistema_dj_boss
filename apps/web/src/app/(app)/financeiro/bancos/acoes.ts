'use server';
import { revalidatePath } from 'next/cache';
import {
  conciliarTransacao,
  criarConexao,
  desligarConexao,
  hojeEmSaoPaulo,
  ignorarTransacao,
  importarTransacoes,
  lancarTransacao,
  lerOfx,
  ligarComprasAoCartao,
  obterConexao,
  registrarSincronizacao,
  somarDias,
  type TransacaoExterna,
} from '@djboss/financeiro';
import { ClienteInterPj, ClientePluggy, ClienteSicrediPj } from '@djboss/financeiro/bancos';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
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

/** Registra uma conexão (Pluggy: id do item autorizado; APIs PJ: a conta do app que recebe os movimentos). */
export async function criarConexaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const provedor = texto(f, 'provedor') as 'pluggy' | 'sicredi_pj' | 'inter_pj';
    if (provedor === 'pluggy' && !texto(f, 'idExterno')) throw new Error('Informe o id do item autorizado na Pluggy.');
    await criarConexao(db(), acesso, {
      provedor,
      escopo: await escopoAtual(),
      nome: texto(f, 'nome'),
      idExterno: vazio(texto(f, 'idExterno')),
      contaId: vazio(texto(f, 'contaId')),
    });
    revalidar();
    return 'Conexão salva. Use "Buscar movimentos" para trazer os últimos 90 dias.';
  });
}

export async function sincronizarAcao(_: Resultado, f: FormData): Promise<Resultado> {
  const acesso = await obterAcesso();
  const id = texto(f, 'id');
  const r = await rodar(async () => {
    const c = await obterConexao(db(), acesso, id);
    const ate = hojeEmSaoPaulo();
    const de = somarDias(ate, -90);
    let transacoes: TransacaoExterna[] = [];
    if (c.provedor === 'pluggy') {
      if (!c.idExterno) throw new Error('Conexão sem o id do item da Pluggy.');
      const cliente = new ClientePluggy();
      for (const conta of await cliente.contas(c.idExterno)) transacoes.push(...(await cliente.transacoes(conta, de, ate)));
    } else if (c.provedor === 'inter_pj') {
      transacoes = await new ClienteInterPj().transacoes(de, ate);
    } else if (c.provedor === 'sicredi_pj') {
      transacoes = await new ClienteSicrediPj().transacoes(de, ate);
    } else {
      throw new Error('Esta conexão é por arquivo OFX: use a importação de arquivo.');
    }
    const res = await importarTransacoes(db(), acesso, {
      provedor: c.provedor,
      escopo: c.escopo,
      conexaoId: c.id,
      contaId: c.contaId,
      transacoes,
    });
    await registrarSincronizacao(db(), acesso, c.id, null);
    revalidar();
    return resumoImportacao(res);
  });
  if (r.erro) {
    await registrarSincronizacao(db(), acesso, id, r.erro).catch(() => {});
    revalidar();
  }
  return r;
}

export async function desligarConexaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await desligarConexao(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Conexão desligada. Os movimentos já importados continuam aqui.';
  });
}

export async function lancarTransacaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const categoriaId = texto(f, 'categoriaId');
    if (!categoriaId) throw new Error('Escolha a categoria.');
    await lancarTransacao(db(), await obterAcesso(), texto(f, 'id'), {
      categoriaId,
      cartaoId: vazio(texto(f, 'cartaoId')),
      descricao: texto(f, 'descricao'),
    });
    revalidar();
    return 'Lançado.';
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
