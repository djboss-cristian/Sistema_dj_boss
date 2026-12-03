import { describe, expect, it } from 'vitest';
import { normalizarTelefone } from '@djboss/core';
import { completude, faixaDeCapacidade, formatarCnpj, lerCsv, limparCnpj, prepararImportacao } from './regras';

describe('telefone (WhatsApp)', () => {
  it('normaliza para 55 + DDD + número, como no exemplo da especificação', () => {
    expect(normalizarTelefone('47997336996')).toBe('5547997336996');
    expect(normalizarTelefone('(47) 99733-6996')).toBe('5547997336996');
    expect(normalizarTelefone('+55 47 99733-6996')).toBe('5547997336996');
  });
});

describe('CNPJ', () => {
  it('aceita com ou sem pontuação e guarda só os 14 números', () => {
    expect(limparCnpj('11.222.333/0001-81')).toBe('11222333000181');
    expect(limparCnpj('11222333000181')).toBe('11222333000181');
    expect(limparCnpj('  ')).toBeNull();
  });

  it('recusa dígito verificador errado, tamanho errado e números repetidos', () => {
    expect(() => limparCnpj('11.222.333/0001-82')).toThrow(/CNPJ inválido/);
    expect(() => limparCnpj('1122233300018')).toThrow(/CNPJ inválido/);
    expect(() => limparCnpj('11111111111111')).toThrow(/CNPJ inválido/);
  });

  it('formata para leitura', () => {
    expect(formatarCnpj('11222333000181')).toBe('11.222.333/0001-81');
  });
});

describe('completude do cadastro', () => {
  const vazio = {
    nome: 'Casa Exemplo',
    tipoPessoa: null,
    cnpj: null,
    endereco: null,
    cidade: null,
    uf: null,
    capacidade: null,
    diasFuncionamento: [],
  };

  it('só o nome: 10%, com a lista do que falta', () => {
    const r = completude(vazio, [], []);
    expect(r.percentual).toBe(10);
    expect(r.faltam).toContain('WhatsApp de um contato');
  });

  it('tudo preenchido: 100%', () => {
    const r = completude(
      { ...vazio, tipoPessoa: 'pj', cnpj: '11222333000181', endereco: 'Rua Exemplo, 1', cidade: 'Curitiba', uf: 'PR', capacidade: 500, diasFuncionamento: ['sex', 'sab'] },
      [{ responsavel: 'Fulano Exemplo', whatsapp: '5541999990000', email: null }],
      ['tipo_evento'],
    );
    expect(r).toEqual({ percentual: 100, faltam: [] });
  });

  it('pessoa física não precisa de CNPJ', () => {
    const pf = completude({ ...vazio, tipoPessoa: 'pf' }, [], []);
    expect(pf.faltam).not.toContain('CNPJ');
  });
});

describe('faixa de capacidade', () => {
  it('segue as faixas da especificação', () => {
    expect(faixaDeCapacidade(300)).toBe('Até 300');
    expect(faixaDeCapacidade(301)).toBe('300 a 800');
    expect(faixaDeCapacidade(800)).toBe('300 a 800');
    expect(faixaDeCapacidade(2000)).toBe('800 a 2.000');
    expect(faixaDeCapacidade(2001)).toBe('Acima de 2.000');
    expect(faixaDeCapacidade(null)).toBeNull();
  });
});

describe('importação de planilha', () => {
  it('lê CSV com ponto e vírgula ou vírgula, aspas e acentos', () => {
    expect(lerCsv('Nome;Telefone\n"Casa Exemplo; Centro";(41) 99999-0000\n')).toEqual([
      ['Nome', 'Telefone'],
      ['Casa Exemplo; Centro', '(41) 99999-0000'],
    ]);
    expect(lerCsv('nome,whatsapp\r\nClube Ação,47997336996')).toEqual([
      ['nome', 'whatsapp'],
      ['Clube Ação', '47997336996'],
    ]);
  });

  it('prévia: acha as colunas, normaliza o telefone e marca duplicados e erros', () => {
    const p = prepararImportacao(
      [
        ['Nome da casa', 'Celular', 'CNPJ'],
        ['Casa Nova Exemplo', '(41) 99999-0001', ''],
        ['Já Cadastrada', '41 99999-0002', ''],
        ['Repetida na planilha', '41999990001', ''],
        ['', '41999990003', ''],
        ['Telefone ruim', '123', ''],
        ['Mesmo CNPJ', '41999990004', '11.222.333/0001-81'],
        ['Sem telefone', '', ''],
      ],
      { telefones: new Set(['5541999990002']), cnpjs: new Set(['11222333000181']) },
    );
    expect(p.colunas).toEqual({ nome: 0, telefone: 1, cnpj: 2 });
    expect(p.linhas.map((l) => [l.linha, l.situacao])).toEqual([
      [2, 'novo'],
      [3, 'duplicado'],
      [4, 'duplicado'],
      [5, 'erro'],
      [6, 'erro'],
      [7, 'duplicado'],
      [8, 'novo'],
    ]);
    expect(p.linhas[0]).toMatchObject({ nome: 'Casa Nova Exemplo', telefone: '5541999990001' });
    expect(p.linhas[2]!.motivo).toMatch(/planilha/);
    expect(p.linhas[3]!.motivo).toMatch(/nome/i);
    expect(p.linhas[4]!.motivo).toMatch(/Telefone inválido/);
  });

  it('sem coluna de nome: erro claro', () => {
    expect(() => prepararImportacao([['Telefone'], ['41999990001']], { telefones: new Set(), cnpjs: new Set() })).toThrow(/coluna .*nome/i);
  });
});
