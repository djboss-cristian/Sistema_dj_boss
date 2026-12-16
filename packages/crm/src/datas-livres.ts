/**
 * Link público de datas livres: o contratante vê os dias livres dos meses
 * escolhidos e pode pedir uma data, que vira um lead no CRM.
 * Link público (token), expira e pode ser revogado. Nunca mostra valores,
 * clientes nem nomes de shows.
 */
import { randomBytes } from 'node:crypto';
import { and, asc, eq, or } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { cliente, clienteContato, evento, linkDatasLivres, negociacao, negociacaoHistorico, usuario } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { hojeEmSaoPaulo } from '@djboss/financeiro';

export class PedidoInvalido extends Error {}

export interface LinkDatasLivres {
  id: string;
  token: string;
  meses: string[];
  expiraEm: string;
  desativadoEm: string | null;
  criadoPor: string;
  criadoEm: string;
}

const s = (v: string | Date | null): string | null => (v == null ? null : typeof v === 'string' ? v : String(v));

/** Cria um link público de datas livres para 1 a 12 meses (AAAA-MM). */
export async function criarLinkDatasLivres(db: Db, acesso: Acesso, meses: string[], expiraEm: string): Promise<string> {
  exigir(acesso, 'crm', 'editar');
  const unicos = [...new Set(meses.filter(Boolean))];
  if (unicos.length === 0 || unicos.length > 12) throw new PedidoInvalido('Escolha de 1 a 12 meses.');
  if (unicos.some((m) => !/^\d{4}-\d{2}$/.test(m))) throw new PedidoInvalido('Use o formato AAAA-MM para os meses.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiraEm)) throw new PedidoInvalido('Informe até quando o link vale.');

  const token = randomBytes(32).toString('hex');
  await db.insert(linkDatasLivres).values({ token, meses: unicos, expiraEm: new Date(`${expiraEm}T23:59:59-03:00`), criadoPor: acesso.usuarioId });
  return token;
}

/** Lista os links públicos de datas livres (mais recentes primeiro). */
export async function listarLinksDatasLivres(db: Db, acesso: Acesso): Promise<LinkDatasLivres[]> {
  exigir(acesso, 'crm', 'ver');
  const linhas = await db.select().from(linkDatasLivres).orderBy(linkDatasLivres.criadoEm);
  return linhas.map((l) => ({
    id: l.id,
    token: l.token,
    meses: Array.isArray(l.meses) ? l.meses : [],
    expiraEm: s(l.expiraEm)!,
    desativadoEm: s(l.desativadoEm),
    criadoPor: l.criadoPor,
    criadoEm: s(l.criadoEm)!,
  }));
}

/** Desativa um link público (não apaga). */
export async function desativarLinkDatasLivres(db: Db, acesso: Acesso, id: string): Promise<void> {
  exigir(acesso, 'crm', 'editar');
  const [atualizado] = await db
    .update(linkDatasLivres)
    .set({ desativadoEm: new Date() })
    .where(eq(linkDatasLivres.id, id))
    .returning({ id: linkDatasLivres.id });
  if (!atualizado) throw new PedidoInvalido('Link não encontrado.');
}

/**
 * Dias livres dos meses do link. Mostra apenas dia, sem nome de show, cliente
 * ou valor. Um dia com show verde (confirmado) ou amarelo (reserva) não é livre.
 * Retorna null para token inválido, vencido ou desativado.
 */
export async function datasLivresPorToken(db: Db, token: string, hoje = hojeEmSaoPaulo()): Promise<{ meses: string[]; datas: string[] } | null> {
  const [l] = await db.select().from(linkDatasLivres).where(eq(linkDatasLivres.token, token)).limit(1);
  if (!l || l.desativadoEm != null) return null;
  // expiraEm é timestamp: compara como data (AAAA-MM-DD), não como texto.
  const expira = new Date(l.expiraEm).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  if (expira < hoje) return null;
  const meses = Array.isArray(l.meses) ? l.meses : [];
  if (meses.length === 0) return null;

  const ocupados = new Set(
    (
      await db
        .select({ data: evento.data })
        .from(evento)
        .where(and(or(eq(evento.status, 'verde'), eq(evento.status, 'amarelo')), vivo(evento)))
    ).map((e) => e.data),
  );

  const datas: string[] = [];
  for (const mes of meses) {
    const [ano, m] = mes.split('-').map(Number) as [number, number];
    const ultimoDia = new Date(ano, m, 0).getDate();
    for (let d = 1; d <= ultimoDia; d++) {
      const data = `${ano}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (data < hoje || ocupados.has(data)) continue;
      datas.push(data);
    }
  }
  return { meses, datas };
}

/** Pede uma data pelo link: cria o lead (cliente + negociação na etapa lead) na carteira do dono. */
export async function pedirData(
  db: Db,
  token: string,
  dados: { nome: string; whatsapp: string; cidade: string; tipoEvento?: string; dataDesejada: string },
): Promise<void> {
  const link = await datasLivresPorToken(db, token);
  if (!link) throw new PedidoInvalido('Este link de datas não existe mais.');
  if (!link.datas.includes(dados.dataDesejada)) throw new PedidoInvalido('Esta data não está mais livre.');
  const nome = dados.nome.trim().slice(0, 120);
  if (!nome) throw new PedidoInvalido('Informe seu nome.');
  const cidade = dados.cidade.trim().slice(0, 100);
  if (!cidade) throw new PedidoInvalido('Informe a cidade do evento.');

  const [dono] = await db
    .select({ id: usuario.id })
    .from(usuario)
    .where(and(eq(usuario.papel, 'dono'), eq(usuario.ativo, true)))
    .orderBy(asc(usuario.criadoEm))
    .limit(1);
  if (!dono) throw new Error('Formulário indisponível no momento. Chame no WhatsApp.');

  await executarComo(db, dono.id, async (tx) => {
    const [c] = await tx
      .insert(cliente)
      .values({ nome, cidade, cadastroIncompleto: true, carteiraVendedorId: dono.id, cadastradoPor: dono.id })
      .returning({ id: cliente.id });
    await tx.insert(clienteContato).values({ clienteId: c!.id, responsavel: nome, whatsapp: dados.whatsapp, criadoPor: dono.id });
    const [n] = await tx
      .insert(negociacao)
      .values({
        clienteId: c!.id,
        titulo: `${dados.tipoEvento?.trim() || 'Evento'} em ${cidade}`.slice(0, 150),
        origem: 'outro',
        dataDesejada: dados.dataDesejada,
        tipoEvento: dados.tipoEvento?.trim().slice(0, 80) || null,
        observacoes: 'Pedido pelo link público de datas livres.',
        criadoPor: dono.id,
      })
      .returning({ id: negociacao.id });
    await tx.insert(negociacaoHistorico).values({ negociacaoId: n!.id, tipo: 'etapa', de: null, para: 'lead', texto: 'Pedido pelo link público de datas livres', usuarioId: dono.id });
  });
}
