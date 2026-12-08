import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, isNull, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import {
  configuracao,
  evento,
  eventoEquipe,
  ficha,
  fichaAnexo,
  fichaCampo,
  fichaChecklist,
  fichaContato,
  fichaDocumento,
  fichaSecao,
  modeloDocumento,
  pessoa,
  usuario,
} from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, exigir, formatarCpf, mascararCpf, tem, type Acesso } from '@djboss/core';
import { ITENS_CONFIGURACAO, lerConfiguracao, validar } from '@djboss/financeiro';
import {
  CAMPOS,
  campoVisivel,
  contarObrigatorios,
  contarPendentes,
  expiracaoDoLink,
  lerQuartos,
  lerVoos,
  minutaHotel,
  nomeAtual,
  normalizarTelefone,
  progressoDaFicha,
  SECOES,
  SECOES_INTERNAS,
  statusAutomatico,
  validarQuartos,
  validarVoos,
  voosDaConfiguracao,
  type DefinicaoCampo,
  type PessoasDoDocumento,
  type StatusCampo,
  type TipoSecao,
} from './regras';
import { modeloPadrao, tipoTemModelos, type TipoModelo } from './modelos';

type Evento = typeof evento.$inferSelect;

// ---------------------------------------------------------------------------
// Quem vê e quem edita (controlado aqui, no servidor)
// ---------------------------------------------------------------------------

/** Administrador e quem tem Financeiro veem todas as fichas. */
const veTodas = (a: Acesso) => ehAdministrador(a) || tem(a, 'financeiro', 'ver');
/** Cachê só na versão interna, para quem tem Financeiro. */
const veCache = (a: Acesso) => tem(a, 'financeiro', 'ver');

async function escalado(db: Db, a: Acesso, eventoId: string): Promise<boolean> {
  const [e] = await db
    .select({ id: eventoEquipe.id })
    .from(eventoEquipe)
    .where(and(eq(eventoEquipe.eventoId, eventoId), eq(eventoEquipe.usuarioId, a.usuarioId)));
  return !!e;
}

interface Permissao {
  evento: Evento;
  podeEditar: boolean;
}

/**
 * Vê: administrador e Financeiro (todas); Produção só nos shows em que foi escalada;
 * vendedor só nos shows que fechou, para consulta. Edita: Produção (editar) nos shows que vê.
 */
async function permissao(db: Db, a: Acesso, eventoId: string): Promise<Permissao> {
  const [e] = await db.select().from(evento).where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!e) throw new Error('Show não encontrado.');
  const naEquipe = await escalado(db, a, eventoId);
  const producao = tem(a, 'producao', 'ver') && (ehAdministrador(a) || naEquipe);
  if (!veTodas(a) && !producao && e.vendedorId !== a.usuarioId) throw new AcessoNegado();
  const podeEditar = tem(a, 'producao', 'editar') && (veTodas(a) || naEquipe) && e.status !== 'cinza';
  return { evento: e, podeEditar };
}

/** Se a pessoa pode abrir a ficha deste show, sem criá-la (para mostrar o link na página do show). */
export async function podeVerFicha(db: Db, a: Acesso, eventoId: string): Promise<boolean> {
  try {
    await permissao(db, a, eventoId);
    return true;
  } catch (e) {
    if (e instanceof AcessoNegado) return false;
    throw e;
  }
}

/** Quem edita a ficha do show (a mesma regra vale para o roteiro do dia). */
export async function exigirEdicao(db: Db, a: Acesso, eventoId: string): Promise<Evento> {
  const p = await permissao(db, a, eventoId);
  if (!p.podeEditar) {
    if (p.evento.status === 'cinza' && tem(a, 'producao', 'editar')) throw new Error('Show cancelado: a ficha fica só para consulta.');
    throw new AcessoNegado();
  }
  return p.evento;
}

// ---------------------------------------------------------------------------
// Criação e leitura
// ---------------------------------------------------------------------------

/**
 * Valor sugerido para o campo (riders, flight list, room list), já no formato gravado.
 * Vem do modelo padrão do tipo. Só enquanto o tipo nunca teve modelo, vale o item antigo da Configuração.
 */
async function valorPadrao(db: Db, def: DefinicaoCampo): Promise<string | null> {
  if (!def.padraoDe) return null;
  const tipo = def.padraoDe as TipoModelo;
  const padrao = await modeloPadrao(db, tipo);
  if (padrao !== null) return valorDoConteudo(def, padrao);
  if (await tipoTemModelos(db, tipo)) return null;
  return valorDoConteudo(def, await lerConfiguracao(db, def.padraoDe));
}

/** Converte o conteúdo (de um modelo ou da Configuração) no valor que a ficha grava. */
export function valorDoConteudo(def: DefinicaoCampo, config: unknown): string | null {
  try {
    if (def.tipo === 'lista_voos') return validarVoos(voosDaConfiguracao(config));
    if (def.tipo === 'lista_quartos') return validarQuartos(config);
  } catch {
    return null;
  }
  return typeof config === 'string' && config.trim() ? config : null;
}

/**
 * Cria a ficha (uma vez) e garante todos os campos da lista atual: os que faltam nascem com o que
 * o show informa e com as sugestões da Configuração. Fichas antigas ganham os campos novos assim.
 */
