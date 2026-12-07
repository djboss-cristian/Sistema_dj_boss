import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, ne, sql } from 'drizzle-orm';
import { auditoria, evento, importacaoSystemOne, lancamento } from '@djboss/db/schema';
import { AcessoNegado } from '@djboss/core';
import { criarEvento } from './eventos';
import {
  CORTE_SYSTEM_ONE,
  importarSystemOne,
  lerData,
  lerStatus,
  lerValor,
  previaSystemOne,
  reduzirTabela,
  sugerirColunas,
  type MapaColunas,
} from './system-one';
import { montarCenario } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;

beforeAll(async () => {
  c = await montarCenario();
});
afterAll(() => c.fechar());

/** Arquivo fictício no formato de uma exportação: inclui colunas de contato, que nunca podem entrar. */
const CABECALHO = ['Código', 'Data', 'Evento', 'Cidade', 'UF', 'Local', 'Contratante', 'Telefone', 'E-mail do contratante', 'Status', 'Cachê'];
const linha = (codigo: string, data: string, nome: string, cidade: string, status: string, cache: string, telefone = '(41) 99999-0001') => [
  codigo,
  data,
  nome,
  cidade,
  'PR',
  'Arena Exemplo',
  'Contratante Fictício',
  telefone,
  'contato@exemplo.test',
  status,
  cache,
];

function tabela(...linhas: string[][]) {
  return [CABECALHO, ...linhas];
}

const mapaDe = (t: string[][]): MapaColunas => sugerirColunas(reduzirTabela(t)[0]!);

const contarEventos = async () => (await c.db.select({ n: sql<number>`count(*)::int` }).from(evento))[0]!.n;

const lancamentosAtivos = (id: string) =>
  c.db
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.eventoId, id), ne(lancamento.status, 'cancelado')));

describe('leitura das células', () => {
  it('lê datas em dd/mm/aaaa, dd/mm/aa, aaaa-mm-dd e número de série do Excel', () => {
    expect(lerData('06/03/2027')).toBe('2027-03-06');
    expect(lerData('6/3/27')).toBe('2027-03-06');
    expect(lerData('2027-03-06')).toBe('2027-03-06');
    expect(lerData('46452')).toBe('2027-03-06');
    expect(lerData('31/02/2027')).toBeNull();
    expect(lerData('amanhã')).toBeNull();
  });

  it('lê valores em reais com e sem separador de milhar, em centavos inteiros', () => {
    expect(lerValor('R$ 12.000,00')).toBe(1200000);
    expect(lerValor('12000')).toBe(1200000);
    expect(lerValor('12000.5')).toBe(1200050);
    expect(lerValor('12.000')).toBe(1200000);
    expect(lerValor('8.500,5')).toBe(850050);
    expect(lerValor('')).toBeNull();
    expect(() => lerValor('doze mil')).toThrow(/cachê/i);
  });

  it('entende o status escrito de vários jeitos', () => {
    expect(lerStatus('Confirmado')).toBe('verde');
    expect(lerStatus('REALIZADO')).toBe('verde');
    expect(lerStatus('Cancelado')).toBe('cinza');
    expect(lerStatus('Pré-reserva')).toBe('amarelo');
    expect(lerStatus('Opção')).toBe('amarelo');
    expect(lerStatus('???')).toBeNull();
  });

  it('entende os status em inglês da exportação do System One', () => {
    expect(lerStatus('Confirmed')).toBe('verde');
    expect(lerStatus('Blocked')).toBe('amarelo');
    expect(lerStatus('Bloqueado')).toBe('amarelo');
    expect(lerStatus('Booking Cancelado')).toBe('cinza');
    expect(lerStatus('Reserva Cancelada')).toBe('cinza');
  });
});

