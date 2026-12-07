import { describe, expect, it } from 'vitest';
import {
  CAMPOS,
  campoVisivel,
  contarPendentes,
  expiracaoDoLink,
  formatarTelefone,
  lerQuartos,
  lerVoos,
  linkWaze,
  linkWhatsApp,
  minutaHotel,
  nomeDoQuarto,
  normalizarTelefone,
  OBRIGATORIOS,
  progressoDaFicha,
  SECOES,
  statusAutomatico,
  validarQuartos,
  validarVoos,
  voosDaConfiguracao,
  type Quarto,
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
  it('contam só os obrigatórios (horário do set, local e hotel) ainda pendentes', () => {
    expect(OBRIGATORIOS).toEqual(['apresentacao.horario_set', 'apresentacao.local', 'hospedagem.hotel']);
    expect(
      contarPendentes([
        {
          tipo: 'apresentacao',
          status: 'pendente',
          campos: [
            { chave: 'horario_set', status: 'pendente' },
            { chave: 'local', status: 'confirmado' },
            { chave: 'lineup', status: 'pendente' },
          ],
        },
        { tipo: 'transporte', status: 'pendente', campos: [{ chave: 'motorista', status: 'pendente' }] },
        { tipo: 'hospedagem', status: 'pendente', campos: [{ chave: 'hotel', status: 'pendente' }] },
      ]),
    ).toBe(2);
  });

  it('seção "não se aplica" e campo "não se aplica" não contam', () => {
    expect(
      contarPendentes([
        { tipo: 'apresentacao', status: 'pendente', campos: [{ chave: 'horario_set', status: 'nao_se_aplica' }] },
        { tipo: 'hospedagem', status: 'nao_se_aplica', campos: [{ chave: 'hotel', status: 'pendente' }] },
      ]),
    ).toBe(0);
  });
});

describe('status automático', () => {
  const def = (chave: string, secao: 'apresentacao' | 'transporte' | 'hospedagem') => CAMPOS[secao].find((c) => c.chave === chave)!;

  it('campo comum: preenchido vira confirmado; vazio fica pendente', () => {
    expect(statusAutomatico(def('motorista', 'transporte'), 'Motorista Exemplo')).toBe('confirmado');
    expect(statusAutomatico(def('motorista', 'transporte'), null)).toBe('pendente');
    // Status informado é ignorado nos campos comuns.
    expect(statusAutomatico(def('motorista', 'transporte'), 'X', 'pendente')).toBe('confirmado');
  });

  it('obrigatório: ao ser preenchido vira confirmado; depois segue o status escolhido', () => {
    const hotel = def('hotel', 'hospedagem');
    expect(statusAutomatico(hotel, 'Hotel Exemplo', 'pendente', null)).toBe('confirmado');
    expect(statusAutomatico(hotel, 'Hotel Exemplo', 'pendente', 'Hotel Exemplo')).toBe('pendente');
    expect(statusAutomatico(hotel, null, 'nao_se_aplica', null)).toBe('nao_se_aplica');
    expect(statusAutomatico(hotel, null, undefined, null)).toBe('pendente');
  });
});

describe('transporte', () => {
  it('terrestre (padrão) ou aéreo; sem cor nem confirmação antecipada', () => {
    const tipo = CAMPOS.transporte.find((c) => c.chave === 'tipo')!;
    expect(tipo.opcoes!.map((o) => o.valor)).toEqual(['terrestre', 'aereo']);
    expect(CAMPOS.transporte.map((c) => c.chave)).toEqual(['tipo', 'voos', 'motorista', 'motorista_telefone', 'veiculo', 'placa']);
  });

  it('voos e motorista só aparecem no aéreo', () => {
    const voos = CAMPOS.transporte.find((c) => c.chave === 'voos')!;
    const placa = CAMPOS.transporte.find((c) => c.chave === 'placa')!;
    expect(campoVisivel(voos, { tipo: 'terrestre' })).toBe(false);
    expect(campoVisivel(placa, { tipo: 'aereo' })).toBe(true);
    expect(campoVisivel(CAMPOS.transporte[0]!, { tipo: 'terrestre' })).toBe(true);
  });

  it('lista de voos: descarta linhas vazias, exige link https no cartão de embarque', () => {
    const json = validarVoos([
      { nome: 'Artista', origem: 'GRU', voo: 'LA 3456, 05/12 14:10', codigo: 'ABC123', cartao: 'https://exemplo.test/cartao' },
      { nome: '', origem: '', voo: '', codigo: '', cartao: '' },
    ]);
    expect(lerVoos(json)).toEqual([{ nome: 'Artista', origem: 'GRU', voo: 'LA 3456, 05/12 14:10', codigo: 'ABC123', cartao: 'https://exemplo.test/cartao' }]);
    expect(validarVoos([{ nome: '', origem: '' }])).toBeNull();
    expect(() => validarVoos([{ nome: 'Artista', cartao: 'javascript:alert(1)' }])).toThrow(/https/);
    expect(lerVoos('não é json')).toEqual([]);
  });

  it('flight list da Configuração vira a lista do show, com voo e código em branco', () => {
    expect(voosDaConfiguracao([{ nome: 'Artista', origem: 'GRU' }])).toEqual([{ nome: 'Artista', origem: 'GRU', voo: '', codigo: '', cartao: '' }]);
  });
});

