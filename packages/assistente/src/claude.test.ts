import { describe, expect, it } from 'vitest';
import { criarTradutorClaude, mensagemParaIA, MODELO_ASSISTENTE_PADRAO } from './claude';

describe('tradutor com Claude (sem chamar a IA)', () => {
  it('sem ANTHROPIC_API_KEY o assistente fica desligado', () => {
    expect(criarTradutorClaude({ env: {} })).toBeNull();
    expect(criarTradutorClaude({ env: { ANTHROPIC_API_KEY: '  ' } })).toBeNull();
  });

  it('com chave, monta o tradutor sem fazer chamada', () => {
    expect(typeof criarTradutorClaude({ env: { ANTHROPIC_API_KEY: 'chave-de-teste' } })).toBe('function');
  });

  it('o padrão é o Opus 5.5', () => {
    expect(MODELO_ASSISTENTE_PADRAO).toBe('claude-opus-5-5');
  });

  it('a mensagem leva só a pergunta, a data e os nomes das opções', () => {
    const m = mensagemParaIA({
      pergunta: 'casas do Paraná sem show há 6 meses',
      hoje: '2026-12-03',
      assuntos: ['clientes'],
      etiquetas: ['Litoral PR'],
      estagios: ['Lead'],
      categorias: [],
    });
    expect(m).toBe(
      [
        'Hoje: 2026-12-03',
        'Assuntos permitidos: clientes',
        'Etiquetas: Litoral PR',
        'Estágios: Lead',
        'Categorias: (nenhuma)',
        '',
        'Pergunta: casas do Paraná sem show há 6 meses',
      ].join('\n'),
    );
  });
});