describe('show fora do Brasil', () => {
  it('país na coluna UF vai junto da cidade e a UF fica vazia; UF estranha continua com erro', async () => {
    const t = tabela(linha('S1-400', '10/01/2027', 'Show Internacional', 'Cidade Exemplo', 'Confirmed', '20.000,00'));
    t[1]![4] = 'Paraguai';
    const t2 = tabela(linha('S1-401', '11/01/2027', 'UF errada', 'Cidade Exemplo', 'Confirmed', '1.000,00'));
    t2[1]![4] = 'P1';
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas[0]!.situacao).toBe('novo');
    expect(p.linhas[0]!.show).toMatchObject({ cidade: 'Cidade Exemplo (Paraguai)', uf: null });
    const p2 = await previaSystemOne(c.db, c.dono, t2, mapaDe(t2));
    expect(p2.linhas[0]!.motivo).toMatch(/UF/);
  });
});

describe('linha sem cidade', () => {
  it('reserva e cancelado sem cidade entram como "A definir"; confirmado continua exigindo cidade', async () => {
    const t = tabela(
      linha('S1-300', '20/12/2026', 'Data bloqueada', '', 'Blocked', ''),
      linha('S1-301', '21/12/2026', 'Reserva caiu', '', 'Reserva Cancelada', ''),
      linha('S1-302', '22/12/2026', 'Confirmado sem cidade', '', 'Confirmed', '5.000,00'),
    );
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas.map((l) => l.situacao)).toEqual(['novo', 'novo', 'erro']);
    expect(p.linhas[0]!.show?.cidade).toBe('A definir');
    expect(p.linhas[2]!.motivo).toMatch(/cidade/i);
  });
});

describe('colunas de contato da agência', () => {
  it('são removidas antes de qualquer leitura (telefone, e-mail, documento, responsável)', () => {
    const t = reduzirTabela([['Data', 'Telefone', 'WhatsApp', 'E-mail', 'CPF', 'CNPJ', 'Responsável', 'Evento'], ['06/03/2027', '1', '2', '3', '4', '5', '6', 'Show']]);
    expect(t).toEqual([
      ['Data', 'Evento'],
      ['06/03/2027', 'Show'],
    ]);
  });

  it('a sugestão acha as colunas do show pelo nome do cabeçalho', () => {
    const mapa = mapaDe(tabela());
    const cab = reduzirTabela(tabela())[0]!;
    expect(cab[mapa.codigo!]).toBe('Código');
    expect(cab[mapa.data!]).toBe('Data');
    expect(cab[mapa.nome!]).toBe('Evento');
    expect(cab[mapa.cidade!]).toBe('Cidade');
    expect(cab[mapa.status!]).toBe('Status');
    expect(cab[mapa.cache!]).toBe('Cachê');
    expect(cab).not.toContain('Telefone');
  });

  it('nenhum dado de contato chega ao banco, mesmo presente no arquivo', async () => {
    const t = tabela(linha('S1-CONTATO', '14/11/2026', 'Show com contato', 'Curitiba', 'Confirmado', '9.000,00', '(41) 98888-7777'));
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'contato.xlsx', tabela: t, mapa: mapaDe(t) });
    const [e] = await c.db.select().from(evento).where(eq(evento.systemOneId, 'S1-CONTATO'));
    expect(e).toBeDefined();
    const gravado = JSON.stringify(e);
    expect(gravado).not.toMatch(/98888|contato@exemplo/);
    const [vazou] = await c.db
      .select({ n: sql<number>`count(*)::int` })
      .from(auditoria)
      .where(sql`${auditoria.depois}::text like '%98888%'`);
    expect(vazou!.n).toBe(0);
  });
});

