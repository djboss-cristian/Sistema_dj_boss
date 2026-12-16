'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { salvarMinhaPreferencia, tem } from '@djboss/core';
import {
  adicionarDeslocamento,
  adicionarEquipe,
  bpDePercentual,
  cancelarEvento,
  cancelarRecibo,
  criarEvento,
  definirParcelas,
  desligarLinkAgenda,
  duplicarEvento,
  editarEvento,
  gerarLinkAgenda,
  gerarRecibo,
  lancarDiarias,
  lancarValorDaEquipe,
  linkAtivoAgenda,
  listarRecibosDoShow,
  removerDeslocamento,
  removerEquipe,
  salvarAcerto,
  TIPOS_DESLOCAMENTO,
  type EdicaoEvento,
} from '@djboss/eventos';
import { paraCentavos } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { limitesDeSessao } from '@/lib/limites-sessao';
import { parcelasDoFormulario } from '@/lib/parcelas';
import { obterAcesso } from '@/lib/sessao';

const revalidar = () => revalidatePath('/', 'layout');

/** À vista ou parcelado: refaz os recebimentos do cachê (o que já foi recebido não muda). */
export async function definirParcelasAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const parcelas = parcelasDoFormulario(f);
    await definirParcelas(db(), await obterAcesso(), texto(f, 'eventoId'), parcelas);
    revalidar();
    return parcelas.length ? `Cachê dividido em ${parcelas.length} parcelas.` : 'Cachê à vista.';
  });
}

/** Valor opcional: vazio ou zero ("0", "0,00") vira 0. */
const valorOuZero = (t: string) => (/^(R\$)?[\s0.,]*$/i.test(t) ? 0 : paraCentavos(t));

/** Campos do formulário do show. Cachê, ajuda, comissão e vendedor só vão quando o campo existe na tela. */
function dadosDoEvento(f: FormData): EdicaoEvento {
  const cache = texto(f, 'cache');
  const ajuda = texto(f, 'ajuda');
  const comissao = f.has('comissao') ? bpDePercentual(texto(f, 'comissao')) : null;
  return {
    nome: texto(f, 'nome'),
    data: texto(f, 'data'),
    inicio: texto(f, 'inicio'),
    fim: texto(f, 'fim'),
    cidade: texto(f, 'cidade'),
    uf: texto(f, 'uf'),
    local: texto(f, 'local'),
    contratante: texto(f, 'contratante'),
    status: texto(f, 'status') as 'verde' | 'amarelo',
    prazoReserva: texto(f, 'prazoReserva'),
    observacoes: texto(f, 'observacoes'),
    ...(f.has('cache') && { cacheCentavos: cache ? paraCentavos(cache) : null }),
    ...(f.has('ajuda') && { ajudaCustoCentavos: valorOuZero(ajuda) }),
    ...(f.has('vendedorId') && { vendedorId: texto(f, 'vendedorId') }),
    ...(f.has('artistaId') && { artistaId: texto(f, 'artistaId') }),
    ...(f.has('clienteId') && { clienteId: texto(f, 'clienteId') }),
    // Comissão em branco: o show novo fica com a padrão da Configuração; na edição, não muda.
    ...(comissao != null && { comissaoBp: comissao }),
  };
}

export async function criarEventoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  let id = '';
  const r = await rodar(async () => {
    id = await criarEvento(db(), await obterAcesso(), dadosDoEvento(f) as Parameters<typeof criarEvento>[2]);
    revalidar();
  });
  if (r.erro) return r;
  redirect(`/eventos/${id}`);
}

/** Copia o show para uma nova data e abre a cópia. */
export async function duplicarEventoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  let id = '';
  const r = await rodar(async () => {
    id = await duplicarEvento(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'novaData'));
    revalidar();
  });
  if (r.erro) return r;
  redirect(`/eventos/${id}`);
}

export async function editarEventoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await editarEvento(db(), await obterAcesso(), texto(f, 'id'), dadosDoEvento(f));
    revalidar();
    return 'Show atualizado.';
  });
}

export async function cancelarEventoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await cancelarEvento(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'motivo'));
    revalidar();
    return 'Show cancelado. Cachê, ajuda de custo e comissão previstos foram cancelados no financeiro.';
  });
}

export async function adicionarEquipeAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const acesso = await obterAcesso();
    const quem = texto(f, 'quem');
    const valor = texto(f, 'valor');
    const comValor = valor !== '' && tem(acesso, 'financeiro', 'editar');
    await adicionarEquipe(db(), acesso, texto(f, 'eventoId'), {
      usuarioId: quem.startsWith('u:') ? quem.slice(2) : '',
      pessoaId: quem.startsWith('p:') ? quem.slice(2) : '',
      nome: quem ? '' : texto(f, 'nome'),
      funcao: texto(f, 'funcao'),
      valorCentavos: comValor ? paraCentavos(valor) : null,
    });
    revalidar();
    return comValor ? 'Pessoa escalada. A despesa prevista entrou no financeiro.' : 'Pessoa escalada.';
  });
}