async function garantirFicha(db: Db, a: Acesso, e: Evento): Promise<string> {
  const [existe] = await db.select({ id: ficha.id }).from(ficha).where(eq(ficha.eventoId, e.id));
  const fichaId =
    existe?.id ??
    (await executarComo(db, a.usuarioId, async (tx) => {
      const [f] = await tx
        .insert(ficha)
        .values({ eventoId: e.id, criadoPor: a.usuarioId, alteradoPor: a.usuarioId })
        .onConflictDoNothing({ target: ficha.eventoId })
        .returning({ id: ficha.id });
      if (!f) {
        const [outra] = await tx.select({ id: ficha.id }).from(ficha).where(eq(ficha.eventoId, e.id));
        return outra!.id;
      }
      await tx.insert(fichaSecao).values(SECOES.map((s) => ({ fichaId: f.id, tipo: s.tipo })));
      return f.id;
    }));

  const secoes = await db.select({ id: fichaSecao.id, tipo: fichaSecao.tipo }).from(fichaSecao).where(eq(fichaSecao.fichaId, fichaId));
  const gravados = secoes.length
    ? await db.select({ secaoId: fichaCampo.secaoId, chave: fichaCampo.chave }).from(fichaCampo).where(inArray(fichaCampo.secaoId, secoes.map((s) => s.id)))
    : [];
  const iniciais: Record<string, string | null> = {
    'apresentacao.horario_set': e.inicio,
    'apresentacao.local': e.local,
    'hospedagem.entrada': e.data,
  };
  const faltam: { secaoId: string; chave: string; valor: string | null; status: StatusCampo }[] = [];
  for (const s of secoes) {
    for (const def of CAMPOS[s.tipo]) {
      if (gravados.some((g) => g.secaoId === s.id && g.chave === def.chave)) continue;
      const valor = iniciais[`${s.tipo}.${def.chave}`] ?? def.inicial ?? (await valorPadrao(db, def));
      // Obrigatório que veio do show ainda precisa ser confirmado.
      faltam.push({ secaoId: s.id, chave: def.chave, valor, status: def.obrigatorio ? 'pendente' : statusAutomatico(def, valor) });
    }
  }
  if (faltam.length) {
    await executarComo(db, a.usuarioId, async (tx) => {
      await tx.insert(fichaCampo).values(faltam).onConflictDoNothing({ target: [fichaCampo.secaoId, fichaCampo.chave] });
    });
  }
  return fichaId;
}

export interface CampoDaFicha extends DefinicaoCampo {
  valor: string | null;
  status: StatusCampo;
}
export interface SecaoDaFicha {
  tipo: TipoSecao;
  titulo: string;
  /** Um status por seção. */
  status: StatusCampo;
  responsavelId: string | null;
  responsavelNome: string | null;
  observacoes: string | null;
  campos: CampoDaFicha[];
  contatos: { id: string; funcao: string; nome: string; telefone: string | null; status: StatusCampo }[];
  checklist: { id: string; texto: string; feito: boolean; feitoPorNome: string | null; feitoEm: Date | null }[];
  anexos: { id: string; nomeArquivo: string; tipoMime: string; tamanhoBytes: number }[];
}
export interface FichaCompleta {
  id: string;
  eventoId: string;
  status: 'em_edicao' | 'pronta';
  prontaEm: Date | null;
  alteradoEm: Date;
  alteradoPorNome: string;
  nomeExibicao: string;
  show: { nome: string; data: string; inicio: string | null; fim: string | null; cidade: string; uf: string | null; local: string | null; status: Evento['status'] };
  /** Versão interna: só para quem tem Financeiro. Os demais recebem null. */
  cacheCentavos: number | null;
  podeEditar: boolean;
  pendentes: number;
  /** Pronto para o show: obrigatórios e checklist. */
  progresso: { pct: number; faltam: number };
  secoes: SecaoDaFicha[];
  equipe: { nome: string; funcao: string }[];
  /** Último PDF do grupo. Só para quem edita a ficha ou vê todas. */
  documento: { versao: number; token: string; expiraEm: Date; geradoEm: Date; revogado: boolean; desatualizado: boolean } | null;
}

async function textoDaConfiguracao(db: Db, chave: string): Promise<string> {
  const [c] = await db.select().from(configuracao).where(eq(configuracao.chave, chave));
  if (typeof c?.valor === 'string' && c.valor.trim()) return c.valor;
  const d = ITENS_CONFIGURACAO.find((i) => i.chave === chave);
  return d && d.tipo === 'texto' ? (d.padrao ?? '') : '';
}

async function equipeDoShow(db: Db, eventoId: string) {
  const linhas = await db
    .select({
      nomeLivre: eventoEquipe.nome,
      nomeUsuario: usuario.nome,
      nomeArtistico: pessoa.nomeArtistico,
      nomeCompleto: pessoa.nomeCompleto,
      funcao: eventoEquipe.funcao,
    })
    .from(eventoEquipe)
    .leftJoin(usuario, eq(usuario.id, eventoEquipe.usuarioId))
    .leftJoin(pessoa, eq(pessoa.id, eventoEquipe.pessoaId))
    .where(eq(eventoEquipe.eventoId, eventoId))
    .orderBy(asc(eventoEquipe.criadoEm));
  // Sem valores: a ficha é da produção. Pessoa cadastrada (mesmo na lixeira) aparece pelo nome.
  return linhas.map((l) => ({ nome: l.nomeUsuario ?? l.nomeArtistico ?? l.nomeCompleto ?? l.nomeLivre ?? '', funcao: l.funcao }));
}

