import { describe, expect, it } from 'vitest';
import { ehPublica } from './proxy';

describe('rotas públicas do proxy', () => {
  it('libera os 3 crons agendados em vercel.json (Bancos estava bloqueado)', () => {
    expect(ehPublica('/api/bancos/sincronizar')).toBe(true);
    expect(ehPublica('/api/avisos/enviar')).toBe(true);
    expect(ehPublica('/api/lixeira/limpar')).toBe(true);
  });

  it('libera as páginas públicas e tokens, mas não o app logado', () => {
    expect(ehPublica('/entrar')).toBe(true);
    expect(ehPublica('/lead')).toBe(true);
    expect(ehPublica('/ficha-grupo/abc123')).toBe(true);
    expect(ehPublica('/roteiro/abc123')).toBe(true);
    expect(ehPublica('/agenda/abc123')).toBe(true);
    expect(ehPublica(`/datas/${'a'.repeat(64)}`)).toBe(true);
    expect(ehPublica('/financeiro')).toBe(false);
    expect(ehPublica('/crm')).toBe(false);
    expect(ehPublica('/api/push/inscrever')).toBe(false);
  });

  it('não confunde prefixo parecido com rota pública', () => {
    expect(ehPublica('/entrarXYZ')).toBe(false);
    expect(ehPublica('/leading')).toBe(false);
    expect(ehPublica('/api/bancos/sincronizar2')).toBe(false);
  });
});
