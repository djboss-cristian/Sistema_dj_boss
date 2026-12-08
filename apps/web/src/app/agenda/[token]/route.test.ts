import { describe, expect, it, vi } from 'vitest';
import { GET } from './route';

// Token ruim é recusado antes de qualquer acesso ao banco.
vi.mock('@/lib/db', () => ({ db: () => { throw new Error('não deveria abrir o banco'); } }));

const chamar = (token: string) => GET(new Request('http://localhost/agenda/x'), { params: Promise.resolve({ token }) });

describe('link público da agenda', () => {
  it('token ruim responde 410 com texto simples e cabeçalhos de privacidade', async () => {
    const r = await chamar('abc');
    expect(r.status).toBe(410);
    expect(await r.text()).toBe('Este link da agenda foi desligado ou substituído. Gere um novo na Agenda do sistema.');
    expect(r.headers.get('Content-Type')).toContain('text/plain');
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(r.headers.get('Referrer-Policy')).toBe('no-referrer');
  });
});