/** Abre a ficha do show (cria na primeira vez). */
export async function abrirFicha(db: Db, a: Acesso, eventoId: string): Promise<FichaCompleta> {
  const p = await permissao(db, a, eventoId);
  const e = p.evento;
  const fichaId = await garantirFicha(db, a, e);
  const [f] = await db
    .select({ ficha, alteradoPorNome: usuario.nome })
    .from(ficha)
    .innerJoin(usuario, eq(usuario.id, ficha.alteradoPor))
    .where(eq(ficha.id, fichaId));

  const secoes = await db
    .select({ secao: fichaSecao, responsavelNome: usuario.nome })
    .from(fichaSecao)
    .leftJoin(usuario, eq(usuario.id, fichaSecao.responsavelId))
    .where(eq(fichaSecao.fichaId, fichaId));
  const ids = secoes.map((s) => s.secao.id);
  const campos = await db.select().from(fichaCampo).where(inArray(fichaCampo.secaoId, ids));
  const contatos = await db
    .select()
    .from(fichaContato)
    .where(and(inArray(fichaContato.secaoId, ids), eq(fichaContato.removido, false)))
    .orderBy(asc(fichaContato.criadoEm));
  const itens = await db
    .select({ item: fichaChecklist, feitoPorNome: usuario.nome })
    .from(fichaChecklist)
    .leftJoin(usuario, eq(usuario.id, fichaChecklist.feitoPor))
    .where(and(inArray(fichaChecklist.secaoId, ids), eq(fichaChecklist.removido, false)))
    .orderBy(asc(fichaChecklist.criadoEm));
  const anexos = await db
    .select()
    .from(fichaAnexo)
    .where(and(inArray(fichaAnexo.secaoId, ids), eq(fichaAnexo.removido, false)))
    .orderBy(asc(fichaAnexo.criadoEm));

  const montadas: SecaoDaFicha[] = SECOES.map((def) => {
    const s = secoes.find((x) => x.secao.tipo === def.tipo)!;
    return {
      tipo: def.tipo,
      titulo: def.titulo,
      status: s.secao.status,
      responsavelId: s.secao.responsavelId,
      responsavelNome: s.responsavelNome,
      observacoes: s.secao.observacoes,
      campos: CAMPOS[def.tipo].map((c) => {
        const g = campos.find((x) => x.secaoId === s.secao.id && x.chave === c.chave);
        let valor = g?.valor ?? null;
        // Opção que deixou de existir (ex.: "van" antes do Terrestre/Aéreo) volta ao valor inicial.
        if (c.tipo === 'escolha' && valor && !c.opcoes?.some((o) => o.valor === valor)) valor = c.inicial ?? null;
        return { ...c, valor, status: g?.status ?? 'pendente' };
      }),
      contatos: contatos
        .filter((x) => x.secaoId === s.secao.id)
        .map((x) => ({ id: x.id, funcao: x.funcao, nome: x.nome, telefone: x.telefone, status: x.status })),
      checklist: itens
        .filter((x) => x.item.secaoId === s.secao.id)
        .map((x) => ({ id: x.item.id, texto: x.item.texto, feito: x.item.feito, feitoPorNome: x.feitoPorNome, feitoEm: x.item.feitoEm })),
      anexos: anexos
        .filter((x) => x.secaoId === s.secao.id)
        .map((x) => ({ id: x.id, nomeArquivo: x.nomeArquivo, tipoMime: x.tipoMime, tamanhoBytes: x.tamanhoBytes })),
    };
  });

  let documento: FichaCompleta['documento'] = null;
  if (p.podeEditar || veTodas(a)) {
    const [d] = await db.select().from(fichaDocumento).where(eq(fichaDocumento.fichaId, fichaId)).orderBy(desc(fichaDocumento.versao)).limit(1);
    if (d) {
      documento = {
        versao: d.versao,
        token: d.token,
        expiraEm: d.expiraEm,
        geradoEm: d.geradoEm,
        revogado: d.revogadoEm != null,
        desatualizado: f!.ficha.alteradoEm > d.geradoEm,
      };
    }
  }

  return {
    id: fichaId,
    eventoId,
    status: f!.ficha.status,
    prontaEm: f!.ficha.prontaEm,
    alteradoEm: f!.ficha.alteradoEm,
    alteradoPorNome: f!.alteradoPorNome,
    nomeExibicao: await textoDaConfiguracao(db, 'nome_exibicao'),
    show: { nome: e.nome, data: e.data, inicio: e.inicio, fim: e.fim, cidade: e.cidade, uf: e.uf, local: e.local, status: e.status },
    cacheCentavos: veCache(a) ? e.cacheCentavos : null,
    podeEditar: p.podeEditar,
    pendentes: contarPendentes(montadas),
    progresso: progressoDaFicha({
      obrigatoriosTotal: contarObrigatorios(montadas).total,
      obrigatoriosFeitos: contarObrigatorios(montadas).feitos,
      checklistTotal: montadas.reduce((n, x) => n + x.checklist.length, 0),
      checklistFeitos: montadas.reduce((n, x) => n + x.checklist.filter((i) => i.feito).length, 0),
    }),
    secoes: montadas,
    equipe: await equipeDoShow(db, eventoId),
    documento,
  };
}

// ---------------------------------------------------------------------------
// Versão do grupo
// ---------------------------------------------------------------------------

/** O que vai para o grupo: sem cachê, sem valores, sem checklist interno. Montada campo a campo (lista branca). */
export interface FichaGrupo {
  nomeExibicao: string;
  show: { nome: string; data: string; inicio: string | null; fim: string | null; cidade: string; uf: string | null; local: string | null };
  pendentes: number;
  alteradoEm: Date;
  secoes: {
    tipo: TipoSecao;
    titulo: string;
    status: StatusCampo;
    responsavelNome: string | null;
    observacoes: string | null;
    campos: {
      chave: string;
      rotulo: string;
      tipo: DefinicaoCampo['tipo'];
      valor: string | null;
      status: StatusCampo;
      obrigatorio?: boolean;
      bloco?: string;
      opcoes?: DefinicaoCampo['opcoes'];
    }[];
    contatos: { funcao: string; nome: string; telefone: string | null; status: StatusCampo }[];
    anexos: { nomeArquivo: string }[];
  }[];
}

/** Valores da seção por chave (para decidir o que aparece, ex.: voos só no aéreo). */
export const valoresDaSecao = (s: { campos: { chave: string; valor: string | null }[] }) =>
  Object.fromEntries(s.campos.map((c) => [c.chave, c.valor]));

