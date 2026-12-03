/**
 * Assistente com IA (Fase 8): a IA só traduz a pergunta em filtros. O sistema mostra os critérios,
 * a pessoa confirma e a busca roda aqui dentro, com as funções e permissões de sempre.
 * A IA nunca vê clientes, contatos, valores nem resultados: recebe só a pergunta, a data de hoje
 * e os nomes das opções (etiquetas, estágios, categorias) que a pessoa pode usar.
 */
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@djboss/db';
import { assistenteRegistro } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigir, tem, type Acesso } from '@djboss/core';
import { DIAS_SEMANA, esquemaCriterios, listarClientes, listarEtiquetas, type CriteriosFiltro } from '@djboss/crm';
import { listarEventos } from '@djboss/eventos';
import { hojeEmSaoPaulo, listarCategorias, listarLancamentos, somarDias } from '@djboss/financeiro';
import { esquemaFiltrosEventos, esquemaFiltrosFinanceiro } from './validar';
import { lerStatusLimite, verificarEConsumir } from './limites';

export const TAMANHO_MAXIMO_PERGUNTA = 300;
export const MAXIMO_ITENS = 100;

export type Assunto = 'clientes' | 'agenda' | 'lancamentos';

/** Tudo o que sai do sistema para a IA. Nada além disto. */
export interface PedidoTraducao {
  pergunta: string;
  hoje: string;
  assuntos: Assunto[];
  etiquetas: string[];
  estagios: string[];
  categorias: string[];
}

export type Tradutor = (p: PedidoTraducao) => Promise<{ saida: unknown; tokensEntrada: number; tokensSaida: number }>;

// ---------------------------------------------------------------------------
// O que a IA devolve (validado aqui; nada da IA é usado sem passar por isto)
// ---------------------------------------------------------------------------

const texto = z.string().nullable();
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();

