/**
 * Roteiro do dia: uma página para quem está na estrada. Sem valores, sem cachê, sem dados de outros shows.
 * O link público gera o PDF na hora, então sempre mostra a versão mais nova da ficha.
 */
import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import { vivo, type Db } from '@djboss/db';
import { cliente, clienteContato, deslocamento, evento, eventoEquipe, ficha, fichaCampo, fichaContato, fichaSecao, pessoa, roteiroLink, usuario } from '@djboss/db/schema';
import { executarComo, type Acesso } from '@djboss/core';
import { exigirEdicao } from './ficha';
import { dataBR, expiracaoDoLink, formatarTelefone, lerVoos } from './regras';

export interface Roteiro {
  show: { nome: string; data: string; inicio: string | null; fim: string | null; local: string | null; endereco: string | null; cidade: string };
  saidas: { tipo: string; origem: string; destino: string; saida: string }[];
  passagemSom: string | null;
  hotel: { nome: string; endereco: string | null; telefone: string | null } | null;
  voos: { nome: string; voo: string; codigo: string | null }[];
  contatoContratante: { nome: string; telefone: string | null } | null;
  equipe: { nome: string; funcao: string }[];
}

const limpo = (v: string | null | undefined) => (v?.trim() ? v.trim() : null);

/** "2027-03-05 08:00:00" ou "2027-03-05T08:00" vira "2027-03-05 08:00". */
const saidaCurta = (s: string) => s.replace('T', ' ').slice(0, 16);

/** Monta o roteiro a partir dos dados atuais do show. Lê só o que a produção compartilha: nunca valores. */
export async function montarRoteiro(db: Db, eventoId: string): Promise<Roteiro> {
  const [e] = await db.select().from(evento).where(and(eq(evento.id, eventoId), vivo(evento)));
  if (!e) throw new Error('Show não encontrado.');

  // Ficha (se já foi aberta): valores por "seção.chave" e contatos.
  const valores = new Map<string, string | null>();
  let contatosFicha: { funcao: string; nome: string; telefone: string | null }[] = [];
  const [f] = await db.select({ id: ficha.id }).from(ficha).where(eq(ficha.eventoId, eventoId));
  if (f) {
    const secoes = await db.select().from(fichaSecao).where(eq(fichaSecao.fichaId, f.id));
    const tipoPorId = new Map(secoes.map((s) => [s.id, s.tipo]));
    const campos = await db.select({ secaoId: fichaCampo.secaoId, chave: fichaCampo.chave, valor: fichaCampo.valor }).from(fichaCampo).where(inArray(fichaCampo.secaoId, secoes.map((s) => s.id)));
    for (const c of campos) {
      const tipo = tipoPorId.get(c.secaoId);
      if (tipo) valores.set(`${tipo}.${c.chave}`, c.valor);
    }
    const contatosSecao = secoes.find((s) => s.tipo === 'contatos');
    if (contatosSecao) {
      contatosFicha = await db
        .select({ funcao: fichaContato.funcao, nome: fichaContato.nome, telefone: fichaContato.telefone })
        .from(fichaContato)
        .where(and(eq(fichaContato.secaoId, contatosSecao.id), eq(fichaContato.removido, false)))
        .orderBy(asc(fichaContato.criadoEm));
    }
  }
  const v = (chave: string) => limpo(valores.get(chave));

  const desl = await db.select().from(deslocamento).where(eq(deslocamento.eventoId, eventoId)).orderBy(asc(deslocamento.saida));

  const nomeHotel = v('hospedagem.hotel');
  const aereo = v('transporte.tipo') === 'aereo';

  // Contratante: Promoter (ou o primeiro contato) da ficha; sem isso, o contato principal do cliente.
  let contatoContratante: Roteiro['contatoContratante'] = null;
  const daFicha = contatosFicha.find((c) => c.funcao === 'Promoter') ?? contatosFicha.find((c) => c.funcao !== 'Emergência');
  if (daFicha) contatoContratante = { nome: daFicha.nome, telefone: daFicha.telefone };
  else if (e.clienteId) {
    const [cc] = await db
      .select({ nome: clienteContato.responsavel, whatsapp: clienteContato.whatsapp, empresa: cliente.nome })
      .from(clienteContato)
      .innerJoin(cliente, eq(cliente.id, clienteContato.clienteId))
      .where(and(eq(clienteContato.clienteId, e.clienteId), eq(clienteContato.removido, false)))
      .orderBy(asc(clienteContato.criadoEm))
      .limit(1);
    if (cc) contatoContratante = { nome: cc.nome ?? cc.empresa, telefone: cc.whatsapp };
  }

  const equipe = await db
    .select({ nomeLivre: eventoEquipe.nome, nomeUsuario: usuario.nome, nomeArtistico: pessoa.nomeArtistico, nomeCompleto: pessoa.nomeCompleto, funcao: eventoEquipe.funcao })
    .from(eventoEquipe)
    .leftJoin(usuario, eq(usuario.id, eventoEquipe.usuarioId))
    .leftJoin(pessoa, eq(pessoa.id, eventoEquipe.pessoaId))
    .where(eq(eventoEquipe.eventoId, eventoId))
    .orderBy(asc(eventoEquipe.criadoEm));

  return {
    show: {
      nome: e.nome,
      data: e.data,
      inicio: v('apresentacao.horario_set') ?? e.inicio,
      fim: e.fim,
      local: v('apresentacao.local') ?? limpo(e.local),
      endereco: v('apresentacao.endereco'),
      cidade: e.cidade,
    },
    saidas: desl.map((d) => ({ tipo: d.tipo, origem: d.origem, destino: d.destino, saida: saidaCurta(d.saida) })),
    passagemSom: v('apresentacao.passagem_som'),
    hotel: nomeHotel ? { nome: nomeHotel, endereco: v('hospedagem.endereco'), telefone: v('hospedagem.telefone') } : null,
    voos: aereo ? lerVoos(valores.get('transporte.voos')).map((x) => ({ nome: x.nome, voo: x.voo, codigo: limpo(x.codigo) })) : [],
    contatoContratante,
    equipe: equipe.map((l) => ({ nome: l.nomeUsuario ?? l.nomeArtistico ?? l.nomeCompleto ?? l.nomeLivre ?? '', funcao: l.funcao })),
  };
}

