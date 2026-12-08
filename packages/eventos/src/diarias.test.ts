import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { AcessoNegado } from '@djboss/core';
import { lancamento } from '@djboss/db/schema';
import { cancelarLancamento } from '@djboss/financeiro';
import { diasDeViagem, lancarDiarias } from './diarias';
import { adicionarEquipe, criarEvento } from './eventos';
import { gastosDoShow } from './gastos-show';
import { PedidoInvalido } from './recibo';
import { montarCenario, SHOW_VERDE } from './teste-apoio';

// Dados fictícios.
let c: Awaited<ReturnType<typeof montarCenario>>;
let show: string;

beforeAll(async () => {
  c = await montarCenario();
  show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show das diárias', data: '2027-03-06' });
  await adicionarEquipe(c.db, c.dono, show, { nome: 'Ana Exemplo', funcao: 'Roadie' });
  await adicionarEquipe(c.db, c.dono, show, { nome: 'Beto Exemplo', funcao: 'Técnico de som' });
});
afterAll(() => c.fechar());

const dados = (extra: Partial<Parameters<typeof lancarDiarias>[2]> = {}) => ({
  eventoId: show,
  dias: 3,
  valorDiaCentavos: 8000,
  categoriaId: c.cat('Logística'),
  ...extra,
});

describe('dias de viagem', () => {
  it('conta do dia da primeira saída ao dia da última chegada, os dois incluídos', () => {
    expect(
      diasDeViagem(
        [
          { saida: '2026-12-10T08:00', chegada: '2026-12-10T12:00' },
          { saida: '2026-12-12T09:00', chegada: '2026-12-12T13:00' },
        ],
        '2026-12-11',
      ),
    ).toBe(3);
  });
  it('sem deslocamentos, é 1 dia', () => {
    expect(diasDeViagem([], '2026-12-11')).toBe(1);
  });
  it('um deslocamento no mesmo dia é 1 dia; vira a noite, 2 dias', () => {
    expect(diasDeViagem([{ saida: '2026-12-10 08:00:00', chegada: '2026-12-10 12:00:00' }], '2026-12-10')).toBe(1);
    expect(diasDeViagem([{ saida: '2026-12-10T22:00', chegada: '2026-12-11T02:00' }], '2026-12-11')).toBe(2);
  });
});

describe('lançar diárias', () => {
  it('cria uma despesa prevista por pessoa: dias × valor, ligada ao show, no dia do show', async () => {
    const r = await lancarDiarias(c.db, c.financeiro, dados());
    expect(r).toEqual({ criados: 2, jaTinham: 0 });
    const ls = (await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, show), eq(lancamento.tipo, 'despesa')))).filter((l) => l.descricao.startsWith('Diária da equipe:'));
    expect(ls.map((l) => l.descricao).sort()).toEqual(['Diária da equipe: Ana Exemplo', 'Diária da equipe: Beto Exemplo']);
    for (const l of ls) {
      expect(l).toMatchObject({ valorCentavos: 24000, status: 'previsto', vencimento: '2027-03-06', caixaId: c.caixas.pj, categoriaId: c.cat('Logística') });
    }
  });

  it('aparece nos gastos do show', async () => {
    const g = await gastosDoShow(c.db, c.financeiro, show);
    expect(g.filter((x) => x.descricao.startsWith('Diária da equipe:')).map((x) => x.valorCentavos)).toEqual([24000, 24000]);
  });

  it('rodar de novo não duplica', async () => {
    expect(await lancarDiarias(c.db, c.financeiro, dados())).toEqual({ criados: 0, jaTinham: 2 });
  });

  it('um lançamento cancelado não conta como "já tem"', async () => {
    const [l] = await c.db.select().from(lancamento).where(eq(lancamento.descricao, 'Diária da equipe: Ana Exemplo'));
    await cancelarLancamento(c.db, c.financeiro, l!.id, 'Teste');
    expect(await lancarDiarias(c.db, c.financeiro, dados())).toEqual({ criados: 1, jaTinham: 1 });
  });

  it('quem entra na equipe depois recebe só a sua', async () => {
    await adicionarEquipe(c.db, c.dono, show, { nome: 'Caio Exemplo', funcao: 'Roadie' });
    expect(await lancarDiarias(c.db, c.financeiro, dados())).toEqual({ criados: 1, jaTinham: 2 });
  });

  it('dias inválidos, valor inválido ou show sem equipe viram PedidoInvalido', async () => {
    await expect(lancarDiarias(c.db, c.financeiro, dados({ dias: 0 }))).rejects.toThrow(PedidoInvalido);
    await expect(lancarDiarias(c.db, c.financeiro, dados({ dias: 1.5 }))).rejects.toThrow(PedidoInvalido);
    await expect(lancarDiarias(c.db, c.financeiro, dados({ valorDiaCentavos: 0 }))).rejects.toThrow(PedidoInvalido);
    const vazio = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show sem equipe', data: '2027-03-13' });
    await expect(lancarDiarias(c.db, c.financeiro, dados({ eventoId: vazio }))).rejects.toThrow(PedidoInvalido);
  });

  it('exige Financeiro (editar) e acesso à agenda', async () => {
    await expect(lancarDiarias(c.db, c.leitor, dados())).rejects.toThrow(AcessoNegado);
    await expect(lancarDiarias(c.db, c.producao, dados())).rejects.toThrow(AcessoNegado);
    await expect(lancarDiarias(c.db, c.vendedor, dados())).rejects.toThrow(AcessoNegado);
  });
});

describe('pessoas com o mesmo nome', () => {
  it('cada uma recebe a sua; rodar de novo não duplica; uma terceira entra depois', async () => {
    const dia = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show dos Joões', data: '2027-03-20' });
    await adicionarEquipe(c.db, c.dono, dia, { nome: 'João Exemplo', funcao: 'Roadie' });
    await adicionarEquipe(c.db, c.dono, dia, { nome: 'João Exemplo', funcao: 'Técnico de som' });
    const contar = async () =>
      (await c.db.select().from(lancamento).where(and(eq(lancamento.eventoId, dia), eq(lancamento.descricao, 'Diária da equipe: João Exemplo')))).length;
    expect(await lancarDiarias(c.db, c.financeiro, dados({ eventoId: dia }))).toEqual({ criados: 2, jaTinham: 0 });
    expect(await contar()).toBe(2);
    expect(await lancarDiarias(c.db, c.financeiro, dados({ eventoId: dia }))).toEqual({ criados: 0, jaTinham: 2 });
    await adicionarEquipe(c.db, c.dono, dia, { nome: 'João Exemplo', funcao: 'Iluminador' });
    expect(await lancarDiarias(c.db, c.financeiro, dados({ eventoId: dia }))).toEqual({ criados: 1, jaTinham: 2 });
    expect(await contar()).toBe(3);
  });

  it('duplo envio ao mesmo tempo não duplica', async () => {
    const dia = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Show duplo envio', data: '2027-03-27' });
    await adicionarEquipe(c.db, c.dono, dia, { nome: 'Dani Exemplo', funcao: 'Roadie' });
    const [x, y] = await Promise.all([lancarDiarias(c.db, c.financeiro, dados({ eventoId: dia })), lancarDiarias(c.db, c.financeiro, dados({ eventoId: dia }))]);
    expect(x.criados + y.criados).toBe(1);
  });
});

