import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { carregarAcesso, definirPermissao, desligarUsuario } from '@djboss/core';
import { AcessoNegado } from '@djboss/core';
import { desligarLinkAgenda, gerarIcs, gerarLinkAgenda, icsPorToken } from './calendario-ics';
import { cancelarEvento, criarEvento } from './eventos';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

// Dados fictícios.
const AGORA = new Date('2026-12-08T12:00:00Z');
const base = { id: 'abc-1', nome: 'Festa Exemplo', data: '2026-12-12', inicio: '22:00', fim: '23:30', local: 'Clube Exemplo', cidade: 'Curitiba', uf: 'PR', status: 'verde' as const, atualizadoEm: new Date('2026-12-01T10:00:00Z') };
const CR = String.fromCharCode(13);
const CRLF = String.fromCharCode(13, 10);
const BARRA_N = String.fromCharCode(92) + 'n';
const dias = (n: number) => new Date(AGORA.getTime() - n * 86_400_000);

describe('gerarIcs', () => {
  it('show verde com horário: início com fuso, resumo e sem valores', () => {
    const ics = gerarIcs([base], AGORA);
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART;TZID=America/Sao_Paulo:20261212T220000');
    expect(ics).toContain('DTEND;TZID=America/Sao_Paulo:20261212T233000');
    expect(ics).toContain('SUMMARY:Festa Exemplo (Curitiba)');
    expect(ics).toContain('UID:abc-1@djboss');
    expect(ics).toContain('SEQUENCE:' + Math.floor(base.atualizadoEm.getTime() / 1000));
    expect(ics).not.toContain('R$');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics).toContain('X-WR-CALNAME:DJ Boss — shows');
    expect(ics).toContain('DTSTAMP:20261208T120000Z');
    expect(ics.split('\r\n').every((l) => !l.includes('\n'))).toBe(true);
  });
  it('show sem horário é de dia inteiro', () => {
    const ics = gerarIcs([{ ...base, inicio: null, fim: null }], AGORA);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261212');
    expect(ics).toContain('DTEND;VALUE=DATE:20261213');
  });
  it('fim antes do início vira o dia seguinte', () => {
    const ics = gerarIcs([{ ...base, inicio: '23:00', fim: '02:00' }], AGORA);
    expect(ics).toContain('DTEND;TZID=America/Sao_Paulo:20261213T020000');
  });
  it('declara o fuso America/Sao_Paulo (VTIMEZONE) depois das linhas X-WR', () => {
    const ics = gerarIcs([base], AGORA);
    const bloco = ['BEGIN:VTIMEZONE', 'TZID:America/Sao_Paulo', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:-0300', 'TZOFFSETTO:-0300', 'TZNAME:-03', 'END:STANDARD', 'END:VTIMEZONE'].join(CRLF);
    expect(ics).toContain(bloco);
    expect(ics.indexOf('X-WR-TIMEZONE')).toBeLessThan(ics.indexOf('BEGIN:VTIMEZONE'));
    expect(ics.indexOf('END:VTIMEZONE')).toBeLessThan(ics.indexOf('BEGIN:VEVENT'));
  });
  it('escapa CR solto (e CRLF) como quebra de linha', () => {
    const nome = 'A' + CR + 'B' + CRLF + 'C';
    expect(gerarIcs([{ ...base, nome }], AGORA)).toContain('SUMMARY:A' + BARRA_N + 'B' + BARRA_N + 'C (Curitiba)');
  });
  it('a janela de 90 dias usa a data de São Paulo (02h UTC ainda é o dia anterior)', () => {
    // 2026-12-09T02:00Z = 08/12 23:00 em São Paulo; corte = 08/12 - 90 = 2026-09-09.
    const agora = new Date('2026-12-09T02:00:00Z');
    expect(gerarIcs([{ ...base, data: '2026-09-09' }], agora)).toContain('BEGIN:VEVENT');
    expect(gerarIcs([{ ...base, data: '2026-09-08' }], agora)).not.toContain('BEGIN:VEVENT');
  });
  it('amarelo não entra', () => {
    const ics = gerarIcs([{ ...base, status: 'amarelo' as never }], AGORA);
    expect(ics).not.toContain('BEGIN:VEVENT');
  });
  it('cancelado há 30 dias sai como cancelado; há 90 dias não sai', () => {
    expect(gerarIcs([{ ...base, status: 'cinza', atualizadoEm: dias(30) }], AGORA)).toContain('STATUS:CANCELLED');
    expect(gerarIcs([{ ...base, status: 'cinza', atualizadoEm: dias(90) }], AGORA)).not.toContain('BEGIN:VEVENT');
  });
  it('verde com mais de 90 dias no passado não sai', () => {
    expect(gerarIcs([{ ...base, data: '2026-08-01' }], AGORA)).not.toContain('BEGIN:VEVENT');
  });
  it('escapa vírgula, ponto e vírgula e quebra de linha, e dobra linhas longas', () => {
    const ics = gerarIcs([{ ...base, nome: 'Festa, do; Zé\nFim', local: 'L'.repeat(200) }], AGORA);
    expect(ics).toContain('SUMMARY:Festa\\, do\\; Zé\\nFim (Curitiba)');
    for (const l of ics.split('\r\n')) expect(Buffer.byteLength(l, 'utf8')).toBeLessThanOrEqual(75);
  });
});

