import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { AcessoNegado, carregarAcesso, criarUsuario } from '@djboss/core';
import { cupom } from '@djboss/db/schema';
import {
  descartarCupom,
  ErroLeitorCupom,
  listarParaConfirmar,
  registrarCupom,
  salvarConfiguracao,
  sugestaoDoCupom,
  usoDoMes,
  type LeituraCupom,
  type LeitorCupom,
} from './index';
import { montarCenario } from './teste-apoio';

let c: Awaited<ReturnType<typeof montarCenario>>;
beforeAll(async () => {
  c = await montarCenario();
});
afterAll(async () => {
  await c.fechar();
});

const HOJE = '2026-12-10';
const foto = { bytes: new Uint8Array([1, 2, 3]), tipoMime: 'image/jpeg' };
let n = 0;
const envio = (extra: Record<string, unknown> = {}) => {
  n++;
  return { caminho: `cupons/${n}.jpg`, hashOriginal: `hash-${n}`, chaveOffline: `off-${n}`, foto, hoje: HOJE, ...extra };
};
const leitura = (extra: Partial<LeituraCupom> = {}): LeituraCupom => ({
  valorTotalCentavos: 5000,
  data: '2026-12-09',
  estabelecimento: 'Posto Exemplo',
  formaPagamento: 'pix',
  finalCartao: null,
  itens: [],
  ...extra,
});
const leitorFalso = (l: LeituraCupom = leitura()) => vi.fn<LeitorCupom>(async () => ({ leitura: l, tokens: 900 }));
const situacao = async (id: string) => (await c.db.select().from(cupom).where(eq(cupom.id, id)))[0]!;