describe('prévia', () => {
  it('não grava nada e aponta novo, erro e repetido na planilha', async () => {
    const antes = await contarEventos();
    const t = tabela(
      linha('S1-100', '20/11/2026', 'Show novo', 'Londrina', 'Confirmado', '10.000,00'),
      linha('S1-101', '', 'Sem data', 'Londrina', 'Confirmado', '10.000,00'),
      linha('S1-102', '21/11/2026', 'Verde sem cachê', 'Londrina', 'Confirmado', ''),
      linha('S1-103', '22/11/2026', 'Status estranho', 'Londrina', '???', '1.000,00'),
      linha('S1-100', '20/11/2026', 'Show novo', 'Londrina', 'Confirmado', '10.000,00'),
    );
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas.map((l) => l.situacao)).toEqual(['novo', 'erro', 'erro', 'erro', 'erro']);
    expect(p.linhas[1]!.motivo).toMatch(/data/i);
    expect(p.linhas[2]!.motivo).toMatch(/cachê/i);
    expect(p.linhas[3]!.motivo).toMatch(/status/i);
    expect(p.linhas[4]!.motivo).toMatch(/repetid/i);
    expect(await contarEventos()).toBe(antes);
  });

  it('só o administrador importa do System One', async () => {
    const t = tabela(linha('S1-X', '20/11/2026', 'X', 'Londrina', 'Confirmado', '1.000,00'));
    await expect(previaSystemOne(c.db, c.financeiro, t, mapaDe(t))).rejects.toBeInstanceOf(AcessoNegado);
    await expect(importarSystemOne(c.db, c.vendedor, { nomeArquivo: 'x.csv', tabela: t, mapa: mapaDe(t) })).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('a data de corte padrão é 01/11/2026', () => {
    expect(CORTE_SYSTEM_ONE).toBe('2026-11-01');
  });
});

describe('importação', () => {
  const t = tabela(
    linha('S1-200', '28/11/2026', 'Rodeio Novembro', 'Maringá', 'Confirmado', '12.000,00'),
    linha('S1-201', '10/08/2026', 'Festa de Agosto', 'Maringá', 'Realizado', '8.000,00'),
    linha('S1-202', '05/12/2026', 'Opção Dezembro', 'Maringá', 'Pré-reserva', '7.000,00'),
  );

  it('cria os shows com origem importação; só os de novembro em diante geram cachê e comissão', async () => {
    const r = await importarSystemOne(c.db, c.dono, { nomeArquivo: 'shows.xlsx', tabela: t, mapa: mapaDe(t) });
    expect(r).toEqual({ criados: 3, atualizados: 0, ignorados: 0 });
    const [nov] = await c.db.select().from(evento).where(eq(evento.systemOneId, 'S1-200'));
    const [ago] = await c.db.select().from(evento).where(eq(evento.systemOneId, 'S1-201'));
    const [dez] = await c.db.select().from(evento).where(eq(evento.systemOneId, 'S1-202'));
    expect(nov!.origem).toBe('importacao');
    expect(nov!.semFinanceiro).toBe(false);
    const ls = await lancamentosAtivos(nov!.id);
    expect(ls.map((l) => l.origemEvento).sort()).toEqual(['cache', 'comissao']);
    expect(ago!.semFinanceiro).toBe(true);
    expect(await lancamentosAtivos(ago!.id)).toHaveLength(0);
    expect(dez!.status).toBe('amarelo');
    expect(dez!.prazoReserva).toBe('2026-12-05');
    const [registro] = await c.db.select().from(importacaoSystemOne).where(eq(importacaoSystemOne.nomeArquivo, 'shows.xlsx'));
    expect(registro).toMatchObject({ criados: 3, atualizados: 0, importadoPor: c.dono.usuarioId });
  });

  it('importar o mesmo arquivo de novo não duplica shows nem lançamentos', async () => {
    const antes = await contarEventos();
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas.map((l) => l.situacao)).toEqual(['igual', 'antes_do_corte', 'igual']);
    const r = await importarSystemOne(c.db, c.dono, { nomeArquivo: 'shows.xlsx', tabela: t, mapa: mapaDe(t) });
    expect(r).toEqual({ criados: 0, atualizados: 0, ignorados: 3 });
    expect(await contarEventos()).toBe(antes);
    const [nov] = await c.db.select().from(evento).where(eq(evento.systemOneId, 'S1-200'));
    expect(await lancamentosAtivos(nov!.id)).toHaveLength(2);
  });

  it('de novembro em diante atualiza só o que mudou, e o financeiro acompanha', async () => {
    const t2 = tabela(linha('S1-200', '28/11/2026', 'Rodeio Novembro', 'Maringá', 'Confirmado', '15.000,00'));
    const p = await previaSystemOne(c.db, c.dono, t2, mapaDe(t2));
    expect(p.linhas[0]!.situacao).toBe('atualiza');
    expect(p.linhas[0]!.mudancas).toEqual([{ campo: 'Cachê', de: 'R$ 12.000,00', para: 'R$ 15.000,00' }]);
    expect(await importarSystemOne(c.db, c.dono, { nomeArquivo: 'v2.xlsx', tabela: t2, mapa: mapaDe(t2) })).toEqual({
      criados: 0,
      atualizados: 1,
      ignorados: 0,
    });
    const [nov] = await c.db.select().from(evento).where(eq(evento.systemOneId, 'S1-200'));
    expect(nov!.cacheCentavos).toBe(1500000);
    const cache = (await lancamentosAtivos(nov!.id)).find((l) => l.origemEvento === 'cache');
    expect(cache!.valorCentavos).toBe(1500000);
  });

  it('repetido anterior ao corte não é alterado, mesmo lançado à mão no sistema', async () => {
    const manual = await criarEvento(c.db, c.dono, {
      nome: 'Aniversário da Casa',
      data: '2026-10-10',
      cidade: 'Cascavel',
      uf: 'PR',
      cacheCentavos: 500000,
      status: 'verde',
    });
    const t3 = tabela(linha('S1-300', '10/10/2026', 'Aniversário da casa', 'Cascavel', 'Confirmado', '9.999,00'));
    const p = await previaSystemOne(c.db, c.dono, t3, mapaDe(t3));
    expect(p.linhas[0]).toMatchObject({ situacao: 'antes_do_corte', eventoId: manual });
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'v3.xlsx', tabela: t3, mapa: mapaDe(t3) });
    const [e] = await c.db.select().from(evento).where(eq(evento.id, manual));
    expect(e!.cacheCentavos).toBe(500000);
    expect(e!.systemOneId).toBeNull();
  });

  it('sem código, reconhece o repetido pela data, cidade e nome parecido', async () => {
    const manual = await criarEvento(c.db, c.dono, {
      nome: 'Expo Agro 2026',
      data: '2026-11-15',
      cidade: 'Toledo',
      uf: 'PR',
      cacheCentavos: 700000,
      status: 'verde',
    });
    const t4 = [CABECALHO.filter((h) => h !== 'Código'), linha('', '15/11/2026', 'EXPO AGRO', 'toledo', 'Confirmado', '7.000,00').slice(1)];
    const p = await previaSystemOne(c.db, c.dono, t4, mapaDe(t4));
    expect(p.linhas[0]).toMatchObject({ situacao: 'atualiza', eventoId: manual });
    expect(p.linhas[0]!.mudancas!.map((m) => m.campo)).toEqual(['Local', 'Contratante']);
  });

  it('show com recebimento registrado não muda cachê pela importação', async () => {
    const [nov] = await c.db.select().from(evento).where(eq(evento.systemOneId, 'S1-200'));
    await c.db.update(lancamento).set({ status: 'pago', dataPagamento: '2026-12-02' }).where(eq(lancamento.eventoId, nov!.id));
    const t5 = tabela(linha('S1-200', '28/11/2026', 'Rodeio Novembro', 'Maringá', 'Confirmado', '20.000,00'));
    const p = await previaSystemOne(c.db, c.dono, t5, mapaDe(t5));
    expect(p.linhas[0]).toMatchObject({ situacao: 'erro' });
    expect(p.linhas[0]!.motivo).toMatch(/recebimento/i);
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'v5.xlsx', tabela: t5, mapa: mapaDe(t5) });
    const [depois] = await c.db.select().from(evento).where(eq(evento.id, nov!.id));
    expect(depois!.cacheCentavos).toBe(1500000);
  });

  it('dois envios ao mesmo tempo não duplicam o show', async () => {
    const t6 = [CABECALHO.filter((h) => h !== 'Código'), linha('', '29/11/2026', 'Show Duplo Clique', 'Apucarana', 'Confirmado', '6.000,00').slice(1)];
    const o = { nomeArquivo: 'duplo.csv', tabela: t6, mapa: mapaDe(t6) };
    await Promise.all([importarSystemOne(c.db, c.dono, o), importarSystemOne(c.db, c.dono, o)]);
    const achados = await c.db.select().from(evento).where(eq(evento.nome, 'Show Duplo Clique'));
    expect(achados).toHaveLength(1);
  });
});