/** Emergência fica de fora; dentro de cada seção, só os campos que valem (voos e motorista só no aéreo). */
export function paraGrupo(f: FichaCompleta): FichaGrupo {
  return {
    nomeExibicao: f.nomeExibicao,
    show: { nome: f.show.nome, data: f.show.data, inicio: f.show.inicio, fim: f.show.fim, cidade: f.show.cidade, uf: f.show.uf, local: f.show.local },
    pendentes: f.pendentes,
    alteradoEm: f.alteradoEm,
    secoes: f.secoes
      .filter((s) => !SECOES_INTERNAS.includes(s.tipo))
      .map((s) => {
        const valores = valoresDaSecao(s);
        return {
          tipo: s.tipo,
          titulo: s.titulo,
          status: s.status,
          responsavelNome: s.responsavelNome,
          observacoes: s.observacoes,
          campos: s.campos
            .filter((c) => campoVisivel(c, valores))
            .map((c) => ({ chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, valor: c.valor, status: c.status, obrigatorio: c.obrigatorio, bloco: c.bloco, opcoes: c.opcoes })),
          contatos: s.contatos.map((c) => ({ funcao: c.funcao, nome: c.nome, telefone: c.telefone, status: c.status })),
          anexos: s.anexos.map((x) => ({ nomeArquivo: x.nomeArquivo })),
        };
      }),
  };
}

// ---------------------------------------------------------------------------
// Edição
// ---------------------------------------------------------------------------

/** Toda alteração atualiza "última alteração" e devolve a ficha pronta para "em edição". */
async function tocar(tx: Db, a: Acesso, fichaId: string) {
  await tx
    .update(ficha)
    .set({ status: 'em_edicao', alteradoPor: a.usuarioId, alteradoEm: new Date() })
    .where(eq(ficha.id, fichaId));
}

async function secaoDoShow(db: Db, a: Acesso, eventoId: string, tipo: TipoSecao) {
  const e = await exigirEdicao(db, a, eventoId);
  const fichaId = await garantirFicha(db, a, e);
  const [s] = await db
    .select()
    .from(fichaSecao)
    .where(and(eq(fichaSecao.fichaId, fichaId), eq(fichaSecao.tipo, tipo)));
  if (!s) throw new Error('Seção não encontrada.');
  return { fichaId, secaoId: s.id };
}

const statusCampo = z.enum(['confirmado', 'pendente', 'nao_se_aplica'], 'Status do campo inválido.');