describe('cupons', () => {
  it('configuração: modelo, limite e categorias financeiras têm padrão', async () => {
    const { lerConfiguracao } = await import('./index');
    expect(await lerConfiguracao(c.db, 'cupom_modelo')).toBe('claude-haiku-5-5');
    expect(await lerConfiguracao(c.db, 'cupom_limite_mensal')).toBe(300);
    expect(await lerConfiguracao(c.db, 'dre_categorias_financeiras')).toEqual([{ nome: 'Juros' }, { nome: 'Tarifas bancárias' }, { nome: 'IOF' }]);
  });

  it('lê o cupom e deixa para confirmar', async () => {
    const leitor = leitorFalso();
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
    expect(r).toMatchObject({ repetido: false, lido: true, aviso: null });
    const l = await situacao(r.cupomId);
    expect(l.situacao).toBe('para_confirmar');
    expect(l.tokensUsados).toBeGreaterThan(0);
    expect(l.modelo).toBe('claude-haiku-5-5');
    expect(l.lidoEm).not.toBeNull();
  });

  it('foto repetida não é lida de novo', async () => {
    const leitor = leitorFalso();
    const d = envio();
    const a = await registrarCupom(c.db, c.dono, { ...d, leitor });
    const b = await registrarCupom(c.db, c.dono, { ...d, caminho: 'cupons/outro.jpg', chaveOffline: 'off-outra', leitor });
    expect(leitor).toHaveBeenCalledTimes(1);
    expect(b).toMatchObject({ repetido: true, cupomId: a.cupomId });
    // Mesma chave offline com outro hash também é repetida.
    const d2 = envio();
    const e = await registrarCupom(c.db, c.dono, { ...d2, leitor });
    const f = await registrarCupom(c.db, c.dono, { ...envio(), chaveOffline: d2.chaveOffline, leitor });
    expect(f).toMatchObject({ repetido: true, cupomId: e.cupomId });
    expect(leitor).toHaveBeenCalledTimes(2);
  });

  it('produção envia, mas não vê a lista', async () => {
    const id = await criarUsuario(c.db, c.dono, { nome: 'Prod Exemplo', email: 'prod@exemplo.test', papel: 'producao' });
    const prod = await carregarAcesso(c.db, id);
    const r = await registrarCupom(c.db, prod, { ...envio(), leitor: leitorFalso() });
    expect(r.repetido).toBe(false);
    await expect(listarParaConfirmar(c.db, prod)).rejects.toThrow(AcessoNegado);
    await expect(registrarCupom(c.db, c.leitor, { ...envio(), leitor: leitorFalso() })).rejects.toThrow(AcessoNegado);
    await expect(registrarCupom(c.db, c.vendedor, { ...envio(), leitor: leitorFalso() })).rejects.toThrow(AcessoNegado);
  });

  it('sem leitor grava sem leitura e avisa', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: null });
    expect(r).toMatchObject({ lido: false, aviso: 'Leitura automática desligada: preencha à mão.' });
    expect((await situacao(r.cupomId)).lidoEm).toBeNull();
  });

  it('valor ilegível', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ valorTotalCentavos: null })) });
    expect((await situacao(r.cupomId)).erroLeitura).toBe('Não consegui ler o valor. Preencha à mão.');
    expect((await situacao(r.cupomId)).situacao).toBe('para_confirmar');
  });

  it('falha do leitor não troca de modelo', async () => {
    const leitor = vi.fn<LeitorCupom>(async () => {
      throw new Error('fora do ar');
    });
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
    expect(leitor).toHaveBeenCalledTimes(1);
    expect(leitor.mock.calls[0]![1]).toBe('claude-haiku-5-5');
    expect((await situacao(r.cupomId)).erroLeitura).toBe('Não foi possível ler a foto: preencha à mão.');
  });

  it('resposta fora do esquema (ErroLeitorCupom) conta como leitura cobrada', async () => {
    const leitor = vi.fn<LeitorCupom>(async () => {
      throw new ErroLeitorCupom('fora do esquema', 777);
    });
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
    const s = await situacao(r.cupomId);
    expect(r.lido).toBe(true);
    expect(s.erroLeitura).toBe('Não foi possível ler a foto: preencha à mão.');
    const [linha] = await c.db.select().from(cupom).where(eq(cupom.id, r.cupomId));
    expect(linha!.tokensUsados).toBe(777);
    expect(linha!.lidoEm).not.toBeNull();
    expect(linha!.modelo).toBe('claude-haiku-5-5');
  });

  it('saída inválida da IA vira erro de leitura', async () => {
    const leitor = leitorFalso(leitura({ finalCartao: '12' }));
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
    expect((await situacao(r.cupomId)).erroLeitura).toBe('Não foi possível ler a foto: preencha à mão.');
  });

  it('limite do mês', async () => {
    const antes = (await usoDoMes(c.db, c.dono, HOJE)).leituras;
    await salvarConfiguracao(c.db, c.dono, 'cupom_limite_mensal', antes + 1);
    try {
      const leitor = leitorFalso();
      await registrarCupom(c.db, c.dono, { ...envio(), leitor });
      const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor });
      expect(leitor).toHaveBeenCalledTimes(1);
      expect(r).toMatchObject({ lido: false, aviso: 'Limite de leituras do mês atingido: preencha à mão.' });
      const uso = await usoDoMes(c.db, c.dono, HOJE);
      expect(uso).toMatchObject({ leituras: antes + 1, limite: antes + 1 });
      expect(uso.tokens).toBeGreaterThan(0);
    } finally {
      await salvarConfiguracao(c.db, c.dono, 'cupom_limite_mensal', 300);
    }
  });

  it('saída inválida da IA conta no limite; erro sem resposta não conta', async () => {
    const antes = await usoDoMes(c.db, c.dono, HOJE);
    await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ finalCartao: '12' })) });
    const meio = await usoDoMes(c.db, c.dono, HOJE);
    expect(meio.leituras).toBe(antes.leituras + 1);
    expect(meio.tokens).toBe(antes.tokens + 900);
    const falha = vi.fn<LeitorCupom>(async () => {
      throw new Error('fora do ar');
    });
    await registrarCupom(c.db, c.dono, { ...envio(), leitor: falha });
    expect((await usoDoMes(c.db, c.dono, HOJE)).leituras).toBe(meio.leituras);
  });

  it('sugestão separa itens por categoria e acha o cartão', async () => {
    const l = leitura({
      valorTotalCentavos: 21500,
      formaPagamento: 'cartao_credito',
      finalCartao: '1111',
      itens: [
        { descricao: 'GASOLINA COMUM', valorCentavos: 20000 },
        { descricao: 'SALGADO', valorCentavos: 1500 },
      ],
    });
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(l) });
    const s = await sugestaoDoCupom(c.db, c.dono, r.cupomId);
    expect(s.cartaoId).toBe(c.cartaoPj);
    expect(s.caixaId).toBe(c.caixas.pj);
    expect(s.contaId).toBeNull();
    expect(s.grupos).toHaveLength(2);
    const [g1, g2] = s.grupos;
    expect(g1!.categoriaId).toBe(c.cat('Logística'));
    expect(g1!.valorCentavos).toBe(20000);
    expect(g2!.categoriaId).not.toBe(g1!.categoriaId);
    expect(s.grupos.reduce((t, g) => t + g.valorCentavos, 0)).toBe(21500);
  });

  it('pix vira a conta do caixa PJ; sem itens é um grupo só; soma que não fecha vira Outros itens', async () => {
    const pix = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    const s = await sugestaoDoCupom(c.db, c.dono, pix.cupomId);
    expect(s.contaId).toBe(c.contaPj);
    expect(s.grupos).toEqual([{ categoriaId: null, descricao: 'Posto Exemplo', valorCentavos: 5000 }]);

    const parcial = await registrarCupom(c.db, c.dono, {
      ...envio(),
      leitor: leitorFalso(leitura({ valorTotalCentavos: 10000, itens: [{ descricao: 'GASOLINA COMUM', valorCentavos: 7000 }] })),
    });
    const sp = await sugestaoDoCupom(c.db, c.dono, parcial.cupomId);
    expect(sp.grupos).toHaveLength(2);
    expect(sp.grupos[1]).toEqual({ categoriaId: null, descricao: 'Outros itens', valorCentavos: 3000 });
  });

  it('cupom sem leitura: sugestão vazia, sem grupos', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: null });
    const s = await sugestaoDoCupom(c.db, c.dono, r.cupomId);
    expect(s).toMatchObject({ valorTotalCentavos: null, data: null, grupos: [], cartaoId: null, eventoSugeridoId: null });
  });

  it('listarParaConfirmar traz só os para confirmar, com o nome de quem enviou', async () => {
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso() });
    const lista = await listarParaConfirmar(c.db, c.financeiro);
    const achado = lista.find((x) => x.cupomId === r.cupomId)!;
    expect(achado.enviadoPorNome).toBe('Dono Exemplo');
    await descartarCupom(c.db, c.financeiro, r.cupomId);
    expect((await listarParaConfirmar(c.db, c.financeiro)).some((x) => x.cupomId === r.cupomId)).toBe(false);
  });

  it('descartar libera o hash', async () => {
    const leitor = leitorFalso();
    const d = envio();
    const a = await registrarCupom(c.db, c.dono, { ...d, leitor });
    const { caminho } = await descartarCupom(c.db, c.dono, a.cupomId);
    expect(caminho).toBe(d.caminho);
    expect((await situacao(a.cupomId)).situacao).toBe('descartado');
    const b = await registrarCupom(c.db, c.dono, { ...d, caminho: 'cupons/novo.jpg', leitor });
    expect(b.repetido).toBe(false);
    expect(b.cupomId).not.toBe(a.cupomId);
    expect(leitor).toHaveBeenCalledTimes(2);
    await expect(descartarCupom(c.db, c.dono, a.cupomId)).rejects.toThrow();
  });

  it('sugere o show do dia (a até 2 dias) só quando há exatamente um', async () => {
    const { evento } = await import('@djboss/db/schema');
    await c.db
      .insert(evento)
      .values({ nome: 'Show Exemplo', data: '2027-03-11', cidade: 'Cidade Exemplo', status: 'cinza', motivoCancelamento: 'x', criadoPor: c.dono.usuarioId })
      .returning();
    const [e2] = await c.db
      .insert(evento)
      .values({ nome: 'Show Exemplo 2', data: '2027-03-12', cidade: 'Cidade Exemplo', status: 'amarelo', prazoReserva: '2027-03-01', criadoPor: c.dono.usuarioId })
      .returning();
    const r = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ data: '2027-03-10' })) });
    // O cancelado (cinza) não conta: só o de 12/03 está a até 2 dias.
    expect((await sugestaoDoCupom(c.db, c.dono, r.cupomId)).eventoSugeridoId).toBe(e2!.id);
    const r2 = await registrarCupom(c.db, c.dono, { ...envio(), leitor: leitorFalso(leitura({ data: '2027-03-20' })) });
    expect((await sugestaoDoCupom(c.db, c.dono, r2.cupomId)).eventoSugeridoId).toBeNull();
  });
});
