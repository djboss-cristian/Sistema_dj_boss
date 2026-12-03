import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { esquemaSaidaIA, type PedidoTraducao, type Tradutor } from './fluxo';

export interface TraducaoAssistente {
  modulo: 'crm' | 'eventos' | 'financeiro';
  filtros: Record<string, unknown>;
  filtrosEntendidos: string;
  oQueFicouDeFora?: string;
  tokensUsados: number;
}

const sistemaPrompt = `Você é um assistente de tradução de linguagem natural para filtros estruturados no sistema DJ Boss.
Sua única tarefa é ler a pergunta do usuário, a data de hoje e as opções válidas (etiquetas, estágios, categorias, dias da semana, caixas) e retornar um JSON estrito com o mapeamento para os filtros do módulo correspondente (crm, eventos ou financeiro).
Regras:
1. Nunca invente valores que não estão nas opções ou regras.
2. Se a pergunta pedir algo fora do escopo ou que a pessoa não pode ver, indique em oQueFicouDeFora.
3. Retorne estritamente um JSON no seguinte formato:
{
  "modulo": "crm" | "eventos" | "financeiro",
  "filtros": { ... },
  "filtrosEntendidos": "Descrição amigável em português dos critérios aplicados",
  "oQueFicouDeFora": "O que não pôde ser atendido ou ficou de fora, se houver"
}
`;

export const MODELO_ASSISTENTE_PADRAO = 'claude-opus-5-5';

/**
 * Resolve o modelo da IA para o assistente.
 * Prioridade:
 * 1. ANTHROPIC_MODEL (variável de ambiente, para CI/produção sem BD)
 * 2. Configuração do banco (assistente_modelo) - lido em tempo de execução
 * 3. Padrão hardcoded
 */
export function resolverModeloAssistente(env = process.env): string {
  const m = env.ANTHROPIC_MODEL?.trim();
  if (m) return m;
  return MODELO_ASSISTENTE_PADRAO;
}

/** Versão assíncrona que lê a configuração do banco se disponível. */
export async function resolverModeloAssistenteAsync(db?: { lerConfiguracao: (chave: string) => Promise<unknown> }): Promise<string> {
  const envModel = process.env.ANTHROPIC_MODEL?.trim();
  if (envModel) return envModel;
  if (db) {
    try {
      const cfg = await db.lerConfiguracao('assistente_modelo');
      if (typeof cfg === 'string' && cfg.trim()) return cfg.trim();
    } catch {
      // ignora, usa padrão
    }
  }
  return MODELO_ASSISTENTE_PADRAO;
}

/** @deprecated Use criarTradutorClaude (saída estruturada, validada pelo fluxo interpretar/executar). */
export async function traduzirComClaude(
  apiKey: string,
  pergunta: string,
  hoje: string,
  contexto: {
    etiquetas: string[];
    estagios: string[];
    categorias: string[];
    caixas: string[];
  },
  modelo?: string,
): Promise<TraducaoAssistente> {
  const modeloResolvido = modelo || resolverModeloAssistente();
  const anthropic = new Anthropic({ apiKey });

  const promptUsuario = `Data de hoje: ${hoje}
Opções válidas no sistema:
- Etiquetas CRM: ${contexto.etiquetas.join(', ')}
- Estágios CRM: ${contexto.estagios.join(', ')}
- Categorias Financeiro: ${contexto.categorias.join(', ')}
- Caixas Financeiro: ${contexto.caixas.join(', ')}
- Dias da semana: seg, ter, qua, qui, sex, sab, dom

Pergunta do usuário: "${pergunta}"`;

  const resposta = await anthropic.messages.create({
    model: modeloResolvido,
    max_tokens: 1024,
    system: sistemaPrompt,
    messages: [{ role: 'user', content: promptUsuario }],
  });

  const textoBloco = resposta.content.find((b) => b.type === 'text');
  if (!textoBloco || !('text' in textoBloco)) {
    throw new Error('A IA não retornou resposta.');
  }

  let jsonStr = textoBloco.text.trim();
  if (jsonStr.startsWith('```json')) {
    jsonStr = jsonStr.slice(7);
  }
  if (jsonStr.endsWith('```')) {
    jsonStr = jsonStr.slice(0, -3);
  }
  jsonStr = jsonStr.trim();

  const dados = JSON.parse(jsonStr);
  const tokensUsados = (resposta.usage?.input_tokens ?? 0) + (resposta.usage?.output_tokens ?? 0);

  return {
    modulo: dados.modulo,
    filtros: dados.filtros ?? {},
    filtrosEntendidos: dados.filtrosEntendidos ?? 'Filtros aplicados',
    oQueFicouDeFora: dados.oQueFicouDeFora,
    tokensUsados,
  };
}

