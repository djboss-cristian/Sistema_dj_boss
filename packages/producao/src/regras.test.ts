import { describe, expect, it } from 'vitest';
import {
  CAMPOS,
  contarPendentes,
  expiracaoDoLink,
  formatarTelefone,
  linkWaze,
  linkWhatsApp,
  minutaHotel,
  normalizarTelefone,
} from './regras';

describe('telefone', () => {
  it('normaliza para 55 + DDD + número, com ou sem máscara', () => {
    expect(normalizarTelefone('(11) 98765-4321')).toBe('5511987654321');
    expect(normalizarTelefone('11 3456-7890')).toBe('551134567890');
    expect(normalizarTelefone('+55 21 99876-5432')).toBe('5521998765432');
    expect(normalizarTelefone('021 99876-5432')).toBe('5521998765432');
    expect(normalizarTelefone('')).toBeNull();
  });
  it('recusa número sem DDD ou com tamanho errado', () => {
    expect(() => normalizarTelefone('98765-4321')).toThrow(/DDD/);
    expect(() => normalizarTelefone('123')).toThrow(/DDD/);
    expect(() => normalizarTelefone('(10) 98765-4321')).toThrow(/DDD/);
  });
  it('mostra com máscara', () => {
    expect(formatarTelefone('5511987654321')).toBe('(11) 98765-4321');
    expect(formatarTelefone('551134567890')).toBe('(11) 3456-7890');
  });
});

describe('botões', () => {
  it('WhatsApp abre a conversa com o telefone normalizado', () => {
    expect(linkWhatsApp('5511987654321')).toBe('https://wa.me/5511987654321');
  });
  it('Waze navega até o endereço codificado', () => {
    expect(linkWaze('Rua Exemplo, 100 - Centro, Cidade Exemplo/SP')).toBe(
      'https://waze.com/ul?q=Rua%20Exemplo%2C%20100%20-%20Centro%2C%20Cidade%20Exemplo%2FSP&navigate=yes',
    );
  });
});

describe('pendências', () => {
  it('conta campos e contatos pendentes; "não se aplica" e removidos não contam', () => {
    expect(
      contarPendentes({
        campos: [{ status: 'pendente' }, { status: 'confirmado' }, { status: 'nao_se_aplica' }, { status: 'pendente' }],
        contatos: [
          { status: 'pendente', removido: false },
          { status: 'pendente', removido: true },
          { status: 'confirmado', removido: false },
        ],
      }),
    ).toBe(3);
  });
});

describe('link do grupo', () => {
  it('vale até o fim do sétimo dia depois do show (horário de São Paulo)', () => {
    // Show em 05/12/2026: vale até 12/12/2026 23:59:59 em São Paulo = 13/12/2026 03:00 UTC.
    expect(expiracaoDoLink('2026-12-05').toISOString()).toBe('2026-12-13T03:00:00.000Z');
  });
});

describe('campos da ficha', () => {
  it('seguem as seções da producao.md', () => {
    expect(CAMPOS.apresentacao.map((c) => c.chave)).toEqual(['horario_set', 'local', 'endereco', 'lineup', 'passagem_som']);
    expect(CAMPOS.transporte.map((c) => c.chave)).toEqual(['tipo', 'motorista', 'motorista_telefone', 'veiculo', 'cor', 'placa', 'confirmacao']);
    expect(CAMPOS.hospedagem.map((c) => c.chave)).toContain('quartos');
    expect(CAMPOS.contatos).toEqual([]);
  });
});

describe('minuta de hotel', () => {
  const base = {
    nomeDocumentos: 'Artista Exemplo',
    nomeExibicao: 'DJ Boss',
    show: { nome: 'Rodeio Exemplo', data: '2026-12-05', cidade: 'Cidade Exemplo' },
    hotel: 'Hotel Exemplo',
    entrada: '2026-12-05',
    saida: '2026-12-06',
    chegada: '15:00',
    quartos: '2 duplos e 1 single',
    alimentacao: 'Café da manhã',
    hospedes: [
      { nome: 'Roadie Exemplo', funcao: 'Roadie' },
      { nome: 'Filmmaker Exemplo', funcao: 'Filmmaker' },
    ],
  };

  it('é um pedido de reserva com datas, quartos e equipe', () => {
    const t = minutaHotel(base);
    expect(t).toContain('Pedido de reserva: Hotel Exemplo');
    expect(t).toContain('Entrada (check-in): 05/12/2026, chegada prevista às 15:00');
    expect(t).toContain('Saída (check-out): 06/12/2026');
    expect(t).toContain('Quartos: 2 duplos e 1 single');
    expect(t).toContain('Hóspedes (3):');
    expect(t).toContain('- Artista Exemplo (artista)');
    expect(t).toContain('- Roadie Exemplo (Roadie)');
    expect(t).toContain('DJ Boss');
  });

  it('o que falta aparece como "a confirmar" e não traz valores', () => {
    const t = minutaHotel({ ...base, hotel: null, saida: null, quartos: null, chegada: null, alimentacao: null });
    expect(t).toContain('Pedido de reserva: hotel a confirmar');
    expect(t).toContain('Entrada (check-in): 05/12/2026\n');
    expect(t).toContain('Saída (check-out): a confirmar');
    expect(t).toContain('Quartos: a confirmar');
    expect(t).not.toContain('Alimentação');
    expect(t).not.toMatch(/R\$/);
  });
});
