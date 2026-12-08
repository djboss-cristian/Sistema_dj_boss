/**
 * Agenda no Google Agenda e no iPhone: assinatura de calendário (.ics) pessoal, sem valores.
 * Entram os shows confirmados (verdes) dos últimos 90 dias em diante e os cancelados dos últimos 60 dias
 * (como cancelados, para sumirem do calendário). "Cancelado há N dias" conta de quando o show foi atualizado
 * pela última vez (no cancelamento).
 */
import { randomBytes } from 'node:crypto';
import { and, eq, gte, isNull, or, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { agendaLink, evento } from '@djboss/db/schema';
import { AcessoNegado, carregarAcesso, executarComo, type Acesso } from '@djboss/core';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { filtroVisivel, podeVerAgenda } from './eventos';

export interface ShowParaIcs {
  id: string;
  nome: string;
  data: string;
  inicio: string | null;
  fim: string | null;
  local: string | null;
  cidade: string;
  uf: string | null;
  status: 'verde' | 'cinza' | 'amarelo';
  atualizadoEm: Date;
}

const DIA_MS = 86_400_000;
const DIAS_VERDE_PASSADO = 90;
const DIAS_CANCELADO = 60;

const escapar = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');

/** Dobra a linha em 75 octetos (RFC 5545); a continuação começa com um espaço. Não parte caractere multibyte. */
function dobrar(linha: string): string[] {
  const partes: string[] = [];
  let atual = '';
  let bytes = 0;
  let limite = 75;
  for (const ch of linha) {
    const n = Buffer.byteLength(ch, 'utf8');
    if (bytes + n > limite) {
      partes.push(atual);
      atual = ' ';
      bytes = 1;
      limite = 75;
    }
    atual += ch;
    bytes += n;
  }
  partes.push(atual);
  return partes;
}

const compacta = (d: string) => d.replace(/-/g, '');
const somaDia = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
const hora = (h: string) => `${h.slice(0, 2)}${h.slice(3, 5)}00`;
const carimbo = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

/** Declara o fuso para o TZID dos eventos (Brasil sem horário de verão desde 2019: -03 fixo). */
const VTIMEZONE = ['BEGIN:VTIMEZONE', 'TZID:America/Sao_Paulo', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:-0300', 'TZOFFSETTO:-0300', 'TZNAME:-03', 'END:STANDARD', 'END:VTIMEZONE'];

export function gerarIcs(shows: ShowParaIcs[], agora: Date): string {
  const hoje = hojeEmSaoPaulo(agora);
  const linhas: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DJ Boss//Agenda//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escapar('DJ Boss — shows')}`, 'X-WR-TIMEZONE:America/Sao_Paulo', ...VTIMEZONE];
  for (const s of shows) {
    if (s.status === 'verde') {
      if (s.data < somaDia(hoje, -DIAS_VERDE_PASSADO)) continue;
    } else if (s.status === 'cinza') {
      if (agora.getTime() - s.atualizadoEm.getTime() > DIAS_CANCELADO * DIA_MS) continue;
    } else continue;

    linhas.push('BEGIN:VEVENT', `UID:${s.id}@djboss`, `DTSTAMP:${carimbo(agora)}`, `SEQUENCE:${Math.floor(s.atualizadoEm.getTime() / 1000)}`);
    if (s.inicio) {
      linhas.push(`DTSTART;TZID=America/Sao_Paulo:${compacta(s.data)}T${hora(s.inicio)}`);
      if (s.fim) {
        // Fim igual ou antes do início: o show passa da meia-noite, então termina no dia seguinte.
        const dia = s.fim <= s.inicio ? somaDia(s.data, 1) : s.data;
        linhas.push(`DTEND;TZID=America/Sao_Paulo:${compacta(dia)}T${hora(s.fim)}`);
      }
    } else {
      linhas.push(`DTSTART;VALUE=DATE:${compacta(s.data)}`, `DTEND;VALUE=DATE:${compacta(somaDia(s.data, 1))}`);
    }
    linhas.push(`SUMMARY:${escapar(`${s.nome} (${s.cidade})`)}`);
    const onde = [s.local?.trim(), s.cidade, s.uf].filter(Boolean).join(', ');
    if (onde) linhas.push(`LOCATION:${escapar(onde)}`);
    linhas.push(s.status === 'cinza' ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED', 'END:VEVENT');
  }
  linhas.push('END:VCALENDAR');
  return linhas.flatMap(dobrar).join('\r\n') + '\r\n';
}

/** Gera o link pessoal (o anterior deixa de valer). Uma só geração por vez por pessoa. */
export async function gerarLinkAgenda(db: Db, a: Acesso): Promise<string> {
  if (!podeVerAgenda(a)) throw new AcessoNegado();
  const token = randomBytes(32).toString('hex');
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`agenda:${a.usuarioId}`}))`);
    await tx.update(agendaLink).set({ revogadoEm: new Date() }).where(and(eq(agendaLink.usuarioId, a.usuarioId), isNull(agendaLink.revogadoEm)));
    await tx.insert(agendaLink).values({ usuarioId: a.usuarioId, token });
  });
  return token;
}

export async function desligarLinkAgenda(db: Db, a: Acesso): Promise<void> {
  await executarComo(db, a.usuarioId, async (tx) => {
    await tx.update(agendaLink).set({ revogadoEm: new Date() }).where(and(eq(agendaLink.usuarioId, a.usuarioId), isNull(agendaLink.revogadoEm)));
  });
}

/** Link em vigor da pessoa (para mostrar de novo), ou null. */
export async function linkAtivoAgenda(db: Db, a: Acesso): Promise<string | null> {
  if (!podeVerAgenda(a)) return null;
  const [l] = await db
    .select({ token: agendaLink.token })
    .from(agendaLink)
    .where(and(eq(agendaLink.usuarioId, a.usuarioId), isNull(agendaLink.revogadoEm)));
  return l?.token ?? null;
}

/** Link público: o calendário da pessoa, só se o link vale, ela está ativa e ainda tem acesso à agenda. */
export async function icsPorToken(db: Db, token: string, agora = new Date()): Promise<string | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const [l] = await db
    .select({ usuarioId: agendaLink.usuarioId, revogadoEm: agendaLink.revogadoEm })
    .from(agendaLink)
    .where(eq(agendaLink.token, token));
  if (!l || l.revogadoEm) return null;
  const a = await carregarAcesso(db, l.usuarioId).catch(() => null);
  if (!a || !a.ativo || !podeVerAgenda(a)) return null;

  const corteVerde = somaDia(hojeEmSaoPaulo(agora), -DIAS_VERDE_PASSADO);
  const corteCancelado = new Date(agora.getTime() - DIAS_CANCELADO * DIA_MS);
  const quando = sql`coalesce(${evento.canceladoEm}, ${evento.atualizadoEm}, ${evento.criadoEm})`;
  const linhas = await db
    .select()
    .from(evento)
    .where(
      and(
        vivo(evento),
        filtroVisivel(a),
        or(and(eq(evento.status, 'verde'), gte(evento.data, corteVerde)), and(eq(evento.status, 'cinza'), sql`${quando} >= ${corteCancelado.toISOString()}::timestamptz`)),
      ),
    )
    .orderBy(evento.data);
  return gerarIcs(
    linhas.map((e) => ({
      id: e.id,
      nome: e.nome,
      data: e.data,
      inicio: e.inicio,
      fim: e.fim,
      local: e.local,
      cidade: e.cidade,
      uf: e.uf,
      status: e.status as ShowParaIcs['status'],
      atualizadoEm: e.status === 'cinza' ? (e.canceladoEm ?? e.atualizadoEm ?? e.criadoEm) : (e.atualizadoEm ?? e.criadoEm),
    })),
    agora,
  );
}