describe('hospedagem e riders', () => {
  it('room list: tipo de quarto válido; linhas vazias somem', () => {
    const json = validarQuartos([
      { tipo: 'duplo', hospedes: 'Roadie Exemplo, Filmmaker Exemplo' },
      { tipo: '', hospedes: '' },
    ]);
    expect(lerQuartos(json)).toEqual([{ tipo: 'duplo', vagas: 2, hospedes: [{ nome: 'Roadie Exemplo, Filmmaker Exemplo' }] }]);
    expect(() => validarQuartos([{ tipo: 'suite', hospedes: 'X' }])).toThrow(/opç/);
  });

  it('três riders com texto padrão vindo da Configuração', () => {
    expect(CAMPOS.tecnica.map((c) => [c.chave, c.padraoDe])).toEqual([
      ['rider_camarim', 'rider_camarim'],
      ['rider_tecnico', 'rider_tecnico'],
      ['rider_efeitos', 'rider_efeitos'],
    ]);
  });
});

describe('link do grupo', () => {
  it('vale até o fim do sétimo dia depois do show (horário de São Paulo)', () => {
    // Show em 05/12/2026: vale até 12/12/2026 23:59:59 em São Paulo = 13/12/2026 03:00 UTC.
    expect(expiracaoDoLink('2026-12-05').toISOString()).toBe('2026-12-13T03:00:00.000Z');
  });
});