export async function lancarValorDaEquipeAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await lancarValorDaEquipe(db(), await obterAcesso(), texto(f, 'id'), paraCentavos(texto(f, 'valor')));
    revalidar();
    return 'Despesa prevista lançada.';
  });
}

/** Uma despesa prevista de diária por pessoa da equipe (dias × valor por dia). */
export async function lancarDiariasAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const r = await lancarDiarias(db(), await obterAcesso(), {
      eventoId: texto(f, 'eventoId'),
      dias: Number(texto(f, 'dias')),
      valorDiaCentavos: paraCentavos(texto(f, 'valorDia')),
      categoriaId: texto(f, 'categoriaId'),
    });
    revalidar();
    const criadas = r.criados === 1 ? '1 diária lançada' : `${r.criados} diárias lançadas`;
    if (r.jaTinham === 0) return `${criadas}.`;
    return `${criadas}. ${r.jaTinham === 1 ? '1 pessoa já tinha diária' : `${r.jaTinham} pessoas já tinham diária`}.`;
  });
}

/** Acerto pós-show: extras, descontos e reembolso do contratante viram lançamentos previstos do show. */
export async function salvarAcertoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await salvarAcerto(db(), await obterAcesso(), texto(f, 'eventoId'), {
      extrasCentavos: valorOuZero(texto(f, 'extras')),
      descontosCentavos: valorOuZero(texto(f, 'descontos')),
      reembolsoCentavos: valorOuZero(texto(f, 'reembolso')),
      observacao: texto(f, 'observacao'),
    });
    revalidar();
    return 'Acerto salvo.';
  });
}

export async function removerEquipeAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerEquipe(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Removido da equipe.';
  });
}

export async function adicionarDeslocamentoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await adicionarDeslocamento(db(), await obterAcesso(), texto(f, 'eventoId'), {
      tipo: texto(f, 'tipo') as (typeof TIPOS_DESLOCAMENTO)[number],
      origem: texto(f, 'origem'),
      destino: texto(f, 'destino'),
      saida: texto(f, 'saida'),
      chegada: texto(f, 'chegada'),
    });
    revalidar();
    return 'Deslocamento registrado.';
  });
}

export async function removerDeslocamentoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await removerDeslocamento(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return 'Deslocamento removido.';
  });
}

/** Guarda a vista preferida da agenda. Se falhar, a tela já mudou: quem chama ignora o erro. */
export async function salvarVistaAgendaAcao(vista: 'calendario' | 'cascata'): Promise<Resultado> {
  return rodar(async () => {
    const a = await obterAcesso();
    await salvarMinhaPreferencia(db(), a, 'agenda_vista', vista, await limitesDeSessao());
  });
}

/** Link do calendário da pessoa: mostra o que está em vigor ou, sem ele, gera um (o caminho vai para a tela). */
export async function linkDaAgendaAcao(novo = false): Promise<{ erro?: string; caminho?: string }> {
  const r = await rodar(async () => {
    const acesso = await obterAcesso();
    const token = (!novo && (await linkAtivoAgenda(db(), acesso))) || (await gerarLinkAgenda(db(), acesso));
    return `/agenda/${token}`;
  });
  return r.erro ? { erro: r.erro } : { caminho: r.ok };
}

export async function desligarLinkAgendaAcao(): Promise<Resultado> {
  return rodar(async () => {
    await desligarLinkAgenda(db(), await obterAcesso());
    return 'Link desligado. O calendário deixa de atualizar.';
  });
}

/** Gera o recibo do show com número sequencial e abre a edição da cópia. */
export async function gerarReciboAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const id = await gerarRecibo(db(), await obterAcesso(), texto(f, 'id'));
    revalidar();
    return `Recibo #${id.numeroSequencial} gerado.`;
  });
}

/** Cancela o recibo do show, registrando o motivo. Não apaga nada. */
export async function cancelarReciboAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await cancelarRecibo(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'motivo'));
    revalidar();
    return 'Recibo cancelado com o motivo informado.';
  });
}

/** Lista os recibos do show (ativos e cancelados). */
export async function recibosDoShowAcao(id: string): Promise<{ id: string; numeroSequencial: number; valorCentavos: number; recebidoEm: string; canceladoEm: string | null }[]> {
  const recibos = await listarRecibosDoShow(db(), await obterAcesso(), id);
  return recibos.map((r) => ({
    id: r.id,
    numeroSequencial: r.numeroSequencial,
    valorCentavos: r.valorCentavos,
    recebidoEm: r.recebidoEm,
    canceladoEm: r.canceladoEm ?? null,
  }));
}