describe('link da agenda', () => {
  let c: Awaited<ReturnType<typeof montarCenario>>;
  beforeAll(async () => {
    c = await montarCenario();
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Festa Exemplo', cidade: 'Curitiba', data: '2026-12-12' });
    await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Reserva Exemplo', data: '2026-12-13', status: 'amarelo', cacheCentavos: null, prazoReserva: '2026-12-10' } as never);
  });
  afterAll(() => c.fechar());

  it('token válido devolve o calendário só com os confirmados', async () => {
    const t = await gerarLinkAgenda(c.db, c.dono);
    expect(t).toMatch(/^[0-9a-f]{64}$/);
    const ics = (await icsPorToken(c.db, t, AGORA))!;
    expect(ics).toContain('SUMMARY:Festa Exemplo (Curitiba)');
    expect(ics).not.toContain('Reserva Exemplo');
  });
  it('gerar de novo revoga o anterior', async () => {
    const a = await gerarLinkAgenda(c.db, c.dono);
    const b = await gerarLinkAgenda(c.db, c.dono);
    expect(await icsPorToken(c.db, a, AGORA)).toBeNull();
    expect(await icsPorToken(c.db, b, AGORA)).not.toBeNull();
  });
  it('gerações simultâneas deixam um só link ativo', async () => {
    const ts = await Promise.all([gerarLinkAgenda(c.db, c.financeiro), gerarLinkAgenda(c.db, c.financeiro), gerarLinkAgenda(c.db, c.financeiro)]);
    const vivos = (await Promise.all(ts.map((t) => icsPorToken(c.db, t, AGORA)))).filter((x) => x !== null);
    expect(vivos).toHaveLength(1);
  });
  it('token inválido e token desligado dão null', async () => {
    expect(await icsPorToken(c.db, 'xyz', AGORA)).toBeNull();
    expect(await icsPorToken(c.db, 'a'.repeat(64), AGORA)).toBeNull();
    const t = await gerarLinkAgenda(c.db, c.dono);
    await desligarLinkAgenda(c.db, c.dono);
    expect(await icsPorToken(c.db, t, AGORA)).toBeNull();
  });
  it('usuário desativado dá null', async () => {
    const t = await gerarLinkAgenda(c.db, c.producao);
    expect(await icsPorToken(c.db, t, AGORA)).not.toBeNull();
    await desligarUsuario(c.db, c.dono, c.producao.usuarioId);
    expect(await icsPorToken(c.db, t, AGORA)).toBeNull();
  });
  it('quem perdeu o acesso à agenda dá null; e não consegue gerar', async () => {
    const t = await gerarLinkAgenda(c.db, c.vendedor2);
    await definirPermissao(c.db, c.dono, c.vendedor2.usuarioId, 'eventos', 'nenhum');
    expect(await icsPorToken(c.db, t, AGORA)).toBeNull();
    await expect(gerarLinkAgenda(c.db, await carregarAcesso(c.db, c.vendedor2.usuarioId))).rejects.toBeInstanceOf(AcessoNegado);
  });
  it('um show cancelado depois entra como cancelado', async () => {
    const id = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Vai cancelar', data: '2026-12-20' });
    await cancelarEvento(c.db, c.dono, id, 'Contratante desistiu');
    const t = await gerarLinkAgenda(c.db, c.dono);
    const ics = (await icsPorToken(c.db, t, AGORA))!;
    expect(ics).toContain('STATUS:CANCELLED');
  });
});
