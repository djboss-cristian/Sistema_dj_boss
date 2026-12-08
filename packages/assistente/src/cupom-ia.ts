import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { ErroLeitorCupom, esquemaLeituraCupom, type LeitorCupom } from '@djboss/financeiro';

const INSTRUCOES = `Você lê a foto de um cupom ou comprovante de compra e devolve os dados em JSON.
Regras:
- Todos os valores em centavos, como números inteiros (R$ 45,90 vira 4590).
- A data no formato AAAA-MM-DD.
- formaPagamento: exatamente uma destas opções: cartao_credito, cartao_debito, pix ou dinheiro.
- finalCartao: os 4 últimos dígitos do cartão, só se aparecerem na foto.
- itens: cada item comprado, com descrição e valor em centavos.
- Não invente nada: o que não estiver legível, ou se a foto não for um cupom, vem como null (e itens como lista vazia).`;

/** Parte do cliente da Anthropic que o leitor usa; permite trocar por um falso nos testes. */
export type ClienteCupom = Pick<Anthropic, 'messages'>;

/**
 * Leitor com o cliente dado. Usa `create` (e não `parse`) para ter os tokens mesmo quando a saída não
 * confere com o esquema: nesse caso a chamada foi cobrada e o erro leva os tokens.
 * Não registra a imagem nem o texto lido.
 */
export function criarLeitorCupomCom(cliente: ClienteCupom): LeitorCupom {
  return async (foto, modelo) => {
    const resposta = await cliente.messages.create({
      model: modelo,
      max_tokens: 1024,
      system: INSTRUCOES,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: foto.tipoMime as 'image/jpeg', data: Buffer.from(foto.bytes).toString('base64') },
            },
            { type: 'text', text: 'Leia este cupom.' },
          ],
        },
      ],
      output_config: { format: zodOutputFormat(esquemaLeituraCupom) },
    });
    const tokens = (resposta.usage?.input_tokens ?? 0) + (resposta.usage?.output_tokens ?? 0);
    const bloco = resposta.content.find((b) => b.type === 'text');
    let bruto: unknown;
    try {
      bruto = JSON.parse(bloco && 'text' in bloco ? bloco.text : '');
    } catch {
      throw new ErroLeitorCupom('A resposta da IA não é um JSON.', tokens);
    }
    const v = esquemaLeituraCupom.safeParse(bruto);
    if (!v.success) throw new ErroLeitorCupom('A resposta da IA não confere com o esquema do cupom.', tokens);
    return { leitura: v.data, tokens };
  };
}

/** Leitor real. A chave vem só de ANTHROPIC_API_KEY (ambiente). Sem chave, devolve null: a leitura fica desligada. */
export function criarLeitorCupom(opcoes: { env?: Record<string, string | undefined> } = {}): LeitorCupom | null {
  const apiKey = (opcoes.env ?? process.env).ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  return criarLeitorCupomCom(new Anthropic({ apiKey, maxRetries: 2, timeout: 30_000 }));
}