// ---------------------------------------------------------------------------
// PDF de 1 página (A4)
// ---------------------------------------------------------------------------

const PERMITIDOS = new Set('–—•‘’“”…€'.split(''));
const seguro = (t: string) => t.replace(/\r/g, '').replace(/[^\n\x20-\x7e\xa0-\xff]/g, (ch) => (PERMITIDOS.has(ch) ? ch : '?'));
const NOMES_TIPO: Record<string, string> = { carro: 'Carro', van: 'Van', aviao: 'Avião', onibus: 'Ônibus', outro: 'Outro' };
const horaCurta = (s: string) => `${dataBR(s.slice(0, 10)).slice(0, 5)} ${s.slice(11, 16)}`;

export async function pdfRoteiro(r: Roteiro): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(seguro(`Roteiro do dia: ${r.show.nome}`));
  doc.setCreator('DJ Boss Sistema');
  doc.setProducer('DJ Boss Sistema');
  doc.catalog.set(PDFName.of('Lang'), PDFString.of('pt-BR'));
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595.28, 841.89]);
  const margem = 42;
  const largura = 595.28 - 2 * margem;
  const fim = margem + 20; // nunca passa daqui: é sempre 1 página
  let y = 841.89 - margem;
  let cheio = false;

  const linha = (texto: string, o: { tamanho?: number; negrito?: boolean; cor?: ReturnType<typeof rgb>; x?: number } = {}) => {
    const tamanho = o.tamanho ?? 10;
    const fonte = o.negrito ? negrito : normal;
    const x = o.x ?? margem;
    // Quebra por palavras na largura disponível.
    const linhas: string[] = [];
    let atual = '';
    for (const palavra of seguro(texto).split(/\s+/)) {
      const t = atual ? `${atual} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(t, tamanho) <= largura - (x - margem)) atual = t;
      else {
        if (atual) linhas.push(atual);
        atual = palavra;
      }
    }
    linhas.push(atual);
    for (const l of linhas) {
      if (y - tamanho * 1.4 < fim) {
        cheio = true;
        return;
      }
      page.drawText(l, { x, y: y - tamanho, size: tamanho, font: fonte, color: o.cor ?? rgb(0.17, 0.13, 0.1) });
      y -= tamanho * 1.4;
    }
  };
  const titulo = (t: string) => {
    y -= 8;
    linha(t, { tamanho: 12, negrito: true, cor: rgb(0.45, 0.27, 0.15) });
  };
  const suave = rgb(0.42, 0.37, 0.32);

  linha('Roteiro do dia', { tamanho: 9, cor: suave });
  linha(r.show.nome, { tamanho: 18, negrito: true });
  const horario = r.show.inicio ? `${r.show.inicio}${r.show.fim ? `–${r.show.fim}` : ''}` : null;
  linha([dataBR(r.show.data), horario, r.show.cidade].filter(Boolean).join('  •  '), { tamanho: 11, cor: suave });
  if (r.show.local) linha(`Local: ${r.show.local}`, { negrito: true });
  if (r.show.endereco) linha(r.show.endereco, { x: margem + 12 });
  if (r.passagemSom) linha(`Passagem de som: ${r.passagemSom}`);

  if (r.saidas.length) {
    titulo('Saídas');
    for (const s of r.saidas) linha(`${horaCurta(s.saida)}  ${NOMES_TIPO[s.tipo] ?? s.tipo}: ${s.origem} para ${s.destino}`);
  }
  if (r.voos.length) {
    titulo('Voos');
    for (const x of r.voos) linha(`${x.nome}: ${x.voo}${x.codigo ? `  (código ${x.codigo})` : ''}`);
  }
  if (r.hotel) {
    titulo('Hotel');
    linha(r.hotel.nome, { negrito: true });
    if (r.hotel.endereco) linha(r.hotel.endereco, { x: margem + 12 });
    if (r.hotel.telefone) linha(formatarTelefone(r.hotel.telefone), { x: margem + 12 });
  }
  if (r.contatoContratante) {
    titulo('Contato do contratante');
    linha(`${r.contatoContratante.nome}${r.contatoContratante.telefone ? `  ${formatarTelefone(r.contatoContratante.telefone)}` : ''}`);
  }
  if (r.equipe.length) {
    titulo('Equipe');
    for (const p of r.equipe) linha(`${p.nome}: ${p.funcao}`);
  }
  if (cheio) page.drawText('Há mais itens no sistema.', { x: margem, y: margem, size: 8, font: normal, color: suave });
  page.drawText('Versão sem valores. Peça o link atualizado à produção se algo mudar.', { x: margem, y: 24, size: 7.5, font: normal, color: suave });
  return doc.save();
}

// ---------------------------------------------------------------------------
// Link sem login
// ---------------------------------------------------------------------------

/** Gera o link (o anterior deixa de valer). Vale até o fim do 7º dia depois do show. Mesma permissão de editar a ficha. */
export async function gerarLinkRoteiro(db: Db, a: Acesso, eventoId: string, agora = new Date()): Promise<{ token: string; expiraEm: Date }> {
  const e = await exigirEdicao(db, a, eventoId);
  const token = randomBytes(32).toString('hex');
  const expiraEm = expiracaoDoLink(e.data);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .update(roteiroLink)
      .set({ revogadoEm: agora })
      .where(and(eq(roteiroLink.eventoId, eventoId), isNull(roteiroLink.revogadoEm)));
    await tx.insert(roteiroLink).values({ eventoId, token, expiraEm, geradoPor: a.usuarioId, geradoEm: agora });
  });
  return { token, expiraEm };
}

export async function revogarLinkRoteiro(db: Db, a: Acesso, eventoId: string): Promise<void> {
  await exigirEdicao(db, a, eventoId);
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx
      .update(roteiroLink)
      .set({ revogadoEm: new Date() })
      .where(and(eq(roteiroLink.eventoId, eventoId), isNull(roteiroLink.revogadoEm)));
  });
}

/** Link em vigor deste show (para copiar de novo sem trocar o que já foi enviado). Mesma permissão de editar a ficha. */
export async function linkAtivoRoteiro(db: Db, a: Acesso, eventoId: string, agora = new Date()): Promise<{ token: string; expiraEm: Date } | null> {
  await exigirEdicao(db, a, eventoId);
  const [l] = await db
    .select({ token: roteiroLink.token, expiraEm: roteiroLink.expiraEm })
    .from(roteiroLink)
    .where(and(eq(roteiroLink.eventoId, eventoId), isNull(roteiroLink.revogadoEm)))
    .orderBy(desc(roteiroLink.geradoEm))
    .limit(1);
  return l && l.expiraEm > agora ? l : null;
}

/** Link público: o roteiro atual do show, só enquanto não venceu nem foi revogado nem o show foi apagado. */
export async function roteiroPorToken(db: Db, token: string, agora = new Date()): Promise<Roteiro | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const [l] = await db
    .select({ eventoId: roteiroLink.eventoId, expiraEm: roteiroLink.expiraEm, revogadoEm: roteiroLink.revogadoEm })
    .from(roteiroLink)
    .innerJoin(evento, eq(evento.id, roteiroLink.eventoId))
    .where(and(eq(roteiroLink.token, token), vivo(evento)));
  if (!l || l.revogadoEm || l.expiraEm <= agora) return null;
  return montarRoteiro(db, l.eventoId);
}
