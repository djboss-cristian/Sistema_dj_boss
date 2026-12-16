import { describe, expect, it } from 'vitest';
import { escolherFatorTotp, mensagemErro2fa } from './fator-2fa';

describe('escolher fator TOTP', () => {
  it('sem fatores ou só não verificados: nenhum', () => {
    expect(escolherFatorTotp(null)).toBeNull();
    expect(escolherFatorTotp([])).toBeNull();
    expect(escolherFatorTotp([{ id: 'a', status: 'unverified' }])).toBeNull();
  });

  it('entre verificados escolhe o mais recente, não o primeiro da lista', () => {
    const fatores = [
      { id: 'antigo', status: 'verified' as const, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'novo', status: 'verified' as const, createdAt: '2026-12-01T00:00:00Z' },
    ];
    expect(escolherFatorTotp(fatores)!.id).toBe('novo');
  });

  it('sem createdAt válido não quebra', () => {
    const fatores = [
      { id: 'x', status: 'verified' as const, createdAt: null },
      { id: 'y', status: 'verified' as const, createdAt: 'data-invalida' },
    ];
    expect(escolherFatorTotp(fatores)!.id).toBe('x');
  });
});

describe('mensagem de erro do 2FA', () => {
  it('distingue código inválido de fator ausente', () => {
    expect(mensagemErro2fa({ message: 'Invalid TOTP code entered' })).toMatch(/Código incorreto ou vencido/);
    expect(mensagemErro2fa({ message: 'MFA factor not found' })).toMatch(/não está mais ligado/);
    expect(mensagemErro2fa(null)).toBe('');
  });
});