// ---------------------------------------------------------------------------
// Tradutor com saída estruturada (fluxo da Fase 8)
// ---------------------------------------------------------------------------

const INSTRUCOES = `Você traduz perguntas em português sobre o sistema de uma empresa de DJ em filtros de busca.
Você não vê dados: só a pergunta, a data de hoje e as opções válidas. Não responda à pergunta, só preencha os filtros.

Assuntos:
- clientes: casas de show e contratantes do CRM. uf = sigla do estado (PR, SC...). dia = dia em que a casa abre (seg, ter, qua, qui, sex, sab, dom). semShowMeses = meses sem show (1 a 120). etiqueta e estagio: use exatamente um nome da lista dada. incompletos = só cadastros incompletos. nome = parte do nome da casa.
- agenda: shows e eventos. de/ate em AAAA-MM-DD. status: verde = confirmado, amarelo = reserva, cinza = cancelado.
- lancamentos: contas do financeiro. de/ate = meses de competência AAAA-MM. escopo pj = empresa, pf = pessoal. tipo receita = entrada, despesa = saída. categoria: exatamente um nome da lista. status: previsto, pago, atrasado, pendente_valor ou cancelado.

Regras:
- Só use um assunto da lista "assuntos permitidos". Se a pergunta for sobre outro, assunto = sem_acesso.
- Se não der para entender, assunto = nao_entendi.
- Preencha só o objeto do assunto escolhido; os outros ficam null. Campo não citado = null.
- Datas relativas ("próximo mês", "há 6 meses") contam a partir da data de hoje.
- Qualquer parte da pergunta que você não conseguiu transformar em filtro vai em naoEntendido, em frases curtas.`;

/** Monta a mensagem enviada à IA. Exportada para teste: só contém o pedido, nada mais. */
export function mensagemParaIA(p: PedidoTraducao): string {
  const lista = (xs: string[]) => (xs.length ? xs.join('; ') : '(nenhuma)');
  return [
    `Hoje: ${p.hoje}`,
    `Assuntos permitidos: ${p.assuntos.join(', ') || '(nenhum)'}`,
    `Etiquetas: ${lista(p.etiquetas)}`,
    `Estágios: ${lista(p.estagios)}`,
    `Categorias: ${lista(p.categorias)}`,
    '',
    `Pergunta: ${p.pergunta}`,
  ].join('\n');
}

/**
 * Tradutor real. A chave vem só de ANTHROPIC_API_KEY (variável de ambiente, fora do código).
 * Sem chave, devolve null: a tela mostra "assistente desligado".
 */
export function criarTradutorClaude(opcoes: { modelo?: string; env?: Record<string, string | undefined> } = {}): Tradutor | null {
  const env = opcoes.env ?? process.env;
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  const modelo = opcoes.modelo || resolverModeloAssistente(env as NodeJS.ProcessEnv);
  const cliente = new Anthropic({ apiKey, maxRetries: 2, timeout: 30_000 });

  return async (pedido) => {
    const resposta = await cliente.messages.parse({
      model: modelo,
      max_tokens: 2048,
      system: INSTRUCOES,
      messages: [{ role: 'user', content: mensagemParaIA(pedido) }],
      output_config: {
        format: zodOutputFormat(esquemaSaidaIA),
        ...(modelo.startsWith('claude-opus') ? { effort: 'low' as const } : {}),
      },
    });
    const tokensEntrada = resposta.usage?.input_tokens ?? 0;
    const tokensSaida = resposta.usage?.output_tokens ?? 0;
    if (resposta.stop_reason === 'refusal' || !resposta.parsed_output) {
      return { saida: { assunto: 'nao_entendi', clientes: null, agenda: null, lancamentos: null, naoEntendido: [] }, tokensEntrada, tokensSaida };
    }
    return { saida: resposta.parsed_output, tokensEntrada, tokensSaida };
  };
}