describe('campos da ficha', () => {
  it('seções na ordem do PDF do grupo', () => {
    expect(SECOES.map((s) => s.titulo)).toEqual([
      'Produção',
      'Apresentação',
      'Transporte',
      'Hospedagem',
      'Área técnica e riders',
      'Emergência',
      'Observações e controle',
    ]);
    expect(CAMPOS.apresentacao.map((c) => c.chave)).toEqual(['horario_set', 'local', 'endereco', 'lineup', 'passagem_som']);
    expect(CAMPOS.hospedagem.map((c) => c.chave)).toContain('quartos_lista');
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
    quartos: [] as Quarto[],
    alimentacao: 'Café da manhã',
    hospedes: [
      { nome: 'Roadie Exemplo', funcao: 'Roadie' },
      { nome: 'Filmmaker Exemplo', funcao: 'Filmmaker' },
    ],
  };

  it('com room list: um quarto por linha, com quem fica', () => {
    const t = minutaHotel({
      ...base,
      quartos: [
        { tipo: 'single', vagas: 1, hospedes: [{ nome: 'Artista Exemplo' }] },
        { tipo: 'duplo', vagas: 2, hospedes: [{ nome: 'Roadie Exemplo' }, { nome: 'Filmmaker Exemplo' }] },
      ],
    });
    expect(t).toContain('Quartos (2):');
    expect(t).toContain('- Single: Artista Exemplo');
    expect(t).toContain('- Duplo: Roadie Exemplo, Filmmaker Exemplo');
    expect(t).not.toContain('Hóspedes');
  });

  it('sem room list: pedido de reserva com datas e a equipe escalada', () => {
    const t = minutaHotel(base);
    expect(t).toContain('Pedido de reserva: Hotel Exemplo');
    expect(t).toContain('Entrada (check-in): 05/12/2026, chegada prevista às 15:00');
    expect(t).toContain('Saída (check-out): 06/12/2026');
    expect(t).toContain('Quartos: a confirmar');
    expect(t).toContain('Hóspedes (3):');
    expect(t).toContain('- Artista Exemplo (artista)');
    expect(t).toContain('- Roadie Exemplo (Roadie)');
    expect(t).toContain('DJ Boss');
  });

  it('o que falta aparece como "a confirmar" e não traz valores', () => {
    const t = minutaHotel({ ...base, hotel: null, saida: null, quartos: [], chegada: null, alimentacao: null });
    expect(t).toContain('Pedido de reserva: hotel a confirmar');
    expect(t).toContain('Entrada (check-in): 05/12/2026\n');
    expect(t).toContain('Saída (check-out): a confirmar');
    expect(t).toContain('Quartos: a confirmar');
    expect(t).not.toContain('Alimentação');
    expect(t).not.toMatch(/R\$/);
  });
});

describe('room list com pessoas (formato novo e antigo)', () => {
  it('o formato antigo continua lendo: vagas pelo tipo e o texto vira um hóspede', () => {
    const antigo = JSON.stringify([
      { tipo: 'duplo', hospedes: 'Roadie Exemplo, Filmmaker Exemplo' },
      { tipo: 'single', hospedes: '' },
    ]);
    expect(lerQuartos(antigo)).toEqual([
      { tipo: 'duplo', vagas: 2, hospedes: [{ nome: 'Roadie Exemplo, Filmmaker Exemplo' }] },
      { tipo: 'single', vagas: 1, hospedes: [] },
    ]);
  });

  it('quarto outro com 5 vagas aceita 5 pessoas e recusa 6', () => {
    const hospedes = (n: number) => Array.from({ length: n }, (_, i) => ({ nome: `Pessoa ${i + 1}` }));
    const json = validarQuartos([{ tipo: 'outro', nomeOutro: 'Suíte família', vagas: 5, hospedes: hospedes(5) }]);
    expect(lerQuartos(json)).toEqual([{ tipo: 'outro', nomeOutro: 'Suíte família', vagas: 5, hospedes: hospedes(5) }]);
    expect(() => validarQuartos([{ tipo: 'outro', nomeOutro: 'Suíte família', vagas: 5, hospedes: hospedes(6) }])).toThrow('Esse quarto tem 5 vagas');
  });

  it('usa o singular quando o quarto tem 1 vaga e recusa vagas inválidas no outro', () => {
    expect(() => validarQuartos([{ tipo: 'single', hospedes: [{ nome: 'A' }, { nome: 'B' }] }])).toThrow('Esse quarto tem 1 vaga');
    expect(() => validarQuartos([{ tipo: 'duplo', hospedes: [{ nome: 'A' }, { nome: 'B' }, { nome: 'C' }] }])).toThrow('Esse quarto tem 2 vagas');
    expect(() => validarQuartos([{ tipo: 'outro', nomeOutro: 'Chalé', vagas: 0, hospedes: [] }])).toThrow(/vagas/i);
    expect(() => validarQuartos([{ tipo: 'outro', nomeOutro: 'Chalé', vagas: 2.5, hospedes: [] }])).toThrow(/vagas/i);
    expect(() => validarQuartos([{ tipo: 'outro', nomeOutro: '', vagas: 2, hospedes: [] }])).toThrow(/nome/i);
  });

  it('sem limite de quartos; a escrita sempre usa o formato novo; a vaga do tipo fixo vem do tipo', () => {
    const muitos = Array.from({ length: 30 }, () => ({ tipo: 'triplo', vagas: 99, hospedes: [] as unknown[] }));
    const lidos = lerQuartos(validarQuartos(muitos));
    expect(lidos).toHaveLength(30);
    expect(lidos[0]).toEqual({ tipo: 'triplo', vagas: 3, hospedes: [] });
    const gravado = JSON.parse(validarQuartos([{ tipo: 'duplo', hospedes: 'Texto antigo' }])!);
    expect(gravado).toEqual([{ tipo: 'duplo', vagas: 2, hospedes: [{ nome: 'Texto antigo' }] }]);
  });

  it('o nome do quarto outro vem do rótulo escolhido', () => {
    expect(nomeDoQuarto('outro', 'Chalé')).toBe('Chalé');
    expect(nomeDoQuarto('duplo')).toBe('Duplo');
  });
});

describe('flight list com pessoas', () => {
  const ID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
  it('guarda a pessoa do voo e lê voo antigo sem pessoaId', () => {
    const json = validarVoos([{ nome: 'Artista Exemplo', origem: 'GRU', pessoaId: ID }]);
    expect(lerVoos(json)).toEqual([{ nome: 'Artista Exemplo', origem: 'GRU', voo: '', codigo: '', cartao: '', pessoaId: ID }]);
    const antigo = JSON.stringify([{ nome: 'Artista', origem: 'GRU', voo: 'LA 1', codigo: 'ABC', cartao: '' }]);
    expect(lerVoos(antigo)).toEqual([{ nome: 'Artista', origem: 'GRU', voo: 'LA 1', codigo: 'ABC', cartao: '' }]);
    expect(() => validarVoos([{ nome: 'X', pessoaId: 'não-é-id' }])).toThrow(/pessoa/i);
  });
});

describe('progressoDaFicha', () => {
  it('3 obrigatórios e 7 itens com 8 feitos: 80% e faltam 2', () => {
    expect(progressoDaFicha({ obrigatoriosTotal: 3, obrigatoriosFeitos: 3, checklistTotal: 7, checklistFeitos: 5 })).toEqual({ pct: 80, faltam: 2 });
  });

  it('9 de 10 dá 90 e nunca arredonda para 100', () => {
    expect(progressoDaFicha({ obrigatoriosTotal: 3, obrigatoriosFeitos: 3, checklistTotal: 7, checklistFeitos: 6 })).toEqual({ pct: 90, faltam: 1 });
    expect(progressoDaFicha({ obrigatoriosTotal: 0, obrigatoriosFeitos: 0, checklistTotal: 1000, checklistFeitos: 999 }).pct).toBe(99);
  });

  it('tudo feito dá 100', () => {
    expect(progressoDaFicha({ obrigatoriosTotal: 3, obrigatoriosFeitos: 3, checklistTotal: 7, checklistFeitos: 7 })).toEqual({ pct: 100, faltam: 0 });
  });

  it('total 0 dá 0%', () => {
    expect(progressoDaFicha({ obrigatoriosTotal: 0, obrigatoriosFeitos: 0, checklistTotal: 0, checklistFeitos: 0 })).toEqual({ pct: 0, faltam: 0 });
  });
});