/** Valida e normaliza o valor conforme o tipo do campo. Vazio: null. Listas chegam como linhas. */
function valorDoCampo(def: DefinicaoCampo, bruto: unknown): string | null {
  if (def.tipo === 'lista_voos') return validarVoos(bruto);
  if (def.tipo === 'lista_quartos') return validarQuartos(bruto);
  const v = (typeof bruto === 'string' ? bruto : '').trim();
  if (!v) return null;
  switch (def.tipo) {
    case 'hora':
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Error(`${def.rotulo}: horário inválido. Use HH:MM.`);
      return v;
    case 'data':
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${def.rotulo}: data inválida.`);
      return v;
    case 'telefone':
      return normalizarTelefone(v);
    case 'escolha':
      if (!def.opcoes?.some((o) => o.valor === v)) throw new Error(`${def.rotulo}: escolha uma das opções.`);
      return v;
    default:
      return v.slice(0, 8000);
  }
}

/**
 * Pessoas ligadas a voos e quartos. Id que ainda existe (inclusive na lixeira) segue valendo.
 * Id que não existe mais (apagada de vez) vira só o nome guardado, sem erro.
 */
async function conferirPessoas(db: Db, defs: DefinicaoCampo[], novos: { chave: string; valor: string | null }[]): Promise<void> {
  const ids = new Set<string>();
  const tipoDe = (chave: string) => defs.find((d) => d.chave === chave)?.tipo;
  for (const n of novos) {
    if (tipoDe(n.chave) === 'lista_voos') lerVoos(n.valor).forEach((v) => v.pessoaId && ids.add(v.pessoaId));
    if (tipoDe(n.chave) === 'lista_quartos') lerQuartos(n.valor).forEach((q) => q.hospedes.forEach((h) => h.pessoaId && ids.add(h.pessoaId)));
  }
  if (!ids.size) return;
  const achadas = new Set((await db.select({ id: pessoa.id }).from(pessoa).where(inArray(pessoa.id, [...ids]))).map((x) => x.id));
  if (achadas.size === ids.size) return;
  const semId = <T extends { pessoaId?: string }>(x: T): T => {
    if (!x.pessoaId || achadas.has(x.pessoaId)) return x;
    const { pessoaId: _, ...resto } = x;
    return resto as T;
  };
  for (const n of novos) {
    if (tipoDe(n.chave) === 'lista_voos') n.valor = JSON.stringify(lerVoos(n.valor).map(semId));
    if (tipoDe(n.chave) === 'lista_quartos') n.valor = JSON.stringify(lerQuartos(n.valor).map((q) => ({ ...q, hospedes: q.hospedes.map(semId) })));
  }
}

export interface DadosSecao {
  /** Status da seção. */
  status?: StatusCampo;
  /** Valor de cada campo; status só conta nos obrigatórios (os demais confirmam ao preencher). */
  campos: Record<string, { valor?: string | null | unknown[]; status?: StatusCampo }>;
  responsavelId?: string | null;
  observacoes?: string | null;
}

export async function salvarSecao(db: Db, a: Acesso, eventoId: string, tipo: TipoSecao, dados: DadosSecao): Promise<void> {
  const { fichaId, secaoId } = await secaoDoShow(db, a, eventoId, tipo);
  const defs = CAMPOS[tipo];
  const anteriores = await db.select().from(fichaCampo).where(eq(fichaCampo.secaoId, secaoId));
  const statusSecao = dados.status === undefined ? undefined : validar(statusCampo, dados.status);
  const novos = Object.entries(dados.campos).map(([chave, c]) => {
    const def = defs.find((d) => d.chave === chave);
    if (!def) throw new Error('Campo desconhecido nesta seção.');
    const valor = valorDoCampo(def, c.valor);
    const informado = c.status === undefined ? undefined : validar(statusCampo, c.status);
    const anterior = anteriores.find((x) => x.chave === chave)?.valor ?? null;
    return { chave, valor, status: statusAutomatico(def, valor, informado, anterior) };
  });
  await conferirPessoas(db, defs, novos);
  if (dados.responsavelId) {
    const [u] = await db.select({ id: usuario.id }).from(usuario).where(and(eq(usuario.id, dados.responsavelId), eq(usuario.ativo, true)));
    if (!u) throw new Error('Responsável não encontrado.');
  }
  await executarComo(db, a.usuarioId, async (tx) => {
    for (const n of novos) {
      await tx
        .insert(fichaCampo)
        .values({ secaoId, chave: n.chave, valor: n.valor, status: n.status })
        .onConflictDoUpdate({ target: [fichaCampo.secaoId, fichaCampo.chave], set: { valor: n.valor, status: n.status } });
    }
    if (dados.responsavelId !== undefined || dados.observacoes !== undefined || statusSecao !== undefined) {
      await tx
        .update(fichaSecao)
        .set({
          ...(statusSecao !== undefined && { status: statusSecao }),
          ...(dados.responsavelId !== undefined && { responsavelId: dados.responsavelId || null }),
          ...(dados.observacoes !== undefined && { observacoes: dados.observacoes?.trim() || null }),
        })
        .where(eq(fichaSecao.id, secaoId));
    }
    await tocar(tx, a, fichaId);
  });
}

/** "Restaurar padrão": volta o campo (rider, flight list, room list) ao valor atual da Configuração. */
export async function restaurarPadrao(db: Db, a: Acesso, eventoId: string, tipo: TipoSecao, chave: string): Promise<void> {
  const def = CAMPOS[tipo]?.find((d) => d.chave === chave);
  if (!def?.padraoDe) throw new Error('Este campo não tem valor padrão na Configuração.');
  const { fichaId, secaoId } = await secaoDoShow(db, a, eventoId, tipo);
  const valor = await valorPadrao(db, def);
  const status = statusAutomatico(def, valor);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .insert(fichaCampo)
      .values({ secaoId, chave, valor, status })
      .onConflictDoUpdate({ target: [fichaCampo.secaoId, fichaCampo.chave], set: { valor, status } });
    await tocar(tx, a, fichaId);
  });
}

/**
 * "Usar modelo": copia o conteúdo do modelo para o campo deste show (rider, room list, flight list).
 * A ficha não fica ligada ao modelo: depois a pessoa edita como quiser.
 */
export async function usarModelo(db: Db, a: Acesso, eventoId: string, tipo: TipoSecao, chave: string, modeloId: string): Promise<void> {
  const def = CAMPOS[tipo]?.find((d) => d.chave === chave);
  if (!def?.padraoDe) throw new Error('Este campo não tem modelos.');
  const { fichaId, secaoId } = await secaoDoShow(db, a, eventoId, tipo);
  const [m] = await db.select().from(modeloDocumento).where(eq(modeloDocumento.id, modeloId));
  if (!m || m.arquivado || m.tipo !== def.padraoDe) throw new Error('Modelo não encontrado para este campo.');
  const valor = valorDoConteudo(def, m.conteudo);
  const status = statusAutomatico(def, valor);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .insert(fichaCampo)
      .values({ secaoId, chave, valor, status })
      .onConflictDoUpdate({ target: [fichaCampo.secaoId, fichaCampo.chave], set: { valor, status } });
    await tocar(tx, a, fichaId);
  });
}

// Contatos ------------------------------------------------------------------

const esquemaContato = z.object({
  funcao: z.string().trim().min(1, 'Informe a função.').max(80),
  nome: z.string().trim().min(1, 'Informe o nome.').max(120),
  telefone: z.string().nullish(),
  /** Contatos não contam como pendência; o status fica só como registro. */
  status: statusCampo.default('confirmado'),
});

export async function adicionarContato(
  db: Db,
  a: Acesso,
  eventoId: string,
  tipo: 'contatos' | 'emergencia',
  dados: z.input<typeof esquemaContato>,
): Promise<string> {
  const d = validar(esquemaContato, dados);
  const telefone = normalizarTelefone(d.telefone);
  const { fichaId, secaoId } = await secaoDoShow(db, a, eventoId, tipo);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [c] = await tx
      .insert(fichaContato)
      .values({ secaoId, funcao: d.funcao, nome: d.nome, telefone, status: d.status })
      .returning({ id: fichaContato.id });
    await tocar(tx, a, fichaId);
    return c!.id;
  });
}

/** Ficha e show do item (contato, checklist ou anexo), conferindo a edição. */
async function fichaDoItem(db: Db, a: Acesso, secaoId: string | undefined) {
  if (!secaoId) throw new Error('Item não encontrado.');
  const [s] = await db
    .select({ fichaId: ficha.id, eventoId: ficha.eventoId })
    .from(fichaSecao)
    .innerJoin(ficha, eq(ficha.id, fichaSecao.fichaId))
    .where(eq(fichaSecao.id, secaoId));
  if (!s) throw new Error('Item não encontrado.');
  return s;
}

async function contatoEditavel(db: Db, a: Acesso, id: string) {
  const [c] = await db.select().from(fichaContato).where(and(eq(fichaContato.id, id), eq(fichaContato.removido, false)));
  const s = await fichaDoItem(db, a, c?.secaoId);
  await exigirEdicao(db, a, s.eventoId);
  return s.fichaId;
}

export async function atualizarContato(db: Db, a: Acesso, id: string, dados: { status: StatusCampo }): Promise<void> {
  const status = validar(statusCampo, dados.status);
  const fichaId = await contatoEditavel(db, a, id);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(fichaContato).set({ status }).where(eq(fichaContato.id, id));
    await tocar(tx, a, fichaId);
  });
}

export async function removerContato(db: Db, a: Acesso, id: string): Promise<void> {
  const fichaId = await contatoEditavel(db, a, id);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(fichaContato).set({ removido: true }).where(eq(fichaContato.id, id));
    await tocar(tx, a, fichaId);
  });
}

// Checklist -----------------------------------------------------------------

export async function adicionarItem(db: Db, a: Acesso, eventoId: string, tipo: TipoSecao, texto: string): Promise<string> {
  const t = texto?.trim();
  if (!t) throw new Error('Escreva o item do checklist.');
  const { fichaId, secaoId } = await secaoDoShow(db, a, eventoId, tipo);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [i] = await tx.insert(fichaChecklist).values({ secaoId, texto: t.slice(0, 300) }).returning({ id: fichaChecklist.id });
    await tocar(tx, a, fichaId);
    return i!.id;
  });
}

async function itemEditavel(db: Db, a: Acesso, id: string) {
  const [i] = await db.select().from(fichaChecklist).where(and(eq(fichaChecklist.id, id), eq(fichaChecklist.removido, false)));
  const s = await fichaDoItem(db, a, i?.secaoId);
  await exigirEdicao(db, a, s.eventoId);
  return s.fichaId;
}

export async function marcarItem(db: Db, a: Acesso, id: string, feito: boolean): Promise<void> {
  const fichaId = await itemEditavel(db, a, id);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .update(fichaChecklist)
      .set({ feito, feitoPor: feito ? a.usuarioId : null, feitoEm: feito ? new Date() : null })
      .where(eq(fichaChecklist.id, id));
    await tocar(tx, a, fichaId);
  });
}

export async function removerItem(db: Db, a: Acesso, id: string): Promise<void> {
  const fichaId = await itemEditavel(db, a, id);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(fichaChecklist).set({ removido: true }).where(eq(fichaChecklist.id, id));
    await tocar(tx, a, fichaId);
  });
}

// Anexos --------------------------------------------------------------------

/** Registra um arquivo já enviado ao armazenamento privado. */
export async function registrarAnexo(
  db: Db,
  a: Acesso,
  eventoId: string,
  tipo: TipoSecao,
  dados: { caminho: string; nomeArquivo: string; tipoMime: string; tamanhoBytes: number },
): Promise<string> {
  const { fichaId, secaoId } = await secaoDoShow(db, a, eventoId, tipo);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [x] = await tx.insert(fichaAnexo).values({ ...dados, secaoId, criadoPor: a.usuarioId }).returning({ id: fichaAnexo.id });
    await tocar(tx, a, fichaId);
    return x!.id;
  });
}

/** Para abrir um anexo: quem vê a ficha vê os anexos. */
export async function obterAnexo(db: Db, a: Acesso, id: string) {
  const [x] = await db.select().from(fichaAnexo).where(and(eq(fichaAnexo.id, id), eq(fichaAnexo.removido, false)));
  const s = await fichaDoItem(db, a, x?.secaoId);
  await permissao(db, a, s.eventoId);
  return x!;
}

export async function removerAnexo(db: Db, a: Acesso, id: string): Promise<void> {
  const [x] = await db.select().from(fichaAnexo).where(and(eq(fichaAnexo.id, id), eq(fichaAnexo.removido, false)));
  const s = await fichaDoItem(db, a, x?.secaoId);
  await exigirEdicao(db, a, s.eventoId);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(fichaAnexo).set({ removido: true }).where(eq(fichaAnexo.id, id));
    await tocar(tx, a, s.fichaId);
  });
}

// ---------------------------------------------------------------------------
// Pronta: PDF do grupo e link de 7 dias
// ---------------------------------------------------------------------------

/**
 * Registra o PDF do grupo já enviado ao armazenamento: nova versão, novo link
 * (o anterior é revogado) e a ficha fica "pronta".
 */
export async function registrarPdfGrupo(
  db: Db,
  a: Acesso,
  eventoId: string,
  caminho: string,
): Promise<{ versao: number; token: string; expiraEm: Date }> {
  const e = await exigirEdicao(db, a, eventoId);
  const fichaId = await garantirFicha(db, a, e);
  const token = randomBytes(32).toString('hex');
  const expiraEm = expiracaoDoLink(e.data);
  return executarComo(db, a.usuarioId, async (tx) => {
    const [ultima] = await tx
      .select({ versao: fichaDocumento.versao })
      .from(fichaDocumento)
      .where(eq(fichaDocumento.fichaId, fichaId))
      .orderBy(desc(fichaDocumento.versao))
      .limit(1);
    const agora = new Date();
    await tx
      .update(fichaDocumento)
      .set({ revogadoEm: agora, revogadoPor: a.usuarioId })
      .where(and(eq(fichaDocumento.fichaId, fichaId), isNull(fichaDocumento.revogadoEm)));
    const versao = (ultima?.versao ?? 0) + 1;
    await tx.insert(fichaDocumento).values({ fichaId, versao, caminho, token, expiraEm, geradoPor: a.usuarioId, geradoEm: agora });
    await tx
      .update(ficha)
      .set({ status: 'pronta', prontaEm: agora, prontaPor: a.usuarioId, alteradoPor: a.usuarioId, alteradoEm: agora })
      .where(eq(ficha.id, fichaId));
    return { versao, token, expiraEm };
  });
}

export async function revogarLink(db: Db, a: Acesso, eventoId: string): Promise<void> {
  const e = await exigirEdicao(db, a, eventoId);
  const fichaId = await garantirFicha(db, a, e);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .update(fichaDocumento)
      .set({ revogadoEm: new Date(), revogadoPor: a.usuarioId })
      .where(and(eq(fichaDocumento.fichaId, fichaId), isNull(fichaDocumento.revogadoEm)));
  });
}

/** Link público do grupo: só o PDF, só enquanto não venceu nem foi revogado. */
export async function pdfPorToken(db: Db, token: string, agora = new Date()): Promise<{ caminho: string; nomeArquivo: string } | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const [d] = await db
    .select({ caminho: fichaDocumento.caminho, versao: fichaDocumento.versao, expiraEm: fichaDocumento.expiraEm, revogadoEm: fichaDocumento.revogadoEm, nome: evento.nome, data: evento.data })
    .from(fichaDocumento)
    .innerJoin(ficha, eq(ficha.id, fichaDocumento.fichaId))
    .innerJoin(evento, eq(evento.id, ficha.eventoId))
    .where(and(eq(fichaDocumento.token, token), vivo(evento)));
  if (!d || d.revogadoEm || d.expiraEm <= agora) return null;
  const nome = `${d.data.slice(8, 10)}-${d.data.slice(5, 7)} ${d.nome}`.replace(/[^\p{L}\p{N} ._-]/gu, '').trim();
  return { caminho: d.caminho, nomeArquivo: `Ficha ${nome} v${d.versao}.pdf` };
}

// ---------------------------------------------------------------------------
// Quadro da Produção e minuta de hotel
// ---------------------------------------------------------------------------

export interface CartaoDoQuadro {
  eventoId: string;
  nome: string;
  data: string;
  cidade: string;
  statusShow: Evento['status'];
  statusFicha: 'sem_ficha' | 'em_edicao' | 'pronta';
  pendentes: number | null;
  obrigatoriosTotal: number;
  obrigatoriosFeitos: number;
  progresso: { pct: number; faltam: number };
  checklistFeitos: number;
  checklistTotal: number;
  anexos: number;
}

/** Shows de hoje em diante (não cancelados): todos para quem vê todas; os escalados para a Produção. */
export async function listarQuadro(db: Db, a: Acesso, hoje: string): Promise<CartaoDoQuadro[]> {
  exigir(a, 'producao', 'ver');
  const shows = await db
    .select()
    .from(evento)
    .where(and(gte(evento.data, hoje), ne(evento.status, 'cinza'), vivo(evento)))
    .orderBy(asc(evento.data), asc(evento.inicio));
  const visiveis = [];
  for (const e of shows) {
    if (veTodas(a) || ehAdministrador(a) || (await escalado(db, a, e.id))) visiveis.push(e);
  }
  if (!visiveis.length) return [];
  const fichas = await db.select().from(ficha).where(inArray(ficha.eventoId, visiveis.map((e) => e.id)));
  const secoes = fichas.length ? await db.select().from(fichaSecao).where(inArray(fichaSecao.fichaId, fichas.map((f) => f.id))) : [];
  const ids = secoes.map((s) => s.id);
  const [campos, itens, anexos] = ids.length
    ? await Promise.all([
        db.select().from(fichaCampo).where(inArray(fichaCampo.secaoId, ids)),
        db.select().from(fichaChecklist).where(and(inArray(fichaChecklist.secaoId, ids), eq(fichaChecklist.removido, false))),
        db.select().from(fichaAnexo).where(and(inArray(fichaAnexo.secaoId, ids), eq(fichaAnexo.removido, false))),
      ])
    : [[], [], []];

  return visiveis.map((e) => {
    const f = fichas.find((x) => x.eventoId === e.id);
    const daFicha = secoes.filter((s) => s.fichaId === f?.id);
    const ids = new Set(daFicha.map((s) => s.id));
    const meus = <T extends { secaoId: string }>(l: T[]) => l.filter((x) => ids.has(x.secaoId));
    const checklist = meus(itens);
    const paraContar = daFicha.map((s) => ({ tipo: s.tipo, status: s.status, campos: campos.filter((c) => c.secaoId === s.id) }));
    const obrig = contarObrigatorios(paraContar);
    const checklistFeitos = checklist.filter((i) => i.feito).length;
    return {
      eventoId: e.id,
      nome: e.nome,
      data: e.data,
      cidade: e.cidade,
      statusShow: e.status,
      statusFicha: f ? f.status : 'sem_ficha',
      pendentes: f ? contarPendentes(paraContar) : null,
      obrigatoriosTotal: obrig.total,
      obrigatoriosFeitos: obrig.feitos,
      progresso: progressoDaFicha({
        obrigatoriosTotal: obrig.total,
        obrigatoriosFeitos: obrig.feitos,
        checklistTotal: checklist.length,
        checklistFeitos,
      }),
      checklistFeitos,
      checklistTotal: checklist.length,
      anexos: meus(anexos).length,
    };
  });
}

/** Pedido de reserva para o hotel, com a hospedagem da ficha e a equipe escalada. */
export async function minutaDoShow(db: Db, a: Acesso, eventoId: string): Promise<string> {
  const f = await abrirFicha(db, a, eventoId);
  const h = f.secoes.find((s) => s.tipo === 'hospedagem')!;
  const v = (chave: string) => h.campos.find((c) => c.chave === chave)?.valor ?? null;
  // A minuta vai para o hotel: só nomes, sem CPF.
  const pessoas = await dadosDasPessoas(db, a, f);
  return minutaHotel({
    nomeDocumentos: await textoDaConfiguracao(db, 'nome_documentos'),
    nomeExibicao: f.nomeExibicao,
    show: { nome: f.show.nome, data: f.show.data, cidade: f.show.cidade },
    hotel: v('hotel'),
    entrada: v('entrada'),
    saida: v('saida'),
    chegada: v('chegada'),
    quartos: lerQuartos(v('quartos_lista')).map((q) => ({ ...q, hospedes: q.hospedes.map((x) => ({ ...x, nome: nomeAtual(x, pessoas) })) })),
    alimentacao: v('alimentacao'),
    hospedes: f.equipe,
  });
}

// ---------------------------------------------------------------------------
// Pessoas cadastradas nos voos e nos quartos
// ---------------------------------------------------------------------------

/** Mesma regra das telas de pessoas: administrador e Produção (editar) veem o CPF inteiro; Produção (ver), mascarado; os demais, nada. */
const veCpfInteiro = (a: Acesso) => ehAdministrador(a) || tem(a, 'producao', 'editar');
const veDadosDePessoa = (a: Acesso) => ehAdministrador(a) || tem(a, 'producao', 'ver');

/**
 * Dados atuais das pessoas citadas nos voos e nos quartos da ficha, na hora de gerar o documento.
 * Pessoa na lixeira não entra: o documento volta ao nome guardado e sem CPF.
 * O CPF vem formatado, e mascarado para quem não edita a Produção.
 */
export async function dadosDasPessoas(db: Db, a: Acesso, f: FichaCompleta): Promise<PessoasDoDocumento> {
  const ids = new Set<string>();
  for (const s of f.secoes) {
    for (const c of s.campos) {
      if (c.tipo === 'lista_voos') lerVoos(c.valor).forEach((v) => v.pessoaId && ids.add(v.pessoaId));
      if (c.tipo === 'lista_quartos') lerQuartos(c.valor).forEach((q) => q.hospedes.forEach((h) => h.pessoaId && ids.add(h.pessoaId)));
    }
  }
  if (!ids.size) return {};
  const linhas = await db
    .select({ id: pessoa.id, nome: pessoa.nomeCompleto, cpf: pessoa.cpf, nascimento: pessoa.nascimento })
    .from(pessoa)
    .where(and(inArray(pessoa.id, [...ids]), isNull(pessoa.apagadoEm)));
  const inteiro = veCpfInteiro(a);
  const ver = veDadosDePessoa(a);
  return Object.fromEntries(
    linhas.map((l) => [
      l.id,
      { nome: l.nome, cpf: l.cpf && ver ? (inteiro ? formatarCpf(l.cpf) : mascararCpf(l.cpf)) : null, nascimento: ver ? l.nascimento : null },
    ]),
  );
}

export interface OpcaoDePessoa {
  /** Pessoa cadastrada; null para quem só tem nome (convidado da equipe ou usuário sem ficha). */
  pessoaId: string | null;
  /** Nome que a lista guarda. */
  nome: string;
  /** Texto do seletor. */
  rotulo: string;
  grupo: 'equipe' | 'outras';
}

/**
 * Quem pode entrar nas listas de voo e de quarto: primeiro a equipe do show, depois as demais pessoas
 * cadastradas. Sem CPF e sem outros dados da ficha: só id e nome.
 */
export async function opcoesDePessoas(db: Db, a: Acesso, eventoId: string): Promise<OpcaoDePessoa[]> {
  const p = await permissao(db, a, eventoId);
  if (!p.podeEditar) throw new AcessoNegado();
  const rotuloDe = (completo: string, artistico: string | null) => (artistico && artistico !== completo ? `${completo} (${artistico})` : completo);
  const equipe = await db
    .select({
      nomeLivre: eventoEquipe.nome,
      nomeUsuario: usuario.nome,
      pessoaId: pessoa.id,
      nomeCompleto: pessoa.nomeCompleto,
      nomeArtistico: pessoa.nomeArtistico,
    })
    .from(eventoEquipe)
    .leftJoin(usuario, eq(usuario.id, eventoEquipe.usuarioId))
    // Usuário com login mapeia pela ficha de pessoa ligada a ele (pessoa.usuarioId).
    .leftJoin(pessoa, and(isNull(pessoa.apagadoEm), or(eq(pessoa.id, eventoEquipe.pessoaId), eq(pessoa.usuarioId, eventoEquipe.usuarioId))))
    .where(eq(eventoEquipe.eventoId, eventoId))
    .orderBy(asc(eventoEquipe.criadoEm));
  const saida: OpcaoDePessoa[] = [];
  const usadas = new Set<string>();
  for (const e of equipe) {
    if (e.pessoaId) {
      if (usadas.has(e.pessoaId)) continue;
      usadas.add(e.pessoaId);
      saida.push({ pessoaId: e.pessoaId, nome: e.nomeCompleto!, rotulo: rotuloDe(e.nomeCompleto!, e.nomeArtistico), grupo: 'equipe' });
      continue;
    }
    const nome = e.nomeUsuario ?? e.nomeLivre;
    if (nome) saida.push({ pessoaId: null, nome, rotulo: nome, grupo: 'equipe' });
  }
  const outras = await db
    .select({ id: pessoa.id, nomeCompleto: pessoa.nomeCompleto, nomeArtistico: pessoa.nomeArtistico })
    .from(pessoa)
    .where(isNull(pessoa.apagadoEm))
    .orderBy(asc(pessoa.nomeCompleto));
  for (const o of outras) {
    if (usadas.has(o.id)) continue;
    saida.push({ pessoaId: o.id, nome: o.nomeCompleto, rotulo: rotuloDe(o.nomeCompleto, o.nomeArtistico), grupo: 'outras' });
  }
  return saida;
}