export const esquemaSaidaIA = z.object({
  assunto: z.enum(['clientes', 'agenda', 'lancamentos', 'sem_acesso', 'nao_entendi']),
  clientes: z
    .object({
      uf: texto,
      cidade: texto,
      dia: z.enum(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']).nullable(),
      semShowMeses: z.number().int().nullable(),
      etiqueta: texto,
      estagio: texto,
      incompletos: z.boolean().nullable(),
      nome: texto,
    })
    .nullable(),
  agenda: z
    .object({
      de: dataIso,
      ate: dataIso,
      status: z.enum(['verde', 'amarelo', 'cinza']).nullable(),
      cidade: texto,
    })
    .nullable(),
  lancamentos: z
    .object({
      de: z.string().regex(/^\d{4}-\d{2}$/).nullable(),
      ate: z.string().regex(/^\d{4}-\d{2}$/).nullable(),
      escopo: z.enum(['pj', 'pf']).nullable(),
      tipo: z.enum(['receita', 'despesa']).nullable(),
      categoria: texto,
      status: z.enum(['previsto', 'pago', 'atrasado', 'pendente_valor', 'cancelado']).nullable(),
      busca: texto,
    })
    .nullable(),
  naoEntendido: z.array(z.string()),
});
export type SaidaIA = z.infer<typeof esquemaSaidaIA>;

// ---------------------------------------------------------------------------
// Critérios validados (o que fica guardado até a confirmação)
// ---------------------------------------------------------------------------

export interface CriteriosAgenda {
  de: string;
  ate: string;
  status?: 'verde' | 'amarelo' | 'cinza';
  cidade?: string;
}
export interface CriteriosLancamentos {
  de?: string;
  ate?: string;
  escopo?: 'pj' | 'pf';
  tipo?: 'receita' | 'despesa';
  status?: 'previsto' | 'pago' | 'atrasado' | 'pendente_valor' | 'cancelado';
  busca?: string;
  categoria?: string;
}
export type Criterios =
  | { assunto: 'clientes'; criterios: CriteriosFiltro }
  | { assunto: 'agenda'; criterios: CriteriosAgenda }
  | { assunto: 'lancamentos'; criterios: CriteriosLancamentos };

export type Interpretacao =
  | ({
      situacao: 'entendida';
      perguntaId: string;
      descricao: string[];
      naoEntendido: string[];
      link: string;
    } & Criterios)
  | { situacao: 'sem_acesso' | 'nao_entendi'; perguntaId: string; mensagem: string; naoEntendido: string[] }
  | { situacao: 'limite'; perguntaId: string; mensagem: string };

const NOME_DIA = Object.fromEntries(DIAS_SEMANA.map((d) => [d.valor, d.texto]));
const NOME_STATUS = { verde: 'Confirmado', amarelo: 'Reserva', cinza: 'Cancelado' } as const;
const NOME_STATUS_LANC = { previsto: 'A pagar/receber', pago: 'Pago', atrasado: 'Atrasado', pendente_valor: 'Sem valor', cancelado: 'Cancelado' } as const;
const mesCurto = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

function assuntosPermitidos(a: Acesso): Assunto[] {
  const r: Assunto[] = [];
  if (tem(a, 'crm', 'ver')) r.push('clientes');
  if (tem(a, 'eventos', 'ver') || tem(a, 'financeiro', 'ver')) r.push('agenda');
  if (tem(a, 'financeiro', 'ver')) r.push('lancamentos');
  return r;
}

const achar = <T extends { nome: string }>(lista: T[], nome: string) =>
  lista.find((x) => x.nome.localeCompare(nome, 'pt-BR', { sensitivity: 'base' }) === 0);

function erros(e: z.ZodError) {
  return e.issues.map((i) => i.message).join(' ');
}

// ---------------------------------------------------------------------------
// Descrição e link (o que a pessoa vê antes de confirmar)
// ---------------------------------------------------------------------------

function descrever(c: Criterios, nomes: { etiquetas: Map<string, string> }): { descricao: string[]; link: string } {
  const d: string[] = [];
  const p = new URLSearchParams();
  if (c.assunto === 'clientes') {
    const f = c.criterios;
    if (f.termo) (d.push(`Nome contém "${f.termo}"`), p.set('busca', f.termo));
    if (f.cidade) (d.push(`Cidade: ${f.cidade}`), p.set('cidade', f.cidade));
    if (f.uf) (d.push(`Estado: ${f.uf}`), p.set('uf', f.uf));
    if (f.etiquetaId) (d.push(`Etiqueta: ${nomes.etiquetas.get(f.etiquetaId)}`), p.set('etiqueta', f.etiquetaId));
    if (f.estagioId) (d.push(`Estágio: ${nomes.etiquetas.get(f.estagioId)}`), p.set('estagio', f.estagioId));
    if (f.semShowMeses) (d.push(`Sem show há ${f.semShowMeses} ${f.semShowMeses === 1 ? 'mês' : 'meses'} ou mais`), p.set('semShow', String(f.semShowMeses)));
    if (f.dia) (d.push(`Abre: ${NOME_DIA[f.dia]}`), p.set('dia', f.dia));
    if (f.incompletos) (d.push('Só cadastros incompletos'), p.set('incompletos', '1'));
    const q = p.toString();
    return { descricao: d, link: `/crm${q ? `?${q}` : ''}` };
  }
  if (c.assunto === 'agenda') {
    const f = c.criterios;
    d.push(`De ${dataCurta(f.de)} a ${dataCurta(f.ate)}`);
    p.set('vista', 'lista');
    p.set('data', f.de);
    if (f.status) (d.push(`Situação: ${NOME_STATUS[f.status]}`), p.set('status', f.status));
    if (f.cidade) (d.push(`Cidade: ${f.cidade}`), p.set('cidade', f.cidade));
    return { descricao: d, link: `/eventos?${p}` };
  }
  const f = c.criterios;
  if (f.escopo) d.push(f.escopo === 'pj' ? 'Empresa (PJ)' : 'Pessoal (PF)');
  if (f.de || f.ate) {
    d.push(f.de && f.ate ? `Competência de ${mesCurto(f.de)} a ${mesCurto(f.ate)}` : `Competência ${f.de ? 'a partir de ' + mesCurto(f.de) : 'até ' + mesCurto(f.ate!)}`);
    if (f.de) p.set('de', f.de.slice(0, 7));
    if (f.ate) p.set('ate', f.ate.slice(0, 7));
  } else p.set('periodo', 'tudo');
  if (f.tipo) (d.push(f.tipo === 'receita' ? 'Só entradas' : 'Só saídas'), p.set('tipo', f.tipo));
  if (f.status) (d.push(`Situação: ${NOME_STATUS_LANC[f.status]}`), p.set('status', f.status));
  if (f.categoria) d.push(`Categoria: ${f.categoria}`);
  if (f.busca) (d.push(`Descrição contém "${f.busca}"`), p.set('busca', f.busca));
  return { descricao: d, link: `/financeiro/lancamentos?${p}` };
}

// ---------------------------------------------------------------------------
// Registro
// ---------------------------------------------------------------------------

async function registrar(
  db: Db,
  a: Acesso,
  r: { pergunta: string; situacao: string; modulo: string; descricao: string; naoEntendido: string[]; criterios?: Criterios; tokens?: number },
): Promise<string> {
  return executarComo(db, a.usuarioId, async (tx) => {
    const [l] = await tx
      .insert(assistenteRegistro)
      .values({
        usuarioId: a.usuarioId,
        pergunta: r.pergunta,
        modulo: r.modulo,
        situacao: r.situacao,
        filtrosEntendidos: r.descricao,
        oQueFicouDeFora: r.naoEntendido.length ? r.naoEntendido.join('; ') : null,
        criterios: r.criterios ?? null,
        tokensUsados: r.tokens ?? 0,
      })
      .returning({ id: assistenteRegistro.id });
    return l!.id;
  });
}

// ---------------------------------------------------------------------------
// 1. Interpretar (chama a IA; não busca nada)
// ---------------------------------------------------------------------------

export async function interpretar(db: Db, a: Acesso, perguntaBruta: string, tradutor: Tradutor, hoje = hojeEmSaoPaulo()): Promise<Interpretacao> {
  exigir(a, 'assistente', 'ver');
  const pergunta = (perguntaBruta ?? '').replace(/\s+/g, ' ').trim().slice(0, TAMANHO_MAXIMO_PERGUNTA);
  if (!pergunta) throw new Error('Escreva a pergunta.');

  const status = await lerStatusLimite(db, hoje);
  if (status?.atingiuLimite) {
    const perguntaId = await registrar(db, a, { pergunta, situacao: 'limite', modulo: 'nenhum', descricao: '', naoEntendido: [] });
    return { situacao: 'limite', perguntaId, mensagem: `O limite de ${status.limiteMaximo} perguntas deste mês acabou. O administrador pode aumentar em Configuração.` };
  }

  // Catálogo de nomes: só o que a pessoa pode usar.
  const assuntos = assuntosPermitidos(a);
  const grupos = assuntos.includes('clientes') ? await listarEtiquetas(db, a) : [];
  const etiquetas = grupos.filter((g) => g.grupo !== 'estagio').flatMap((g) => g.etiquetas);
  const estagios = grupos.filter((g) => g.grupo === 'estagio').flatMap((g) => g.etiquetas);
  const categorias = assuntos.includes('lancamentos') ? await listarCategorias(db, a) : [];

  const pedido: PedidoTraducao = {
    pergunta,
    hoje,
    assuntos,
    etiquetas: etiquetas.map((e) => e.nome),
    estagios: estagios.map((e) => e.nome),
    categorias: [...new Set(categorias.map((c) => c.nome))],
  };
  const { saida, tokensEntrada, tokensSaida } = await tradutor(pedido);
  const tokens = tokensEntrada + tokensSaida;

  const lida = esquemaSaidaIA.safeParse(saida);
  if (!lida.success) {
    await registrar(db, a, { pergunta, situacao: 'nao_entendi', modulo: 'nenhum', descricao: 'Resposta da IA fora do formato', naoEntendido: [], tokens });
    throw new Error('Não entendi a pergunta. Tente de outro jeito, por exemplo: "casas do Paraná sem show há 6 meses".');
  }
  const s = lida.data;
  const naoEntendido = [...s.naoEntendido];

  if (s.assunto === 'nao_entendi' || s.assunto === 'sem_acesso' || !assuntos.includes(s.assunto)) {
    const semAcesso = s.assunto !== 'nao_entendi';
    const perguntaId = await registrar(db, a, { pergunta, situacao: semAcesso ? 'sem_acesso' : 'nao_entendi', modulo: semAcesso ? s.assunto : 'nenhum', descricao: '', naoEntendido, tokens });
    return {
      situacao: semAcesso ? 'sem_acesso' : 'nao_entendi',
      perguntaId,
      naoEntendido,
      mensagem: semAcesso
        ? 'Essa pergunta é sobre uma área que você não acessa. Não contou no limite.'
        : 'Não entendi a pergunta. Tente de outro jeito. Não contou no limite.',
    };
  }

  let criterios: Criterios;
  if (s.assunto === 'clientes') {
    const c = s.clientes ?? { uf: null, cidade: null, dia: null, semShowMeses: null, etiqueta: null, estagio: null, incompletos: null, nome: null };
    const et = c.etiqueta ? achar(etiquetas, c.etiqueta) : undefined;
    if (c.etiqueta && !et) naoEntendido.push(`Etiqueta "${c.etiqueta}"`);
    const es = c.estagio ? achar(estagios, c.estagio) : undefined;
    if (c.estagio && !es) naoEntendido.push(`Estágio "${c.estagio}"`);
    const r = esquemaCriterios.safeParse({
      termo: c.nome ?? undefined,
      cidade: c.cidade ?? undefined,
      uf: c.uf ?? undefined,
      dia: c.dia ?? undefined,
      semShowMeses: c.semShowMeses ?? undefined,
      etiquetaId: et?.id,
      estagioId: es?.id,
      incompletos: c.incompletos || undefined,
    });
    if (!r.success) {
      await registrar(db, a, { pergunta, situacao: 'nao_entendi', modulo: 'crm', descricao: erros(r.error), naoEntendido, tokens });
      throw new Error(`Não consegui usar o que entendi: ${erros(r.error)}`);
    }
    criterios = { assunto: 'clientes', criterios: r.data };
  } else if (s.assunto === 'agenda') {
    const c = s.agenda ?? { de: null, ate: null, status: null, cidade: null };
    const de = c.de ?? hoje;
    const r = esquemaFiltrosEventos.safeParse({ de, ate: c.ate ?? somarDias(de, 90), status: c.status ?? undefined, cidade: c.cidade ?? undefined });
    if (!r.success || r.data.de! > r.data.ate!) {
      const msg = r.success ? 'O fim do período vem antes do começo.' : erros(r.error);
      await registrar(db, a, { pergunta, situacao: 'nao_entendi', modulo: 'eventos', descricao: msg, naoEntendido, tokens });
      throw new Error(`Não consegui usar o que entendi: ${msg}`);
    }
    criterios = { assunto: 'agenda', criterios: r.data as CriteriosAgenda };
  } else {
    const c = s.lancamentos ?? { de: null, ate: null, escopo: null, tipo: null, categoria: null, status: null, busca: null };
    const cat = c.categoria ? achar(categorias, c.categoria) : undefined;
    if (c.categoria && !cat) naoEntendido.push(`Categoria "${c.categoria}"`);
    const r = esquemaFiltrosFinanceiro.safeParse({
      de: c.de ? `${c.de}-01` : undefined,
      ate: c.ate ? `${c.ate}-01` : undefined,
      escopo: c.escopo ?? undefined,
      tipo: c.tipo ?? undefined,
      status: c.status ?? undefined,
      busca: c.busca ?? undefined,
    });
    if (!r.success) {
      await registrar(db, a, { pergunta, situacao: 'nao_entendi', modulo: 'financeiro', descricao: erros(r.error), naoEntendido, tokens });
      throw new Error(`Não consegui usar o que entendi: ${erros(r.error)}`);
    }
    criterios = { assunto: 'lancamentos', criterios: { ...(r.data as CriteriosLancamentos), ...(cat ? { categoria: cat.nome } : {}) } };
  }

  const nomes = { etiquetas: new Map([...etiquetas, ...estagios].map((e) => [e.id, e.nome])) };
  const { descricao, link } = descrever(criterios, nomes);

  const consumo = await verificarEConsumir(db, a, hoje);
  if (consumo.atingiuLimite) {
    const perguntaId = await registrar(db, a, { pergunta, situacao: 'limite', modulo: 'nenhum', descricao: '', naoEntendido: [], tokens });
    return { situacao: 'limite', perguntaId, mensagem: `O limite de ${consumo.limiteMaximo} perguntas deste mês acabou.` };
  }
  const modulo = { clientes: 'crm', agenda: 'eventos', lancamentos: 'financeiro' }[criterios.assunto];
  const perguntaId = await registrar(db, a, { pergunta, situacao: 'entendida', modulo, descricao: descricao.join('; ') || 'Sem filtros', naoEntendido, criterios, tokens });
  return { situacao: 'entendida', perguntaId, descricao, naoEntendido, link, ...criterios };
}

// ---------------------------------------------------------------------------
// 2. Executar (só depois que a pessoa confirma; não chama a IA)
// ---------------------------------------------------------------------------

export interface ItemResultado {
  id: string;
  titulo: string;
  detalhe: string;
  valorCentavos?: number | null;
}

export interface ResultadoBusca {
  assunto: Assunto;
  origem: string;
  link: string;
  total: number;
  itens: ItemResultado[];
}

export async function executar(db: Db, a: Acesso, pedido: { perguntaId: string; remover?: string[] }, hoje = hojeEmSaoPaulo()): Promise<ResultadoBusca> {
  exigir(a, 'assistente', 'ver');
  const [r] = await db
    .select()
    .from(assistenteRegistro)
    .where(and(eq(assistenteRegistro.id, pedido.perguntaId), eq(assistenteRegistro.usuarioId, a.usuarioId)));
  if (!r || r.situacao !== 'entendida' || !r.criterios) throw new AcessoNegado('Pergunta não encontrada.');

  const guardado = r.criterios as Criterios;
  const tirar = new Set(pedido.remover ?? []);
  const f = Object.fromEntries(Object.entries(guardado.criterios).filter(([k]) => !tirar.has(k) || (guardado.assunto === 'agenda' && (k === 'de' || k === 'ate'))));
  const c = { assunto: guardado.assunto, criterios: f } as Criterios;
  const { link } = descrever(c, { etiquetas: new Map() });

  if (c.assunto === 'clientes') {
    const lista = await listarClientes(db, a, { ...c.criterios, hoje });
    return {
      assunto: 'clientes',
      origem: ehAdministrador(a) ? 'CRM, todas as carteiras' : 'CRM, sua carteira',
      link,
      total: lista.length,
      itens: lista.slice(0, MAXIMO_ITENS).map((x) => ({
        id: x.id,
        titulo: x.nome,
        detalhe: [x.cidade && `${x.cidade}${x.uf ? `/${x.uf}` : ''}`, x.carteiraNome].filter(Boolean).join(' · '),
      })),
    };
  }
  if (c.assunto === 'agenda') {
    if (!tem(a, 'eventos', 'ver') && !tem(a, 'financeiro', 'ver')) throw new AcessoNegado('Você não tem acesso à Agenda.');
    const lista = await listarEventos(db, a, c.criterios);
    return {
      assunto: 'agenda',
      origem: 'Agenda',
      link,
      total: lista.length,
      itens: lista.slice(0, MAXIMO_ITENS).map((x) => ({
        id: x.id,
        titulo: `${x.data.slice(8, 10)}/${x.data.slice(5, 7)} - ${x.rotulo || x.nome}`,
        detalhe: [x.cidade, NOME_STATUS[x.status]].filter(Boolean).join(' · '),
      })),
    };
  }
  exigir(a, 'financeiro', 'ver');
  const { categoria, ...filtros } = c.criterios;
  const todas = await listarLancamentos(db, a, { ...filtros, hoje });
  const lista = categoria ? todas.filter((l) => l.categoriaNome === categoria) : todas;
  return {
    assunto: 'lancamentos',
    origem: filtros.escopo === 'pf' ? 'Financeiro PF' : filtros.escopo === 'pj' ? 'Financeiro PJ' : 'Financeiro PJ e PF',
    link,
    total: lista.length,
    itens: lista.slice(0, MAXIMO_ITENS).map((l) => ({
      id: l.id,
      titulo: `${l.vencimento.slice(8, 10)}/${l.vencimento.slice(5, 7)} - ${l.descricao}`,
      detalhe: [l.categoriaNome, l.caixaNome, NOME_STATUS_LANC[l.statusExibido]].filter(Boolean).join(' · '),
      valorCentavos: l.valorCentavos,
    })),
  };
}