describe('ajuda de custo na importação', () => {
  const doShow = async (codigo: string) => (await c.db.select().from(evento).where(eq(evento.systemOneId, codigo)))[0]!;
  const valores = async (id: string) =>
    (await lancamentosAtivos(id)).map((l) => [l.origemEvento, l.valorCentavos] as [string, number]).sort();

  it('reconhece o cabeçalho "Ajuda de custo" e as variações sem acento ou com outra caixa', () => {
    for (const cab of ['Ajuda de custo', 'AJUDA DE CUSTO', 'ajuda custo', 'Ajuda de Custo (R$)']) {
      const mapa = sugerirColunas(['Data', 'Evento', 'Cidade', 'Status', 'Cachê', cab]);
      expect(mapa.ajuda).toBe(5);
      expect(mapa.cache).toBe(4);
    }
    const comTotal = sugerirColunas(['Data', 'Evento', 'Cidade', 'Status', 'Valor total', 'Cachê']);
    expect(comTotal.total).toBe(4);
    expect(comTotal.cache).toBe(5);
  });

  it('só "Cachê": é o valor total, sem ajuda', async () => {
    const t = [
      ['Código', 'Data', 'Evento', 'Cidade', 'Status', 'Cachê'],
      ['S1-AJ0', '06/03/2027', 'Show só cachê', 'Cascavel', 'Confirmado', '9.000,00'],
    ];
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'so-cache.csv', tabela: t, mapa: mapaDe(t) });
    const e = await doShow('S1-AJ0');
    expect(e).toMatchObject({ cacheCentavos: 900000, ajudaCustoCentavos: 0 });
    expect(await valores(e.id)).toEqual([
      ['cache', 900000],
      ['comissao', 180000],
    ]);
  });

  it('"Cachê" + "Ajuda de custo" sem total: o cachê é o valor total e a ajuda fica dentro dele', async () => {
    const t = [
      ['Código', 'Data', 'Evento', 'Cidade', 'Status', 'Cachê', 'Ajuda de custo'],
      ['S1-AJ1', '13/03/2027', 'Show com ajuda importado', 'Cascavel', 'Confirmado', '9.000,00', '1.800,00'],
    ];
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'ajuda.csv', tabela: t, mapa: mapaDe(t) });
    const e = await doShow('S1-AJ1');
    expect(e).toMatchObject({ cacheCentavos: 900000, ajudaCustoCentavos: 180000 });
    expect(await valores(e.id)).toEqual([
      ['ajuda', 180000],
      ['cache', 720000],
      ['comissao', 144000],
    ]);
  });

  it('"Valor total" + "Cachê": o cachê é o artístico e a ajuda é a diferença', async () => {
    const t = [
      ['Código', 'Data', 'Evento', 'Cidade', 'Status', 'Valor total', 'Cachê'],
      ['S1-AJ2', '20/03/2027', 'Show total e cachê', 'Cascavel', 'Confirmado', '9.000,00', '7.200,00'],
      ['S1-AJ3', '27/03/2027', 'Cachê maior que o total', 'Cascavel', 'Confirmado', '7.000,00', '7.200,00'],
    ];
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas[0]!.show).toMatchObject({ cacheCentavos: 900000, ajudaCustoCentavos: 180000 });
    expect(p.linhas[1]!.situacao).toBe('erro');
    expect(p.linhas[1]!.motivo).toMatch(/total/i);
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'total.csv', tabela: t, mapa: mapaDe(t) });
    const e = await doShow('S1-AJ2');
    expect(e).toMatchObject({ cacheCentavos: 900000, ajudaCustoCentavos: 180000 });
    expect(await valores(e.id)).toContainEqual(['comissao', 144000]);
  });

  it('"Valor total" + "Cachê" + "Ajuda de custo": vale o total; ajuda que não bate é erro na prévia', async () => {
    const t = [
      ['Código', 'Data', 'Evento', 'Cidade', 'Status', 'Valor total', 'Cachê', 'Ajuda de custo'],
      ['S1-AJ4', '03/04/2027', 'Três colunas certas', 'Cascavel', 'Confirmado', '9.000,00', '7.200,00', '1.800,00'],
      ['S1-AJ5', '10/04/2027', 'Três colunas erradas', 'Cascavel', 'Confirmado', '9.000,00', '7.200,00', '1.000,00'],
    ];
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas[0]!.situacao).toBe('novo');
    expect(p.linhas[0]!.show).toMatchObject({ cacheCentavos: 900000, ajudaCustoCentavos: 180000 });
    expect(p.linhas[1]!.situacao).toBe('erro');
    expect(p.linhas[1]!.motivo).toBe('A ajuda de custo não bate com o valor total menos o cachê.');
  });

  it('mudança só na ajuda aparece na prévia e não muda o valor total', async () => {
    const t = [
      ['Código', 'Data', 'Evento', 'Cidade', 'Status', 'Cachê', 'Ajuda de custo'],
      ['S1-AJ1', '13/03/2027', 'Show com ajuda importado', 'Cascavel', 'Confirmado', '9.000,00', '1.000,00'],
    ];
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas[0]!.situacao).toBe('atualiza');
    expect(p.linhas[0]!.mudancas!.map((m) => m.campo)).toEqual(['Ajuda de custo']);
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'ajuda2.csv', tabela: t, mapa: mapaDe(t) });
    expect(await doShow('S1-AJ1')).toMatchObject({ cacheCentavos: 900000, ajudaCustoCentavos: 100000 });
  });

  it('célula de ajuda em branco não mexe na ajuda do show', async () => {
    const t = [
      ['Código', 'Data', 'Evento', 'Cidade', 'Status', 'Cachê', 'Ajuda de custo'],
      ['S1-AJ1', '13/03/2027', 'Show com ajuda importado', 'Cascavel', 'Confirmado', '9.000,00', ''],
    ];
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas[0]!.situacao).toBe('igual');
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'ajuda-vazia.csv', tabela: t, mapa: mapaDe(t) });
    const e = await doShow('S1-AJ1');
    expect(e).toMatchObject({ cacheCentavos: 900000, ajudaCustoCentavos: 100000 });
    expect(await valores(e.id)).toContainEqual(['ajuda', 100000]);
    // Show novo com a célula em branco entra sem ajuda.
    const t2 = [t[0]!, ['S1-AJ6', '17/04/2027', 'Novo sem ajuda', 'Cascavel', 'Confirmado', '9.000,00', '']];
    await importarSystemOne(c.db, c.dono, { nomeArquivo: 'novo-vazio.csv', tabela: t2, mapa: mapaDe(t2) });
    expect(await doShow('S1-AJ6')).toMatchObject({ cacheCentavos: 900000, ajudaCustoCentavos: 0 });
  });

  it('valor total novo menor que a ajuda atual vira erro na prévia, sem derrubar a importação', async () => {
    const t = [
      ['Código', 'Data', 'Evento', 'Cidade', 'Status', 'Cachê', 'Ajuda de custo'],
      ['S1-AJ1', '13/03/2027', 'Show com ajuda importado', 'Cascavel', 'Confirmado', '800,00', ''],
    ];
    const p = await previaSystemOne(c.db, c.dono, t, mapaDe(t));
    expect(p.linhas[0]!.situacao).toBe('erro');
    expect(p.linhas[0]!.motivo).toMatch(/ajuda de custo/i);
  });
});
