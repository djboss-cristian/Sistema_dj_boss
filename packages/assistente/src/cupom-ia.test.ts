import { describe, expect, it, vi } from 'vitest';
import { ErroLeitorCupom } from '@djboss/financeiro';
import { criarLeitorCupom, criarLeitorCupomCom, type ClienteCupom } from './cupom-ia';

const leituraOk = {
  valorTotalCentavos: 4590,
  data: '2026-12-05',
  estabelecimento: 'Mercado Exemplo',
  formaPagamento: 'cartao_credito',
  finalCartao: '1234',
  itens: [{ descricao: 'Cabo XLR', valorCentavos: 4590 }],
};

function clienteFalso(texto: string, usage = { input_tokens: 1200, output_tokens: 80 }) {
  const create = vi.fn(async (_p: unknown) => ({ content: [{ type: 'text', text: texto }], usage, stop_reason: 'end_turn' }));
  return { create, cliente: { messages: { create } } as unknown as ClienteCupom };
}

const foto = { bytes: new Uint8Array([1, 2, 3]), tipoMime: 'image/jpeg' };

describe('leitor de cupom com Claude', () => {
  it('sem ANTHROPIC_API_KEY devolve null', () => {
    expect(criarLeitorCupom({ env: {} })).toBeNull();
    expect(criarLeitorCupom({ env: { ANTHROPIC_API_KEY: '  ' } })).toBeNull();
  });

  it('manda o modelo e a imagem em base64 e soma os tokens', async () => {
    const { create, cliente } = clienteFalso(JSON.stringify(leituraOk));
    const r = await criarLeitorCupomCom(cliente)(foto, 'claude-haiku-5-5');
    expect(r).toEqual({ leitura: leituraOk, tokens: 1280 });
    const p = create.mock.calls[0]![0] as any;
    expect(p.model).toBe('claude-haiku-5-5');
    expect(p.max_tokens).toBe(1024);
    expect(p.system).toMatch(/centavos/);
    expect(p.system).toMatch(/AAAA-MM-DD/);
    expect(p.system).toMatch(/não invente/i);
    const bloco = p.messages[0].content.find((b: any) => b.type === 'image');
    expect(bloco.source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: Buffer.from([1, 2, 3]).toString('base64') });
    expect(p.output_config.format.type).toBe('json_schema');
  });

  it('resposta fora do esquema lança ErroLeitorCupom com os tokens', async () => {
    const { cliente } = clienteFalso(JSON.stringify({ ...leituraOk, finalCartao: '12' }));
    const erro = await criarLeitorCupomCom(cliente)(foto, 'claude-haiku-5-5').catch((e) => e);
    expect(erro).toBeInstanceOf(ErroLeitorCupom);
    expect(erro.tokens).toBe(1280);
  });

  it('texto que não é JSON também lança ErroLeitorCupom', async () => {
    const { cliente } = clienteFalso('desculpe');
    await expect(criarLeitorCupomCom(cliente)(foto, 'claude-haiku-5-5')).rejects.toBeInstanceOf(ErroLeitorCupom);
  });
});
